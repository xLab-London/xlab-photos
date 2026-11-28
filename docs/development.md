# Development

Use Node.js 24 and pnpm 10.17.1. Run `pnpm install --frozen-lockfile`.

Create an isolated PostgreSQL 17 database. Set ADMIN_DATABASE_URL to its maintenance connection, and DATABASE_URL, AUTH_DATABASE_URL and QUEUE_DATABASE_URL to the same database with users xlab_app, xlab_auth and xlab_queue respectively. Use distinct passwords of at least 16 characters. Run `pnpm db:migrate`; it provisions those limited roles and the queue schema.

For integration tests set TEST_DATABASE_URL to the same isolated maintenance connection. Integration fixtures require an empty Community database. Run `pnpm test:integration` once per fresh database. Never point tests at a production archive.

Set APP_BASE_URL, BETTER_AUTH_SECRET and a temporary MEDIA_ROOT, then run `pnpm dev` and `pnpm worker` separately. Run `pnpm typecheck`, `pnpm test` and `pnpm build` before a pull request.

The public app is also the shared source package consumed by Cloud. Changes to shared UI, archive behaviour and storage belong here. Cloud updates its pinned release dependency after validation.
