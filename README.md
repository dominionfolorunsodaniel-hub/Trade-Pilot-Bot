# Trade Pilot Bot — starter foundation

A mobile-friendly Next.js starter for an educational market-analysis and paper-trading platform.

## Included

- Responsive dashboard and bot marketplace UI
- Chart screenshot upload interface (visual preview only; AI analysis is not connected)
- Watchlist, notification, and paper-trading preview sections
- Neon PostgreSQL schema
- Neon server-side query helper
- Resend transactional email helper
- Health endpoint for deployment checks

## Important scope

This starter does **not** place trades, generate live trading signals, or guarantee profits. Market-data integration, chart vision, managed authentication, subscriptions, background monitoring, and notification delivery must be connected and tested before users rely on them.

## Deploy to GitHub and Vercel

1. Create a new GitHub repository named `trade-pilot-bot`.
2. Upload the contents of this folder to the repository root.
3. Import the repository into Vercel.
4. Choose the Next.js framework preset.
5. Add environment variables from `.env.example` in Vercel Project Settings.
6. Create or connect a Neon PostgreSQL project. Use the pooled connection string for application queries.
7. Run `db/schema.sql` in the Neon SQL Editor.
8. Deploy and check `/api/health`.

## Environment variables

- `DATABASE_URL`: Neon pooled connection string
- `RESEND_API_KEY`: Resend API key
- `EMAIL_FROM`: sender address on a domain verified with your email provider
- `AI_API_KEY`: optional server-side AI provider key (not wired into a public endpoint yet)
- `MARKET_DATA_API_KEY`: optional server-side market-data key

Never put secrets in `NEXT_PUBLIC_*`, commit `.env`, or send database passwords in chat.

## Email

Vercel supports outgoing SMTP except port 25, but recommends third-party email services. This starter uses Resend's HTTPS API in `lib/email.ts`. It is a helper only; do not expose it through an unrestricted public route. Use it from a protected signup/verification workflow after authentication and sender-domain setup.

## Authentication

Choose a managed authentication provider and configure it before opening registration to the public. The database stores provider user IDs and profiles, not passwords. Admin roles must be set server-side by the owner after verifying the provider identity. Do not let users set their own role.

## Next development steps

1. Integrate managed authentication and secure profile synchronization.
2. Connect a licensed market-data provider.
3. Connect chart-image analysis with strict uncertainty handling.
4. Add background monitoring and a durable job/queue service.
5. Add paper-trading simulation and historical testing.
6. Add opt-in notifications.
7. Add billing only after access control and audit logs are tested.

## Local development

Requires Node.js 20.9 or newer.

```bash
npm install
npm run dev
```

Create `.env.local` from `.env.example` before connecting services.
