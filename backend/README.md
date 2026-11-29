# Gorilla Blackout backend

Fastify + Socket.IO backend for multiplayer lobbies.

## Run locally

```bash
pnpm install
pnpm dev
```

Server runs on `http://localhost:3001` (set `PORT` to change it).

The frontend dev server (`pnpm run dev` in the repo root) proxies `/api` and `/socket.io` to this server, so start it before playing multiplayer locally. If it runs on another port or host, start the frontend with `DEV_BACKEND_URL=http://host:port pnpm run dev`. See "Multiplayer backend in development" in the root README.

## Build

```bash
pnpm build   # compiles src/ to dist/ (gitignored)
pnpm start   # runs dist/index.js
```

The Docker image runs both steps itself.

## API

- `POST /api/lobbies` create lobby with host
- `POST /api/lobbies/:code/join` join lobby by code
- `GET /api/lobbies/:code` fetch lobby info
- `POST /api/lobbies/:code/player` update player name/image before game starts
- `POST /api/lobbies/:code/start` start the game as host

Socket events:

- `lobby:update`
- `game:state`
- `game:state:update`
