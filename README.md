# LocoNet

A hyperlocal social and real-time communication web app that lets people connect with others nearby.

**Live demo:** https://loco-net.vercel.app

## What it does
- **Nearby Map:** Find active users and local places within a 1 km, 5 km, or 10 km radius using GPS coordinates, with a distance-sorted side list, light and dark mode map support, and a toggle for Shops, Freelancers, and Startups.
- **Emergency SOS:** Hold-to-trigger (3s) alerts (`MEDICAL`, `PREGNANCY`, `SAFETY`) with a customizable 1–10 km radius, optional note, live STOMP alert banners with a Help / Chat button for nearby users, and one-tap resolution.
- **Explore Nearby:** Discover and publish persistent listings for Local Shops, Freelancers, and Startups within 1 km, 5 km, or 10 km, view them as pins on the map, and message owners directly.
- **Shouts:** Post short, location-based public updates (up to 280 characters) that expire after 24 hours, with Reply in Chat support.
- **1-on-1 Chat, Inbox & Rooms:** Real-time messaging over WebSockets (STOMP) with JWT auth, 1 km proximity-gated group rooms, message deletion, and user blocking.
- **Audio/Video Calls & Random Match:** WebRTC-based calling with a trust gate—audio unlocks only after mutual messages, and video unlocks after an audio call. Also includes a random match mode with quick chat.
- **AI Helpers:** Built-in **LocoNet AI** assistant, **AI Smart Matches** (compatibility scoring for nearby users), bio/shout polisher, and icebreaker suggestions for new chats.
- **Moderation:** Filters out English and Hindi (Romanized + Devanagari) profanity across usernames, bios, shouts, and messages.

## Tech Stack
- **Backend:** Java 25, Spring Boot, Spring Security (JWT), WebSockets (STOMP)
- **Database:** PostgreSQL with PostGIS
- **Frontend:** React, Vite, Leaflet (OpenStreetMap), WebRTC
- **AI:** OpenRouter (`llama-3.3-70b-instruct`) with Gemini API & deterministic fallbacks
- **Hosting & CI:** Docker on Render (backend), Vercel (frontend), GitHub Actions

## Technical Notes
- **Spatial Queries:** User locations, listings, shouts, and SOS alerts use PostGIS `Point` geometries with GiST indexing so radius and distance-sorted queries stay fast as data grows.
- **Resilient AI Pipeline:** Free-tier LLM APIs frequently hit rate limits or latency spikes. The backend routes through OpenRouter with automatic fallback to Gemini and deterministic/static defaults (including a Dice-coefficient + keyword scorer for Smart Matches) so the UI never breaks.
- **Local Profanity Filter:** Instead of calling an LLM on every chat message—which would add latency and burn through quotas—moderation runs locally using text normalization (handling leetspeak, star-censored slurs, repeated characters, symbols, and a safe-word allowlist).

## Project Structure
```text
LocoNet/
├── .github/workflows/  # GitHub Actions CI pipeline
├── Backend/            # Spring Boot API, WebSockets, PostGIS queries, SOS, AI & moderation services
└── LocoNet-Web/        # React frontend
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
