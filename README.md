# Scenario Writer

[Open Scenario Writer](https://writer.pjos.dev) to write linked stories, organise characters and places, and attach reference material. Create a project to start your first story.

Open **Settings → Agent access**. Use a read-only token for research. Enable write access only for agents you trust to edit or delete material in your projects.

## Connect an agent

Use a Streamable HTTP MCP client with `https://writer.pjos.dev/mcp` and an `Authorization: Bearer <token>` header. Save the token when it is shown and revoke it in the same screen when finished. Keep tokens out of Git. The app does not call a model. Your agent provider may charge for its own usage.

## Run locally

Install Bun, then run these commands from the repository root. Wrangler uses local D1 and R2 emulation for development. Register an email address and password on the local site.

```sh
cd app
bun install --frozen-lockfile --ignore-scripts
cd apps/web
bun run cf-typegen
bun run db:migrate:local
bun run dev
```

Run `bun run test` from the app directory. Run `bun run typecheck` and `bun run build` from the directory containing the web app’s Wrangler configuration.

## Self-hosting

Create your own Cloudflare D1 database and R2 bucket. Update the Worker name, database name, placeholder database ID, bucket name and rate limit namespace IDs in `wrangler.jsonc`. Apply migrations with `bunx wrangler d1 migrations apply <database-name> --remote --config wrangler.jsonc` before running `bun run deploy`. Review usage and pricing on your own account.

Signup requires an email address. There is no email verification or password reset. Existing usernames still work for sign-in. The default upload budget is cumulative, 128 MiB per account and 2 GiB across the deployment. Each file counts for at least 64 KiB. Deleting files does not return the allowance. These limits do not cap all hosting costs.

## License

[MIT](LICENSE)
