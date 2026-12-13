# VYORA

A full-featured, self-hostable video platform built with Next.js — upload, transcode, publish and stream video, with channels, subscriptions, playlists, series, shorts, comments, analytics and more.

## Highlights

- **Video pipeline** — resumable uploads, ffmpeg transcoding to adaptive HLS, thumbnails and variants.
- **Channels & discovery** — per-channel pages, subscriptions, RSS feeds, categories, tags, trending with time ranges, unified search across videos, channels and playlists.
- **Watch experience** — HLS player, resume/continue-watching, chapters parsed from descriptions, playlist context with prev/next, keyboard shortcuts, captions.
- **Shorts** — vertical short-video feed with deep links.
- **Community** — threaded comments with pagination and moderation, reactions.
- **Creator tools** — Studio dashboard with range analytics, traffic sources, CSV export, library management and filters.
- **Accounts** — Better Auth (email + password), notification preferences, history management.
- **SEO** — sitemap, robots, per-channel and per-series metadata.
- **UI** — shadcn/ui, Tailwind v4, dark/light themes, responsive with mobile navigation.

## Tech stack

- Next.js (App Router) + React 19
- Tailwind CSS v4 + shadcn/ui
- Drizzle ORM + PostgreSQL (Neon)
- Better Auth
- HLS.js, ffmpeg
- Bun as package manager and runtime

## Getting started

```bash
bun install
cp .env.example .env   # fill in the values
bun run db:migrate
bun run dev
```

The app runs on <http://localhost:4000>.

### Environment

See `.env.example`. `DATABASE_URL` and `BETTER_AUTH_SECRET` are required. Cloudflare Stream/R2 and Resend are optional — a local ffmpeg provider keeps the pipeline working without cloud keys.

### Database changes

Never use `drizzle-kit push`. Generate and apply migrations:

```bash
bun run db:generate
bun run db:migrate
```

## Verification

The project ships a broad automated verification suite that exercises route handlers and the data layer directly:

```bash
bun run verify:all
```

Individual suites cover auth, uploads, shorts, security, studio analytics, rate limiting, lifecycle, series, discovery, moderation, indexes, traffic, thumbnails, notifications, export, comments, feeds, SEO, search, library, playlist context, history, trending and chapters. `verify:pipeline` additionally requires a running dev server.

Type checking:

```bash
bun run typecheck
```

## License

All rights reserved.
