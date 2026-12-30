import { m } from '$lib/paraglide/messages';
import { getLocale } from '$lib/paraglide/runtime';
import { scaleDrinks } from '$lib/drinkMultiplier';

/** "3 sips" for use as the object of a command ("Drink 3 sips!"). */
export function sips(base: number, multiplier: number): string {
	const count = scaleDrinks(base, multiplier);
	return count === 1 ? m.sips_one() : m.sips_other({ count });
}

/**
 * "3 sips" for use when someone else drinks ("Everyone drinks 3 sips!"). Finnish needs a
 * different form for a single sip here: "Juo 1 huikka", but "Kaikki juo 1 huikan".
 */
export function sipsDrunkBy(base: number, multiplier: number): string {
	const count = scaleDrinks(base, multiplier);
	return count === 1 ? m.sips_one_drunk_by() : m.sips_other({ count });
}

/** The multiplier as text, using the decimal separator of the selected language. */
export function formatDrinkMultiplier(multiplier: number): string {
	return multiplier.toLocaleString(getLocale());
}
