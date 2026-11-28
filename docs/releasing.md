# Releasing

Use semantic versions and a reviewed release commit. The `check` job validates types, unit tests, real PostgreSQL integration tests and the production build. Releases must contain no private media or deployment configuration.

Pack the whitelisted application source with `pnpm pack`. Publish its tarball as an immutable GitHub release asset named `xlab-photos-app-VERSION.tgz`, with its SHA-256 checksum. Cloud pins that exact release URL and lockfile integrity; never consume a moving branch or latest tag for production.

Build OCI images in GitHub Actions and retain the image digest. Production deployments are explicit and refer to a digest. A push to main does not deploy production automatically. Keep the previous digest and a tested backup for recovery. Database rollback after new writes requires reconciliation; switching to an old database silently can lose data.
