export const productionBackendUrl = 'https://api.blackout.beer';

/** Default target of the dev server's `/api` and `/socket.io` proxy (see vite.config.ts). */
export const defaultDevBackendTarget = 'http://localhost:3001';

type BackendEnv = {
	DEV?: boolean;
	VITE_PUBLIC_BACKEND_URL?: string;
	PUBLIC_BACKEND_URL?: string;
};

/**
 * Base URL of the multiplayer backend.
 *
 * - `VITE_PUBLIC_BACKEND_URL` always wins (used by e2e tests and to point a dev server at a
 *   remote backend).
 * - The dev server (`pnpm run dev`) returns an empty string: requests go to the page's own
 *   origin and Vite proxies them to the local backend. This keeps working when the dev server
 *   is opened from a phone, through a tunnel or over https, where `localhost:3001` would not.
 * - Production builds use the hosted backend.
 */
export function resolveBackendUrl(env: BackendEnv): string {
	const configured = env.VITE_PUBLIC_BACKEND_URL || env.PUBLIC_BACKEND_URL;
	if (configured) {
		return configured.replace(/\/+$/, '');
	}

	return env.DEV ? '' : productionBackendUrl;
}
