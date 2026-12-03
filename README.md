# xLab Photos

An independent photo and video archive. Upload files from your device, browse and search your archive, organize albums, and keep original files intact.

**Community is AGPL-3.0, self-hosted, and has one archive with equal users.** There are no user roles, collection permission controls, paid seats or storage product quotas. Physical capacity and operator-configured upload limits still apply.

The application runs on PostgreSQL 17 and Node.js 24. Local filesystem storage is the default; S3-compatible storage is optional. No Supabase or Vercel account is required. A durable PostgreSQL queue generates image thumbnails and video posters, with one CPU job at a time.

## Start with Docker

Install Node.js 24, pnpm 10.17.1, Docker and Docker Compose.

```sh
pnpm install --frozen-lockfile
pnpm setup:env
# Edit APP_BASE_URL in .env before using a public hostname.
docker compose up -d db
docker compose --profile tools run --rm migrate
docker compose --profile tools run --rm -e USER_PASSWORD migrate pnpm users:create you@example.com
docker compose up -d web worker
```

Set `USER_PASSWORD` privately in your shell before running the account command; use at least 12 characters. The command never logs it. Each account has the same access. Open http://localhost:3000. A public installation needs an HTTPS reverse proxy.

See [self-hosting](docs/self-hosting.md), [configuration](docs/configuration.md), and [development](docs/development.md).

## Included in 0.2

- Photos and videos, signed previews, authenticated downloads and personal favourites.
- Uploads with optional event metadata. An event is not required.
- Albums, filename/tag/album/custom-field search, upload date filters and editable display names.
- Generic file-first onboarding, optional events and workspace presentation preferences.
- Typed custom-field editors, paginated reviews, TR/EN interface, keyboard and mobile controls.
- Recoverable trash and explicit permanent deletion with an independent erasure journal.
- Streaming ZIP64 downloads with per-file authorization.
- Originals stored under stable keys; naming and organization do not move or overwrite them.
- Local disk or a private S3-compatible bucket.
- Better Auth email/password sessions and optional SMTP password reset.
- Durable thumbnail/poster processing with retries and a transactional outbox.
- Optional selected-file [Google Drive import](docs/optional-drive-import.md), enabled only after the operator configures and verifies Google OAuth/Picker.
- The legacy workbook importer remains an operator migration tool, separate from onboarding.

See [archive behavior and recovery](docs/archive-experience.md). AI tagging, album suggestions, image generation and advanced enhancement are roadmap items, not active capabilities in this release.

## Community and Cloud

The separately distributed Cloud service adds tenant memberships, permissions and managed account operations. Those implementations are maintained in a private repository. This public repository never activates Cloud features through an environment flag.

Cloud builds consume an immutable, pinned release of `@xlab/photos-app` from this repository and add private extensions. Shared application code is maintained here once. Hosted service: [photos.xlab.london](https://photos.xlab.london).

## License and contributions

Community is licensed under [AGPL-3.0](LICENSE). Send changes through a short branch and pull request. Run the checks described in [CONTRIBUTING.md](CONTRIBUTING.md). Never include private media, populated environment files, database exports or credentials in issues, pull requests or screenshots.
