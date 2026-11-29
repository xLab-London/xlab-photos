# Self-hosting

Follow the Docker commands in the root README. Keep `.env` private. `setup:env` creates independent random credentials and refuses to overwrite an existing configuration. `db:migrate` uses the maintenance connection; the web and worker receive narrower database roles.

The web port binds to localhost. Put Caddy or another HTTPS reverse proxy in front of it. Set APP_BASE_URL to the exact HTTPS URL, including the scheme. Do not publish the PostgreSQL port or a public media bucket.

Every account can manage the archive. Use the installer account command to add users; there is no permissions administration screen. SMTP is optional, but required for password-reset emails. Drive credentials are optional and only needed for the operator-run importer.

Run one worker replica. It uses PostgreSQL and pg-boss, with retries and a transactional upload outbox. Image and video processing preserves the original. The tools image includes ffmpeg and libheif's HEVC decoder for HEIC photographs. Its build checks JPEG previews, WebP derivatives and primary-image selection using generated HEIC fixtures. Multi-image HEIC containers use their declared primary image, with a combined decoded-pixel limit and temporary-file cleanup. Outside Docker, install `heif-dec` with the libde265 plugin and run `pnpm test:codecs` with `heif-enc` available to check the installation.

Before upgrades, take a database backup and a media backup. Build and pin the new image digest, run migrations as a separate maintenance task, then replace web and worker. Test in a restored copy first. Never delete Docker volumes during an ordinary update.

A backup is usable only after a restore test. Restore the database and corresponding media into a separate environment, verify account IDs, row counts and file checksums, then test login, thumbnails and downloads. Keep encryption keys separately from encrypted backup files.

## Downloadable images

The organization currently keeps GHCR packages private. Public Community releases also provide Docker image archives, so installation does not require package-registry access. Download both `xlab-photos-VERSION.tar.gz` and `xlab-photos-tools-VERSION.tar.gz` plus `DOCKER_SHA256SUMS` from the same release. Verify the checksums, then load each archive with `docker load -i FILE.tar.gz`. The loaded tags match the versioned GHCR names. You can use those local images in a Compose override with `pull_policy: never`; the normal source-build installation remains available.
