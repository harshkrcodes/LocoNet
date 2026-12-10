# LocoNet

A hyperlocal social and real-time communication web app that lets people connect with others nearby.

**Live demo:** [https://loco-net.vercel.app](https://loco-net.vercel.app)

## What it does
- **Nearby Map:** Find active users within a 1 km, 5 km, or 10 km radius using GPS coordinates, with light and dark mode map support.
- **Shouts:** Post short, location-based public updates that expire after 24 hours.
- **1-on-1 Chat & Rooms:** Real-time messaging over WebSockets (STOMP) with JWT auth, 1 km proximity-gated group rooms, message deletion, and user blocking.
- **Audio/Video Calls & Random Match:** WebRTC-based calling with a trust gate—audio unlocks only after mutual messages, and video unlocks after an audio call. Also includes a random match mode with quick chat.
- **AI Helpers:** Built-in LocoNet AI assistant, **AI Smart Matches** (compatibility scoring for nearby users), bio/shout polisher, and icebreaker suggestions for new chats.
- **Moderation:** Filters out English and Hindi (Romanized + Devanagari) profanity across usernames, bios, shouts, and messages.

## Tech Stack
- **Backend:** Java, Spring Boot, Spring Security (JWT), WebSockets (STOMP)
- **Database:** PostgreSQL with PostGIS
- **Frontend:** React, Vite, Leaflet (OpenStreetMap), WebRTC
- **AI:** OpenRouter (`llama-3.3-70b-instruct`) with Gemini API & deterministic fallbacks
- **Hosting:** Docker on Render (backend), Vercel (frontend)

## Technical Notes
- **Spatial Queries:** User locations and shouts are stored as PostGIS `Point` geometries with GiST indexing so radius queries stay fast as data grows.
- **Resilient AI Pipeline:** Free-tier LLM APIs frequently hit rate limits or latency spikes. The backend routes through OpenRouter with automatic fallback to Gemini and deterministic/static defaults (including a Dice-coefficient + keyword scorer for Smart Matches) so the UI never breaks.
- **Local Profanity Filter:** Instead of calling an LLM on every chat message—which would add latency and burn through quotas—moderation runs locally using text normalization (handling leetspeak, star-censored slurs, repeated characters, symbols, and a safe-word allowlist).

## Project Structure
```text
LocoNet/
├── Backend/        # Spring Boot API, WebSockets, PostGIS queries, AI & moderation services
└── LocoNet-Web/    # React frontend
```

## Running Locally

### Backend
1. Set up a PostgreSQL database with the PostGIS extension enabled.
2. Configure environment variables (`DATABASE_URL`, `JWT_SECRET`, `OPENROUTER_API_KEY`, and optionally `GEMINI_API_KEY`).
3. Run the Spring Boot app from `Backend/`.

### Frontend
```bash
cd LocoNet-Web
npm install
npm run dev
```
