# FocusRoom — Real-Time Collaborative Pomodoro & Chat App

A full-stack real-time collaboration application built with **React**, **Node.js**, **Express**, and **Socket.io**. Users can join shared rooms, see who is currently online, chat live with typing indicators, and stay synchronized on a server-authoritative shared Pomodoro timer.

## Architecture & Key Concepts Demonstrated

- **Backend Development (`server/index.js`)**: Express REST endpoints (`/api/health`, `/api/rooms`) alongside a Socket.io WebSocket server with multi-origin CORS configuration and graceful shutdown.
- **WebSockets & Real-Time Sync (`server/roomManager.js`)**: Bidirectional event-driven communication (`room:join`, `chat:send`, `chat:typing`, `timer:start`, `timer:pause`, `timer:reset`, `timer:setMode`, `timer:skip`).
- **Server-Authoritative State Management**: Room membership, bounded chat history, and Pomodoro countdown state live on the server. A single server-side tick loop drives all active timers so late-joining clients immediately receive accurate remaining time.
- **Frontend State & UI (`client/src/`)**: Modular React components (`JoinScreen`, `OnlineUsers`, `PomodoroTimer`, `ChatPanel`) with a glassmorphic dark UI, mode-reactive ambient glow, live connection status, and Web Audio API session-complete chimes.

## Local Development

### 1. Install dependencies

From the project root (`focus-room-app/`):

```bash
npm run install:all
```

### 2. Run in development

Start both the Express/Socket.io backend (port `3001`) and the Vite React frontend (port `5173`):

```bash
npm run dev
```

Or run them in two separate terminals (`cd server && npm run dev` and `cd client && npm run dev`). Open `http://localhost:5173` in two browser tabs to test live presence, chat, and the shared timer.

## Deploying to Vercel

Because **Vercel Serverless Functions are stateless and ephemeral**, they cannot hold persistent Socket.io WebSocket connections or run a continuous server-side `setInterval` Pomodoro ticker. The standard production architecture is:

1. **Deploy the React Frontend (`client/`) to Vercel**
   - Import the repo in Vercel and set **Root Directory** to `client`.
   - `client/vercel.json` is already included for Vite builds and SPA routing.
   - Add an Environment Variable in Vercel:
     - `VITE_SERVER_URL` = `https://your-focusroom-server.onrender.com` (your backend URL, no trailing slash).
2. **Deploy the Node.js + Socket.io Backend (`server/`) to a Persistent Host (Render, Railway, or Fly.io)**
   - Set **Root Directory** to `server`, build command `npm install`, start command `npm start`.
   - Set Environment Variable:
     - `CLIENT_ORIGIN` = `https://your-app.vercel.app` (or comma-separated `http://localhost:5173,https://your-app.vercel.app`).

## Socket.io Event Reference

| Direction | Event | Payload | Purpose |
| :--- | :--- | :--- | :--- |
| Client → Server | `room:join` | `{ roomId, username }` | Join or create a room |
| Server → Client | `room:state` | `{ roomId, users, messages, timer }` | Initial full-room hydration |
| Server → Client | `room:users` | `User[]` | Updated online user list |
| Client → Server | `chat:send` | `{ text }` | Send a live chat message |
| Server → Client | `chat:message` | `Message` | Broadcast chat or system message |
| Client → Server | `chat:typing` | `{ isTyping }` | Broadcast typing status |
| Server → Client | `room:typing` | `string[]` | List of currently typing usernames |
| Client → Server | `timer:start` | — | Start/resume shared Pomodoro timer |
| Client → Server | `timer:pause` | — | Pause shared Pomodoro timer |
| Client → Server | `timer:reset` | — | Reset current phase duration |
| Client → Server | `timer:setMode` | `{ mode }` | Switch between `focus`, `shortBreak`, `longBreak` |
| Client → Server | `timer:skip` | — | Advance to the next Pomodoro phase |
| Server → Client | `timer:state` | `TimerState` | Authoritative timer snapshot |
