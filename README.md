# xLab Photos

An independent photo and video archive. Upload files from your device, browse and search your archive, organize virtual collections, and keep original files intact.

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

## Included in 0.1

- Photos and videos, signed previews, authenticated downloads and personal favourites.
- Uploads with optional event metadata. An event is not required.
- Virtual collections, search, tags, custom fields and editable display filenames.
- Originals stored under stable keys; naming and organization do not move or overwrite them.
- Local disk or a private S3-compatible bucket.
- Better Auth email/password sessions and optional SMTP password reset.
- Durable thumbnail/poster processing with retries and a transactional outbox.
- An optional operator-run Google Drive workbook importer (`pnpm migrate:drive --help`). Imported files are copied into the archive; Drive is not used for normal viewing or downloads.

The first release establishes the independent platform. AI tagging, album suggestions, image generation and advanced enhancement are roadmap items, not active capabilities in this release.

## Community and Cloud

The separately distributed Cloud service adds tenant memberships, permissions and managed account operations. Those implementations are maintained in a private repository. This public repository never activates Cloud features through an environment flag.

Cloud builds consume an immutable, pinned release of `@xlab/photos-app` from this repository and add private extensions. Shared application code is maintained here once. Hosted service: [photos.xlab.london](https://photos.xlab.london).

## License and contributions

Community is licensed under [AGPL-3.0](LICENSE). Send changes through a short branch and pull request. Run the checks described in [CONTRIBUTING.md](CONTRIBUTING.md). Never include private media, populated environment files, database exports or credentials in issues, pull requests or screenshots.
