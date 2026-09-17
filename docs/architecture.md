# Architecture and operations

## Trust boundaries

Next.js authorizes every board-management request through Better Auth or the device-bound guest cookie. It mints five-minute HMAC collaboration tokens containing a board ID, principal profile, and board role. The Cloudflare Worker verifies that token before routing a WebSocket to the Durable Object named for the board; viewers are connected read-only.

Prisma/PostgreSQL holds users, guest identities, board ownership, memberships, share links, bans, audit events, and deletion state. Durable Object SQLite persists the tldraw document, while R2 stores room assets. Never expose R2 directly; route asset reads and writes through the Worker token check.

## Required environment and deployment order

1. Apply Prisma migrations and deploy Next.js with Better Auth and `COLLABORATION_TOKEN_SECRET`.
2. Create the R2 bucket named in `worker/wrangler.toml`, configure the Worker secrets, and deploy the Worker.
3. Set `NEXT_PUBLIC_COLLABORATION_URL` to its secure WebSocket origin, then redeploy Next.js.
4. Configure the daily protected purge request. Monitor failed purge invocations and Worker Durable Object errors.

Rotate a share link by revoking it and issuing a replacement. A ban blocks an existing guest identity, but anonymous link recipients can generate a new identity by clearing browser storage; revoke the leaked link in that case.

## Release checks

Run schema generation, type checks, unit tests, worker type checks, lint, and production build before every deploy. Test a deployed room from independent owner/editor/viewer/guest browser profiles because WebSocket and Durable Object behavior cannot be validated by the local Next build alone.
