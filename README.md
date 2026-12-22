# Taikyoku Shōgi (Shogi-Master)

**[Play the Live Demo on GitHub Pages → https://nothm.github.io/Shogi-Master/](https://nothm.github.io/Shogi-Master/)**

[![Live Demo](https://img.shields.io/badge/Play%20Live%20Demo-GitHub%20Pages-f59e0b?style=for-the-badge)](https://nothm.github.io/Shogi-Master/)

A complete browser-based Shōgi suite featuring five board scales, explicit 208+ piece movement rules, Tsume-Shōgi Dojo, 40 interactive Academy lessons, 20 AI Masters, and direct browser-to-browser **WebRTC P2P** multiplayer (no backend required on GitHub Pages).

## Features

- **5 Board Scales**
  - **Dōbutsu Shōgi (3×4)** — fast introductory game with Try Rule & drops
  - **Standard Shōgi (9×9)** — classic modern Shōgi with strict legality checks
  - **Chū Shōgi (12×12)** — Lions, two-step Igui moves, Lion trade bans
  - **War-Budget Shōgi (12×12)** — army draft economy, Citadel guards, once-per-piece parachute drops, and 4-tier Pawn → King evolution
  - **Grand Taikyoku Shōgi (36×36)** — 804-stone starting array, dual-royal survival, Fire Demon AoE burn, adjustable turn timer, and radar minimap
- **Direct WebRTC P2P Multiplayer (GitHub Pages Ready)**
  - **PeerJS Room Codes & Shareable Invite Links** (`?room=taikyoku-xxxxxx`) — host picks board scale & time control, guest clicks the link to join
  - **Zero-Broker Manual WebRTC SDP** — copy/paste Offer & Answer tokens with no signaling server required
  - Live move/drop/multi-step/evolution/clock sync, P2P chat, resignation, and rematch requests
- **Training Hub**
  - **4-Phase Strategy Curriculum** (openings, 16 castles/strategies, mid-game, end-game)
  - **Tsume-Shōgi Dojo**, **40 Academy Lessons**, and **208+ Piece Legend & Vector Inspector**
- **20 AI Masters** spanning beginner to expert playstyles

## Play Online (No Install)

1. Open **https://nothm.github.io/Shogi-Master/**.
2. Play locally against any of the **20 AI Masters** or in **Pass & Play** mode, or open the **Online** tab to host/join a **WebRTC P2P** room with a friend.

## Local Development

```bash
npm install
npm run dev      # Starts Vite + Express WebSocket matchmaking server (server.ts)
npm run lint     # TypeScript type-check (tsc --noEmit)
npm run build    # Production static build to dist/
```

## Deployment

Pushes to `main` automatically build and deploy `dist/` to GitHub Pages via [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).
