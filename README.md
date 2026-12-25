# LocoNet

**A hyperlocal social and real-time communication platform for discovering nearby people, local businesses, and emergency help — without sharing your personal phone number.**

[![Live Demo](https://img.shields.io/badge/Live%20Demo-loco--net.vercel.app-4f46e5?style=for-the-badge)](https://loco-net.vercel.app)
![Java](https://img.shields.io/badge/Java-25-orange?style=for-the-badge)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-Backend-6db33f?style=for-the-badge)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-PostGIS-336791?style=for-the-badge)
![React](https://img.shields.io/badge/React-Vite-61dafb?style=for-the-badge)
![WebSockets](https://img.shields.io/badge/WebSockets-STOMP-000000?style=for-the-badge)
![WebRTC](https://img.shields.io/badge/Calls-WebRTC-e11d48?style=for-the-badge)

---

## Why LocoNet?

Modern social media connects people with distant strangers they will never meet in real life, while real-world neighbourhood connections are fading. Whether someone moves to a new city for a job, joins a new college, wants to find a local cricket or football partner, or needs urgent help nearby, existing apps either lack local relevance or force users to share personal phone numbers.

**LocoNet** solves this by combining **PostGIS geospatial discovery**, **real-time STOMP WebSockets**, **trust-gated WebRTC calling**, **live Emergency SOS**, and an **AI assistant suite** into one privacy-first web application.

---

## Key Features

### 1. Geospatial Discovery
* **Interactive Nearby Map:** Live GPS radar with `1 km`, `5 km`, and `10 km` radius filters, light/dark map themes, a distance-sorted side panel with nearby user/place counts, and a toggle to show or hide local businesses.
  * **Color-Coded Map Pins:** Blue (`You`), Orange (`Nearby Users`), Green (`Local Shops`), Yellow (`Freelancers`), and Purple (`Startups`) — click any pin to message directly.
* **Explore Nearby (Local Listings Board):** Persistent discovery board for **Local Shops, Freelancers, and Startups** within `1–10 km`. Supports direct **Cloudinary** photo uploads with live previews, keyword search, category & `With Photo` filters, Nearest/Newest sorting, owner-only deletion, and direct business-tagged DMs.
* **Nearby Shouts:** Ephemeral location-based public broadcasts (up to 280 characters) visible within `1–10 km` that auto-expire after 24 hours, with **AI Polish** and direct **Reply in Chat** quoting.

### 2. Real-Time Communication
* **1-on-1 Chat & Inbox:** Instant messaging over **WebSockets (STOMP)** with JWT authentication, **WhatsApp-style green unread dots & count badges** (both on the top navbar and per conversation), **real-time blue-tick read receipts**, message timestamps, delete-for-everyone, and per-user conversation clearing.
* **Context-Aware Quotes:** DMs initiated from a Shout or Explore listing automatically quote the original shout or business name at the top of the message.
* **Proximity-Gated Rooms:** Local group chats (like neighbourhood WhatsApp groups) discoverable within your radius. Once joined, members stay connected even after leaving the radius until they leave or the creator deletes the room.
* **Trust-Gated Audio/Video Calls & Random Match:** Peer-to-peer **WebRTC** calling designed to prevent spam — **Audio calls** unlock only after mutual messages are exchanged, and **Video calls** unlock only after completing an audio call together. Includes a **Random Match** mode (`1–10 km`) with a temporary call-only chat and AI icebreakers.

### 3. Safety, Moderation & AI Suite
* **Emergency SOS:** Hold-to-trigger (3 seconds) alerts (`MEDICAL`, `PREGNANCY`, `SAFETY`) with a customizable `1–10 km` radius and optional location note. Broadcasts a live red alert banner with a **Help / Chat** button to nearby active users, with one-tap resolution.
* **Built-in AI Helpers:**
  * **LocoNet AI:** Context-aware in-app assistant (English & Hinglish) with prompt-injection guardrails.
  * **AI Smart Matches:** Compatibility scoring on the Map based on geographic proximity, bio, organization, and interests.
  * **AI Polish & Icebreakers:** Grammar/clarity rewriter for Bios (up to 300 chars) and Shouts, plus context-aware conversation starters.
* **Zero-Latency Moderation & Blocking:** Automatic English and Hindi (Romanized + Devanagari) profanity filter across usernames, bios, shouts, listings, rooms, and chats. Blocking a user prevents messages/calls and hides both users from each other on the Map (manageable anytime from Profile).

---

## System Architecture

```text
React + Vite (Vercel) ──► REST API (JWT) / STOMP WebSockets ──► Spring Boot (Render)
      │                                                               │
      ├──► Direct Image Upload (Unsigned) ──► Cloudinary              ├──► PostgreSQL + PostGIS (GiST Index)
      └──► Peer-to-Peer Audio/Video ────────► WebRTC                  └──► AI Pipeline (OpenRouter → Gemini → Fallback)
```

### Engineering Highlights
* **Fast Spatial Queries:** Coordinates for users, listings, shouts, and SOS alerts are stored as PostGIS `geography(Point, 4326)` with **GiST spatial indexing**, keeping radius and distance-sorted queries fast as data grows.
* **Resilient Multi-Provider AI Pipeline:** Every `/api/ai/**` endpoint routes through OpenRouter with automatic failover to Google Gemini and deterministic/static defaults (including a Dice-coefficient + keyword scorer for Smart Matches), ensuring free-tier rate limits never break the UX.
* **Zero-Latency Local Profanity Filter:** Runs locally using text normalization (leetspeak, star-censored slurs, repeated characters, symbols, and a safe-word allowlist) instead of adding LLM latency or burning API quotas on every message.
* **Atomic Read Receipts & Unread Tracking:** Opening a chat atomically updates unread messages to `READ` in PostgreSQL and pushes a live STOMP event to `/user/queue/read-receipts` so the sender's ticks update instantly.
* **Direct-to-Cloud Media Uploads:** Listing photos upload directly from the browser to Cloudinary, keeping binary payloads off the backend server and persisting only the `secure_url` in PostgreSQL.

---

## Key API & WebSocket Channels

| Type | Endpoint / Channel | Purpose |
| :--- | :--- | :--- |
| **REST** | `GET /api/listings/nearby` | PostGIS radius query for local shops, freelancers, and startups |
| **REST** | `GET /api/inbox` | Fetches user conversations with persistent PostgreSQL `unreadCount` |
| **REST** | `GET /api/chat/history` | Loads chat history, marks incoming messages `READ`, and triggers live receipt |
| **REST** | `POST /api/ai/{assistant,polish,icebreaker}` | Resilient AI assistant, text polisher, and opener generator |
| **STOMP** | `/app/chat` → `/user/queue/messages` | Real-time 1-on-1 message delivery with profanity & block checks |
| **STOMP** | `/user/queue/read-receipts` | Live read receipt broadcast to update sender ticks in real time |
| **STOMP** | `/topic/sos` & `/user/queue/sos` | Real-time emergency SOS alert broadcast and resolution |

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **Backend** | Java 25, Spring Boot, Spring Security (JWT), Spring Data JPA, WebSockets (STOMP) |
| **Database** | PostgreSQL with **PostGIS** (GiST spatial indexing) |
| **Frontend** | React, Vite, Tailwind CSS, Leaflet (OpenStreetMap), WebRTC |
| **Media Storage** | Cloudinary (unsigned browser-to-cloud uploads) |
| **AI Pipeline** | OpenRouter (`llama-3.3-70b-instruct`) with Gemini API & deterministic fallbacks |
| **Deployment & CI** | Docker on Render (Backend), Vercel (Frontend), GitHub Actions |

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
1. Set up a PostgreSQL database with the **PostGIS** extension enabled:
   ```sql
   CREATE EXTENSION postgis;
   ```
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
1. Create a `.env` file inside `LocoNet-Web/`:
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

Built by **Harsh Kumar** (VIT Bhopal University)  
[GitHub](https://github.com/harshkrcodes) · [LinkedIn](https://www.linkedin.com/in/harshkrcodes/) · [harshkrcodes@gmail.com](mailto:harshkrcodes@gmail.com)
