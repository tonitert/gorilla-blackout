export interface Settings {
	/** Zoom the board in on a player while they move. */
	boardZoom: boolean;
}

export const settingsStorageKey = 'gorillaBlackoutSettings';

/** Reads stored settings, falling back to the defaults for anything missing or invalid. */
export function parseSettings(stored: string | null, defaults: Settings): Settings {
	if (!stored) return defaults;
	try {
		const parsed = JSON.parse(stored);
		return {
			boardZoom: typeof parsed?.boardZoom === 'boolean' ? parsed.boardZoom : defaults.boardZoom
		};
	} catch {
		return defaults;
	}
}
