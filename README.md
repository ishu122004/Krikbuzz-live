# Krikbuzz Live
A real-time cricket match centre with AI: live score, ball-by-ball feed, predictions, leaderboard, fan chat and "Ask the match".

Live: https://krikbuzz-live-vto5.onrender.com

Stack: Node.js, Express, ws, MongoDB, React (from a CDN, no build step), Groq LLM.

## Run
1. `npm install`
2. `cp .env.example .env` and fill it in
3. `node --env-file=.env server.js`

## Test
- Unit tests: `npm test`
- API and realtime checks (server running): `node scripts/check.js`
  (set `BASE` to test a deployed link)
- Remove test data: `node --env-file=.env scripts/clean.js`

## Deploy (Render)
Build `npm install`, start `npm start`, add the variables from `.env.example`.
Run one simulator per database.

## Design notes
- Reconnect: the client sends its last `seq`; live messages are queued while missed balls are replayed, without duplicates.
- No invented stats: code computes every number in "Ask the match". AI commentary and summaries containing unknown numbers are rejected.
- If the LLM is unavailable or rate limited, template text and a word filter are used.
- Predictions: 10 points for the right bucket, 3 for an adjacent one.
- At 100k fans, WebSocket fan-out on one server breaks first. Next: more socket servers with Redis pub/sub and a separate simulator.

## Status
- Included: AI innings summary, voice "Ask" (browser support varies).
- Redis pub/sub (`REDIS_URL`, `SIMULATOR=off`) is implemented but not yet tested.
- Not built: push notifications, offline PWA.
