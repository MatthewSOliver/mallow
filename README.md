# Mallow

Mallow is a collaborative whiteboard built with Next.js, Better Auth, Prisma/PostgreSQL, tldraw, and Cloudflare Durable Objects/R2.

## Local setup

1. Copy `.env.example` to `.env` and supply a PostgreSQL `DATABASE_URL`, Better Auth secret, collaboration secret, and a distinct `EXPORT_WORKER_SECRET`.
2. Run `npm install`, then `npm run db:generate` and `npm run db:migrate`.
3. Start the app and collaboration runtime together with `npm run dev`; do not use a Next-only development server for whiteboard work. If one is already running, stop it and restart with `npm run dev`. Start the private renderer with `npm run export:worker` when testing exports.

For local automatic-history indexing, set `HISTORY_CALLBACK_URL=http://127.0.0.1:3000/api/internal/history/version` in `worker/.dev.vars`, alongside the collaboration secrets. The export worker additionally reads `MALLOW_APP_URL`, `COLLABORATION_WORKER_URL`, `EXPORT_WORKER_SECRET`, and `COLLABORATION_WORKER_SECRET`; it is deliberately private and should never be exposed through a browser route.

Email is previewed to the local server log without `RESEND_API_KEY`; production requires Resend-compatible credentials and `EMAIL_FROM`. Google sign-in activates only when both Google OAuth variables are supplied.

For Google OAuth, add `${BETTER_AUTH_URL}/api/auth/callback/google` as an authorized redirect URI in Google Cloud. Use your local `BETTER_AUTH_URL` for development and the deployed HTTPS application URL in production. First-time Google users choose a Mallow username after Google returns; verified Google identities are automatically linked only to an existing verified Mallow account with the same email.

## Deployment

Deploy the Next.js app to Vercel with PostgreSQL available to Prisma. Deploy `worker/` to Cloudflare after creating the `mallow-board-assets` R2 bucket and setting `COLLABORATION_TOKEN_SECRET`, `COLLABORATION_WORKER_SECRET`, and `HISTORY_CALLBACK_URL` as Worker secrets/configuration. Set `NEXT_PUBLIC_COLLABORATION_URL` to the deployed Worker WebSocket origin.

Build and deploy `export-worker/` as a private service (its Docker image includes FFmpeg, LibreOffice, Poppler, and ZIP inspection). It claims queued jobs only with `EXPORT_WORKER_SECRET`, reads snapshot state using the collaboration secret, and uploads only validated artifacts back to R2. PDF outputs are structurally loaded and raster-rendered with Poppler; PPTX packages are ZIP-checked, converted in headless LibreOffice, and raster-rendered; MP4 outputs are inspected with `ffprobe` before they become downloadable.

Schedule `POST /api/cron/purge` daily with `Authorization: Bearer $CRON_SECRET` to permanently purge boards after their 30-day recovery period, automatic snapshots/replay data after 90 days, and expired export artifacts. Named checkpoints and restore versions have no expiry until their board is purged. Deploy the Next app and Worker together whenever tldraw changes so their sync schemas remain compatible.

## Verification

Run `npm run typecheck`, `npm run worker:typecheck`, `npm run lint`, `npm test`, and `npm run build`. The test suite covers role, lifecycle, history retention/compaction, and export-duration policy. In staging, use separate browser contexts to validate concurrent checkpoints/restores, viewer read-only state, cursor-capture opt-in, export download permissions, and a full render-worker PDF/PPTX/MP4 run.
