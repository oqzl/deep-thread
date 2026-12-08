# ⛏️ Deep Thread

A daily excavation game that runs inside a Reddit post, built with Devvit Web
(React + Hono + Redis) for Reddit's Game of the Day Hackathon.

## How to play

- Each day, one **real** Reddit thread becomes the excavation site. Its comment
  tree is the strata: layer 1 is the shallowest comments, layer 5 the deepest
  replies.
- On every layer you choose **1 of 3 spots** to dig. Each spot shows 1–2 clues
  derived from the real metadata of the comment underneath (reply count, length,
  how long after the post it was left, depth in the reply chain).
- Digging reveals the actual comment. Points come from its real karma
  (log-compressed, max 36 per layer), a depth bonus for deeper layers
  ((layer − 1) × 2), and a **+15 fossil bonus** when you unearth the post
  author's own reply. Maximum possible score: 275.
- After you dig, the other two spots are revealed too, so you can see what your
  reading of the clues was worth.
- One dig per person per day. Everyone digs the same site. Finish all 5 layers
  to get your excavation report (per-layer emoji grid) and a place on the daily
  leaderboard.

## How it works

- `src/shared/game.ts` — pure, deterministic game logic (comment cleaning,
  layer construction, clue generation, scoring, leaderboard ranking). The same
  snapshot and date always produce the same layout for everyone.
- `src/server/core/site.ts` — prepares the day's site: fetches a real post and
  its comment tree through the Devvit Reddit API (rotation list first, then top
  posts of allowlisted text-heavy subreddits), cleans it, and snapshots it into
  Redis as `site:{date}`. A scheduler task (`dailySite`, 00:05 UTC) prepares it
  ahead of play.
- `src/server/routes/api.ts` — `/api/init` and `/api/dig`. Digging is enforced
  server-side: layers in order, one finished play per user per day
  (`play:{date}:{userId}`), leaderboard as a Redis sorted set (`board:{date}`)
  with finish-time tie-breaking.
- If the Reddit API is unreachable or returns too little, the server falls back
  to a **clearly-marked mock snapshot** (`src/shared/mock.ts`, `[MOCK]` title,
  `t3_mock_…` ids) so the game is always playable.

## Commands

- `npm run test:unit` — unit tests for the game logic
- `npm run test:types` — TypeScript build check
- `npm run lint` — ESLint
- `npm run build` — production build (client + server)
- `npm run dev` — Devvit playtest on a test subreddit (requires `devvit login`)
