import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
	drinkMultiplierStep,
	maxDrinkMultiplier,
	minDrinkMultiplier,
	scaleDrinks
} from '../../drinkMultiplier';
import {
	getNumbersCenter,
	layoutNumber,
	type NumberSlot
} from '../../components/game/drinkNumbers/layout';
import {
	boardImageSize,
	boardNumbers,
	tileImageSize,
	tileNumbers,
	wheelImageSize,
	wheelNumbers
} from '../../components/game/drinkNumbers/slots';
import { selectActiveTileView } from '../../components/game/tiles/tileVariant';

const multipliers: number[] = [];
for (let x = minDrinkMultiplier; x <= maxDrinkMultiplier; x += drinkMultiplierStep) {
	multipliers.push(x);
}

describe('scaleDrinks', () => {
	it('multiplies and rounds to whole sips', () => {
		assert.equal(scaleDrinks(3, 1), 3);
		assert.equal(scaleDrinks(3, 2), 6);
		assert.equal(scaleDrinks(3, 1.5), 5);
		assert.equal(scaleDrinks(50, 3), 150);
	});

	it('never goes below one sip', () => {
		assert.equal(scaleDrinks(1, 0.5), 1);
		assert.equal(scaleDrinks(1, 0.1), 1);
	});
});

describe('drink numbers in images', () => {
	const slot: NumberSlot = { base: 5, style: 'plain', x: 100, y: 100, width: 50, height: 60 };

	it('shows the multiplied number', () => {
		assert.equal(layoutNumber(slot, 1).text, '5');
		assert.equal(layoutNumber(slot, 3).text, '15');
		assert.equal(layoutNumber({ ...slot, base: 3, suffix: '...' }, 2).text, '6...');
	});

	it('fills the original box at 1x and stays within the maximum width', () => {
		assert.ok(Math.abs(layoutNumber(slot, 1).width - 50) < 0.01);
		assert.ok(layoutNumber({ ...slot, maxWidth: 60 }, 3).width <= 60.01);
	});

	it('finds the center of the numbers for the multiplier to fly to', () => {
		const size = { width: 500, height: 520 };
		assert.deepEqual(getNumbersCenter([slot], size), { x: 25, y: 25 });
		assert.deepEqual(getNumbersCenter([slot, { ...slot, x: 200 }], size), { x: 35, y: 25 });
		assert.deepEqual(getNumbersCenter([], size), { x: 50, y: 50 });
	});

	const images = [
		...Object.entries(tileNumbers).map(([name, slots]) => ({
			name,
			slots: slots as NumberSlot[],
			size: tileImageSize
		})),
		{ name: 'board', slots: boardNumbers, size: boardImageSize },
		{ name: 'wheel', slots: wheelNumbers, size: wheelImageSize }
	];

	it('keeps every number inside its image at every multiplier', () => {
		for (const { name, slots, size } of images) {
			for (const imageSlot of slots) {
				for (const multiplier of multipliers) {
					const { width } = layoutNumber(imageSlot, multiplier);
					const right = Math.max(imageSlot.x + width, imageSlot.x + (imageSlot.width + width) / 2);
					assert.ok(right <= size.width, `${name} overflows at ${multiplier}x`);
				}
			}
		}
	});
});

describe('tile text', () => {
	it('passes the multiplier to the tile message', () => {
		const tile = { message: (multiplier: number) => `Drink ${scaleDrinks(4, multiplier)}` };
		assert.equal(selectActiveTileView(tile, 'landing').message, 'Drink 4');
		assert.equal(selectActiveTileView(tile, 'landing', 2).message, 'Drink 8');
	});
});
