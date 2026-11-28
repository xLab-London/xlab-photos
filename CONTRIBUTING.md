# Contributing

Use `main` as the integration branch. Create short branches such as `fix/upload-validation` or `feat/collection-search`, open a pull request, and squash merge after the `check` workflow passes. Do not commit generated credentials or real archives.

Run `pnpm typecheck`, `pnpm test`, `pnpm test:integration` with an isolated PostgreSQL database, and `pnpm build`. See docs/development.md for database setup. Tests must exercise useful user or isolation behaviour.

Community has one archive and equal users. Keep commercial roles, quotas, billing and multi-tenant account management out of Community implementations. Public interfaces may be extended by the private Cloud adapter.

Contributions are submitted under AGPL-3.0. No additional commercial reuse rights are assumed from a normal contribution; any separate permission must be recorded explicitly.
