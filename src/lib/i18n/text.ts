import { defaultDrinkMultiplier } from '../drinkMultiplier';

/**
 * Text that may need to be translated at render time. Module-level data (tiles, wheel options,
 * announcements) stores a getter such as `() => m.tile_shot()` so the current locale is read when
 * the text is displayed rather than when the module is first loaded. Text that mentions an amount
 * of drinks takes the game's drink multiplier as an argument.
 */
export type LocalizedText = string | ((drinkMultiplier: number) => string);

export function resolveText(text: LocalizedText, drinkMultiplier?: number): string;
export function resolveText(
	text: LocalizedText | undefined,
	drinkMultiplier?: number
): string | undefined;
export function resolveText(
	text: LocalizedText | undefined,
	drinkMultiplier: number = defaultDrinkMultiplier
): string | undefined {
	return typeof text === 'function' ? text(drinkMultiplier) : text;
}
