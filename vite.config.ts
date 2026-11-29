import { paraglideVitePlugin } from '@inlang/paraglide-js';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { imagetools } from 'vite-imagetools';
import { defaultDevBackendTarget } from './src/lib/multiplayer/backendUrl';

// In `pnpm run dev` the frontend talks to its own origin and these routes are forwarded to the
// local multiplayer backend (`pnpm --dir backend run dev`). Set DEV_BACKEND_URL to proxy to a
// backend elsewhere. Only the dev server proxies; builds use VITE_PUBLIC_BACKEND_URL or the
// hosted backend (see src/lib/multiplayer/backendUrl.ts).
const devBackendTarget = process.env.DEV_BACKEND_URL || defaultDevBackendTarget;

export default defineConfig({
	server: {
		allowedHosts: ['tonipc.kitty-celsius.ts.net'],
		proxy: {
			'/api': { target: devBackendTarget, changeOrigin: true },
			'/socket.io': { target: devBackendTarget, changeOrigin: true, ws: true }
		}
	},

	plugins: [
		tailwindcss(),
		sveltekit(),
		imagetools({
			defaultDirectives: () => {
				return new URLSearchParams({
					format: 'webp'
				});
			}
		}),
		paraglideVitePlugin({
			project: './project.inlang',
			outdir: './src/lib/paraglide',
			strategy: ['localStorage', 'baseLocale']
		})
	]
});
