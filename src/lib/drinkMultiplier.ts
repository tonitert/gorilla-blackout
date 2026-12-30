export const minDrinkMultiplier = 0.5;
export const maxDrinkMultiplier = 3;
export const drinkMultiplierStep = 0.5;
export const defaultDrinkMultiplier = 1;

/** Scales a number of sips. Always a whole number, and never less than one sip. */
export function scaleDrinks(base: number, multiplier: number): number {
	return Math.max(1, Math.round(base * multiplier));
}
