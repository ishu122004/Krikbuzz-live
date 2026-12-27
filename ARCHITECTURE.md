# Architecture

## Diagram
```mermaid
flowchart LR
  B[Browser: React] -- HTTP --> S[Node: Express API]
  B <-- WebSocket --> S
  SIM[Ball simulator] --> S
  S --> DB[(MongoDB)]
  S --> LLM[Groq]
  S -. optional .-> R[(Redis pub/sub)]
```

## Data model
| Collection | Fields | Unique index |
|---|---|---|
| users | email, name, role, password (hashed) | email |
| balls | matchId, seq, innings, over, runs, wicket, total, players, commentary | matchId + seq |
| predictions | userId, matchId, innings, over, bucket, points | userId + matchId + innings + over |
| chat | matchId, name, text, at (includes innings summaries) | none |

## Reconnect
The client sends its last `seq`. Live messages are queued while missed balls are replayed.

## Trade-offs
- React from a CDN: no build step, but no JSX or bundling.
- Simulator inside the server: simple, but only one instance may run it.
- LLM classifies questions and code computes answers: accurate, but limited question types.
- Rate limit kept in memory: fast, but resets on restart and is per instance.
- At 100k fans the single WebSocket server breaks first.