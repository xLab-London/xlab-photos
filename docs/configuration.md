# Configuration

See `.env.example`. For Docker, generate `.env` with `pnpm setup:env`.

- APP_BASE_URL: canonical browser origin; use HTTPS publicly.
- DATABASE_URL: xlab_app, with row-level archive access.
- AUTH_DATABASE_URL: xlab_auth, with authentication-table access.
- QUEUE_DATABASE_URL: xlab_queue, for the worker's queue and outbox only.
- ADMIN_DATABASE_URL: maintenance commands only; never pass it to the web process.
- BETTER_AUTH_SECRET and STORAGE_SIGNING_SECRET: independent random values, at least 32 characters.
- STORAGE_PROVIDER: local (default) or s3. MEDIA_ROOT is a persistent directory for local mode.
- S3_ENDPOINT, S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY: private, S3-compatible object storage.
- SMTP_URL and MAIL_FROM: optional password-reset mail.
- UPLOAD_MAX_IMAGE_BYTES and UPLOAD_MAX_VIDEO_BYTES: operator-controlled request/resource limits, not subscription quotas.
- WORKER_MEMORY_LIMIT: Docker Compose memory cap for the media worker container (default 2g). Posters are not generated for videos whose frames exceed 100 million pixels, the same limit as still images.

A storage-provider switch does not copy existing files. Copy and verify every object before changing configuration. Community always has one archive and equal users; APP_EDITION cannot enable commercial features.
