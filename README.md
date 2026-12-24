# LocoNet

**A hyperlocal social and real-time communication platform for discovering nearby people, local businesses, and emergency help.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-loco--net.vercel.app-4f46e5?style=for-the-badge)](https://loco-net.vercel.app)
![Java](https://img.shields.io/badge/Java-25-orange?style=for-the-badge)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-Backend-6db33f?style=for-the-badge)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-PostGIS-336791?style=for-the-badge)
![React](https://img.shields.io/badge/React-Vite-61dafb?style=for-the-badge)
![WebSockets](https://img.shields.io/badge/WebSockets-STOMP-000000?style=for-the-badge)

---

## Why LocoNet?

Most social apps are either global feeds with no local relevance or require sharing personal phone numbers to talk to someone nearby. **LocoNet** combines geospatial discovery (PostGIS), real-time messaging/calling (STOMP + WebRTC), and safety-first controls (trust-gated calls + live SOS) into one web app.

---

## Key Features

### Geospatial Discovery
* **Nearby Map:** Live GPS radar with `1 km`, `5 km`, and `10 km` radius filters, distance-sorted side list, light/dark map themes, and a toggle for local businesses.
* **Explore Nearby:** Persistent discovery board for **Local Shops, Freelancers, and Startups** featuring direct **Cloudinary** photo uploads with live previews, keyword search, category & `With Photo` filters, Nearest/Newest sorting, map pins, and business-tagged DM initiation.
* **Shouts:** Location-based public updates (up to 280 chars) that auto-expire after 24 hours, with direct **Reply in Chat** quoting.

### Real-Time Communication
* **1-on-1 Chat & Inbox:** Instant messaging over **WebSockets (STOMP)** with JWT authentication, **WhatsApp-style unread dots & count badges** (navbar + per-chat), **real-time blue-tick read receipts**, message deletion for everyone, and per-user conversation hiding.
* **Proximity Rooms:** Location-gated group chat rooms that can only be joined when physically within `1 km`.
* **Trust-Gated Audio/Video Calls & Random Match:** Peer-to-peer **WebRTC** calling where audio unlocks only after mutual messages are exchanged, and video unlocks after completing an audio call. Includes a Random Match mode with a side-by-side Quick Chat panel.

### Safety, Moderation & AI
* **Emergency SOS:** Hold-to-trigger (3s) alerts (`MEDICAL`, `PREGNANCY`, `SAFETY`) with customizable `1–10 km` radius, optional landmark note, live STOMP red alert banners with a **Help / Chat** action, and one-tap resolution.
* **Built-in AI Helpers:** **LocoNet AI** in-app assistant (English & Hinglish), **AI Smart Matches** (compatibility scoring on the Map), **AI Polish** (bio/shout rewriter), and **AI Icebreakers**.
* **Local Profanity Filter & Blocking:** Zero-latency English & Hindi (Romanized + Devanagari) moderation across usernames, bios, shouts, listings, and chats, plus user block/unblock controls.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Java 25, Spring Boot, Spring Security (JWT), WebSockets (STOMP) |
| **Database** | PostgreSQL with **PostGIS** (GiST spatial indexing) |
| **Frontend** | React, Vite, Tailwind CSS, Leaflet (OpenStreetMap), WebRTC |
| **Media Storage** | Cloudinary (unsigned browser-to-cloud uploads) |
| **AI Pipeline** | OpenRouter (`llama-3.3-70b-instruct`) with Gemini API & deterministic fallbacks |
| **Deployment & CI** | Docker on Render (Backend), Vercel (Frontend), GitHub Actions |

---

## Architecture & Engineering Highlights

```text
React (Vercel) ──► REST API (JWT) / STOMP WebSockets ──► Spring Boot (Render)
      │                                                         │
      ├──► Direct Image Upload ──► Cloudinary                   ├──► PostgreSQL + PostGIS (GiST Index)
      └──► Peer-to-Peer Audio/Video ──► WebRTC                  └──► AI Service (OpenRouter → Gemini → Fallback)
```

* **Fast Spatial Queries:** User locations, listings, shouts, and SOS alerts are stored as PostGIS `geography(Point, 4326)` with **GiST indexing**, keeping radius and distance-sorted queries fast as data scales.
* **Resilient AI Pipeline:** Routes through OpenRouter with automatic failover to Gemini and deterministic/static defaults (including a Dice-coefficient + keyword scorer for Smart Matches) so rate limits never break the UX.
* **Zero-Latency Moderation:** Runs locally using text normalization (leetspeak, star-censored slurs, repeated characters, symbols, and a safe-word allowlist) instead of burning LLM quotas on every message.
* **Real-Time Read Receipts & Unread Tracking:** Opening a conversation atomically updates unread messages to `READ` in PostgreSQL and pushes a STOMP event to `/user/queue/read-receipts` so the sender's ticks update live.

---

## Project Structure

```text
LocoNet/
├── .github/workflows/   # GitHub Actions CI pipeline
├── Backend/             # Spring Boot REST API, STOMP WebSockets, PostGIS, SOS, AI & moderation
└── LocoNet-Web/         # React + Vite frontend
```

---

## Running Locally

### 1. Backend
1. Set up a PostgreSQL database with the **PostGIS** extension enabled (`CREATE EXTENSION postgis;`).
2. Configure the required environment variables:
   ```env
   DATABASE_URL=jdbc:postgresql://localhost:5432/loconet
   JWT_SECRET=your_jwt_secret
   OPENROUTER_API_KEY=your_openrouter_key
   GEMINI_API_KEY=your_gemini_key_optional
   ```
3. Run the Spring Boot application from `Backend/`:
   ```bash
   ./mvnw spring-boot:run
   ```

### 2. Frontend
1. Create a `.env` file in `LocoNet-Web/`:
   ```env
   VITE_API_BASE_URL=http://localhost:8080
   VITE_WS_URL=http://localhost:8080/ws
   VITE_CLOUDINARY_CLOUD_NAME=your_cloud_name
   VITE_CLOUDINARY_UPLOAD_PRESET=your_unsigned_preset
   ```
2. Install dependencies and start the dev server:
   ```bash
   cd LocoNet-Web
   npm install
   npm run dev
   ```

---

## Author

Built by **Harsh Kumar** — [GitHub](https://github.com/harshkrcodes)
