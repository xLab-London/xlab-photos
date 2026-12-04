# Optional Google Drive import

Drive is an optional source under Import. The default upload is from the user's device. Historical Excel/Drive migration commands are operator tools and are not onboarding steps.

The importer uses Google's Picker and `https://www.googleapis.com/auth/drive.file`. That scope allows access to files a user selects and can technically permit writes; this application calls only Drive file metadata/download operations and never modifies source files. Folder recursion, full-Drive scanning and synchronization are not included.

## Operator setup

In one Google Cloud project, enable Drive API and Picker API, configure the OAuth consent screen, and create a web OAuth client with the application origin and redirect URI `<APP_BASE_URL>/api/integrations/drive/callback`. Configure the Picker key with website restrictions for the application and `https://docs.google.com/*`, and API restrictions for Drive/Picker. Complete the provider's applicable publication/verification process.

Set these **private server** variables in the web and media-worker environments:

- GOOGLE_DRIVE_CLIENT_ID and GOOGLE_DRIVE_CLIENT_SECRET
- GOOGLE_PICKER_API_KEY (restricted public browser key) and GOOGLE_CLOUD_PROJECT_NUMBER
- INTEGRATION_ENCRYPTION_KEY: a distinct randomly generated 32-byte hex key; retain securely for recovery
- DRIVE_IMPORT_READY=true **only after a real connect → select → import → retry → disconnect rehearsal passes**

Before that rehearsal, leave `DRIVE_IMPORT_READY` unset and set
`DRIVE_IMPORT_PILOT_WORKSPACE_IDS` to the explicit UUID of an isolated test
workspace. Use the same settings in the web and media-worker environments.
Only that workspace can connect or import during the rehearsal; configured
credentials alone do not enable Drive for other customers. The allowlist does
not create a membership or grant access. Remove it after the verified public
activation. Use synthetic photo/video fixtures and preserve the existing archive.

OAuth state/PKCE binds the connection to the signed-in user and workspace. Access/refresh credentials are encrypted and never added to public configuration, logs or the catalog. The picker receives only the short-lived access token it needs. Removing the workspace connection deletes stored credentials; existing imported originals remain usable. Removing access for the app in Google account settings is a separate provider action.

An automatic token refresh can update only the same, unchanged connection; it
cannot recreate a disconnected connection or replace a newer authorization.
Disconnect prevents new import requests. A copy that already obtained its
credentials may finish; queued work without credentials fails until reconnect.

Imports validate names, types and actual sizes through the normal upload path. Source ID/version and a stable upload identity make retry safe; Cloud reserves pending bytes too. Work is durably dispatched through the existing media outbox. A source that changes during import must be selected again. A failed import remains visible and can be retried after reconnecting or fixing its cause.

Official references: [scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker-sample), [server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server).
