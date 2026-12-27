# Krikbuzz Live
Express, ws, MongoDB and React (from a CDN, no build step).

## Run
1. `npm install`
2. `cp .env.example .env` and fill it in (MongoDB Atlas free tier works)
3. `node --env-file=.env server.js` and `npm test`

## Deploy (Render)
Web service: build `npm install`, start `npm start`, add the variables from `.env.example`. Run ONE instance.

## Design notes
- Reconnect: client sends `since`; live messages are queued while the database replay is sent, then flushed without duplicates.
- No invented stats: the LLM only picks a question type; code computes every number. Commentary with unknown numbers is rejected.
- Without an LLM (or when rate limited), template commentary and a word filter are used.
- At 100k fans: the single-node WebSocket fan-out breaks first. Next step: many socket nodes fed by Redis pub/sub, one separate simulator, a capped replay cache.
- Prediction "next bucket" (3 points) means an adjacent bucket.
- Not built: Redis scaling, innings summary, push, PWA, voice.
