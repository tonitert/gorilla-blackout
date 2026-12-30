import { parseSettings, settingsStorageKey, type Settings } from './storedSettings';

const settings = $state<Settings>({ boardZoom: true });

export function getSettings(): Readonly<Settings> {
	return settings;
}

export function updateSettings(changes: Partial<Settings>) {
	Object.assign(settings, changes);
	try {
		localStorage.setItem(settingsStorageKey, JSON.stringify(settings));
	} catch {
		// Storage can be unavailable (private mode, blocked site data); the choice just won't persist.
	}
}

/** Applies the stored settings. Call in the browser, after hydration. */
export function initSettings() {
	const defaults: Settings = {
		boardZoom: !window.matchMedia('(prefers-reduced-motion: reduce)').matches
	};
	let stored: string | null = null;
	try {
		stored = localStorage.getItem(settingsStorageKey);
	} catch {
		// Fall through to the defaults.
	}
	Object.assign(settings, parseSettings(stored, defaults));
}
