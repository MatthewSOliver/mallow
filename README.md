# Mallow

Mallow is a collaborative whiteboard built with Next.js, Better Auth, Prisma/PostgreSQL, tldraw, and Cloudflare Durable Objects/R2.

## Local setup

1. Copy `.env.example` to `.env` and supply a PostgreSQL `DATABASE_URL`, Better Auth secret, and collaboration secret.
2. Run `npm install`, then `npm run db:generate` and `npm run db:migrate`.
3. Start the app with `npm run dev` and the collaboration runtime with `npm run worker:dev`.

Email is previewed to the local server log without `RESEND_API_KEY`; production requires Resend-compatible credentials and `EMAIL_FROM`. Google sign-in activates only when both Google OAuth variables are supplied.

## Deployment

Deploy the Next.js app to Vercel with PostgreSQL available to Prisma. Deploy `worker/` to Cloudflare after creating the `mallow-board-assets` R2 bucket and setting `COLLABORATION_TOKEN_SECRET` and `COLLABORATION_WORKER_SECRET` as Worker secrets. Set `NEXT_PUBLIC_COLLABORATION_URL` to the deployed Worker WebSocket origin.

Schedule `POST /api/cron/purge` daily with `Authorization: Bearer $CRON_SECRET` to permanently purge boards after their 30-day recovery period. Deploy the Next app and Worker together whenever tldraw changes so their sync schemas remain compatible.

## Verification

Run `npm run typecheck`, `npm run worker:typecheck`, `npm run lint`, `npm test`, and `npm run build`. The test suite covers role policy and lifecycle expiry; use separate browser contexts in staging to validate OAuth, guest-device cookies, realtime presence, asset upload, links, and role changes against deployed PostgreSQL/Cloudflare resources.
