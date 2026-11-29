# Overview 

Gorilla Blackout is a web application built with SvelteKit 5, TypeScript, and Tailwind CSS. The project uses pnpm as the package manager and is deployed to Cloudflare Pages. with `@sveltejs/adapter-static`.

The application is a board drinking game. In the game multiple players move through the board, and get shown various tiles with various tasks. The first player to get to the finish wins.

# Usage

## Install

```bash
pnpm install
```

## Development Server

```bash
pnpm --dir backend run dev   # multiplayer backend on http://localhost:3001
pnpm run dev                 # frontend on http://localhost:5173
```

The dev server uses the local backend: `src/lib/multiplayer/backendUrl.ts` returns the page's own origin in dev, and `vite.config.ts` proxies `/api` and `/socket.io` to `DEV_BACKEND_URL` (default `http://localhost:3001`). Start the backend before testing multiplayer. `VITE_PUBLIC_BACKEND_URL` overrides this and is what production builds and e2e tests use; without it, builds use `https://api.blackout.beer`.

## Practices

You must use the Playwright MCP server to completely test all changes in the browser.
Write unit and UI tests for new changes.
Test new changes after writing them.
## Translations

UI text is translated with Paraglide (`messages/fi.json`, `messages/en.json`). Finnish is the default language. Never hardcode user-visible text: add a key to both message files and call `m.key()` from `$lib/paraglide/messages`. In module-level data (tiles, wheel options, announcements), store a getter such as `() => m.key()` so the text follows the selected language. Images are not translated.
