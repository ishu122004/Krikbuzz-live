# Architecture

Browser (React) <-- HTTP + WebSocket --> Node server <--> MongoDB
                                              |--> Groq LLM

## Parts
- server.js: REST API, auth, WebSocket hub, ball simulator
- src/engine.js: scoring, overs, prediction points
- src/ai.js: commentary, summary, questions, moderation
- public/: React UI

## Ball flow
Simulator creates a ball, saves it with a sequence number, broadcasts it, then asks the LLM for commentary without blocking.

## Reconnect
The client sends its last sequence number. The server queues live messages, replays missed balls, then sends the queue.

## Scaling
One server handles all sockets today. Redis pub/sub support exists but is untested. Only one instance should run the simulator.