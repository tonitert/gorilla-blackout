# Gorilla Blackout

Gorilla Blackout, made with Svelte.

Git LFS is not used at the moment due to it giving the error "batch response: Git LFS is disabled for this repository." when pushing to GitHub.

## Prerequisites

- [Node.js](https://nodejs.org/) v22.18.0 or higher (specified in `.nvmrc`)
- [pnpm](https://pnpm.io/) package manager

### Installing pnpm

If you don't have pnpm installed, you can install it globally:

```bash
npm install -g pnpm
```

## Installation

Install the project dependencies:

```bash
pnpm install
```

## Dev Container

The repository includes a Dockerfile-based devcontainer in `.devcontainer/devcontainer.json`.

It provides:

- Node.js 22
- pnpm 10.31.0
- OpenAI Codex CLI
- OpenCode CLI
- Playwright browser dependencies plus Chromium
- Automatic `pnpm install` for both the frontend and `backend/`

The container runs as `root` so package installs can write to Docker bind mounts reliably.

After opening the repo in the container, run the usual commands:

```bash
pnpm run dev
pnpm --dir backend run dev
```

Only port 5173 needs to be reachable from your browser: the dev server proxies multiplayer traffic to the backend inside the container (see [Multiplayer backend in development](#multiplayer-backend-in-development)).

## Development

### Running the Development Server

Start the multiplayer backend:

```bash
pnpm --dir backend install
pnpm --dir backend run dev
```

Start the frontend development server in a second terminal:

```bash
pnpm run dev
```

The frontend will be available at `http://localhost:5173` and backend at `http://localhost:3001`.

### Multiplayer backend in development

The dev server (`pnpm run dev`) uses the **local** backend, not the hosted one. The frontend sends multiplayer requests to its own origin, and Vite proxies `/api` and `/socket.io` (including WebSockets) to `http://localhost:3001`. Start the backend before playing multiplayer, otherwise lobby creation fails.

Because the frontend never calls `localhost:3001` directly, the same setup works when the dev server is opened from another device. To test multiplayer with phones on the same network, run `pnpm run dev --host` and open the network URL Vite prints. Join links and QR codes then point at that address.

To change where the backend is:

- `DEV_BACKEND_URL` changes the dev server's proxy target (default `http://localhost:3001`), e.g. `DEV_BACKEND_URL=http://localhost:3101 pnpm run dev`.
- `VITE_PUBLIC_BACKEND_URL` makes the browser call that backend directly, skipping the proxy. It works for `pnpm run dev` and is baked in by `pnpm build`. For example, `VITE_PUBLIC_BACKEND_URL=https://api.blackout.beer pnpm run dev` develops against the hosted backend.

Production builds (`pnpm build`, `pnpm run preview`, Docker, Cloudflare Pages) use `https://api.blackout.beer` unless `VITE_PUBLIC_BACKEND_URL` is set at build time. The logic lives in `src/lib/multiplayer/backendUrl.ts`.

### Preview Production Build

To preview the production build locally:

```bash
pnpm run preview
```

The preview has no proxy and uses the hosted backend. To preview against the local backend, build with `VITE_PUBLIC_BACKEND_URL=http://localhost:3001 pnpm build`.

## Building

Build the application for production:

```bash
pnpm build
```

The built files will be output to the `build` directory.

## Code Quality

### Linting

Check code for linting issues:

```bash
pnpm run lint
```

This runs both Prettier formatting checks and ESLint.

### Formatting

Automatically format code with Prettier:

```bash
pnpm run format
```

### Type Checking

Run Svelte type checking:

```bash
pnpm run check
```

To run type checking in watch mode:

```bash
pnpm run check:watch
```

## Testing

Run end-to-end tests with Playwright:

```bash
pnpm run test:e2e
```

This starts its own backend on port 3101 and a production build that points at it, so it does not need the dev servers running.

Or simply:

```bash
pnpm test
```

## Deployment

### Docker

Build and run the frontend + multiplayer backend using Docker:

```bash
docker-compose up --build
```

The frontend will be available at `http://localhost` and backend at `http://localhost:3001`.

### Cloudflare Pages

The application is deployed to Cloudflare Pages with the custom domain `blackout.beer`.

To deploy manually using Wrangler:

```bash
pnpm build
pnpx wrangler pages deploy
```

Alternatively, you can use the legacy deploy script (which deploys to GitHub Pages):

```bash
pnpm run deploy
```
