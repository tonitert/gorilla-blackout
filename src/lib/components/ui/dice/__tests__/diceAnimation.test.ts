import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
	createDieThrow,
	dieFaces,
	getCubeTransform,
	getDieKeyframes,
	runDiceRoll,
	type DieThrow
} from '../diceAnimation';

const faces = [1, 2, 3, 4, 5, 6];
const dieThrow: DieThrow = { turnsX: 2, turnsY: -1, driftX: 0.4, driftY: -0.3, twist: 30 };

/** Reads [x, y, z, twist, rotateX, rotateY] back from a cube transform. */
function parseTransform(transform: unknown): number[] {
	return [...String(transform).matchAll(/(-?[\d.]+)(?:em|deg)/g)].map((match) => Number(match[1]));
}

/** How directly a face points at the viewer: 1 is straight at them, -1 straight away. */
function getFacing(face: number, rotateX: number, rotateY: number): number {
	const a = (rotateX * Math.PI) / 180;
	const b = (rotateY * Math.PI) / 180;
	const [x, y, z] = dieFaces[face - 1].normal;
	// z after rotateY, then after rotateX.
	const rotatedZ = -x * Math.sin(b) + z * Math.cos(b);
	return y * Math.sin(a) + rotatedZ * Math.cos(a);
}

function assertFlatTopView(transform: unknown, face: number) {
	const [x, y, z, twist, rotateX, rotateY] = parseTransform(transform);
	assert.ok(Math.abs(x) < 1e-3 && Math.abs(y) < 1e-3, 'die is centred');
	assert.equal(z, -0.5);
	assert.ok(Math.abs(twist) < 1e-2, 'die is upright');
	assert.ok(Math.abs(getFacing(face, rotateX, rotateY) - 1) < 1e-6, `face ${face} is on top`);
}

describe('getDieKeyframes', () => {
	for (const face of faces) {
		it(`starts flat on face 1 and lands flat on face ${face}`, () => {
			const { cube, shades } = getDieKeyframes(face, dieThrow);
			assertFlatTopView(cube[0].transform, 1);
			assertFlatTopView(cube.at(-1)?.transform, face);
			assertFlatTopView(getCubeTransform(dieFaces[face - 1].rotation), face);
			assert.ok(Number(shades[face - 1].at(-1)?.opacity) < 1e-6, 'the result is not shaded');
		});
	}

	it('tumbles through several faces and leaves the table in between', () => {
		const { cube } = getDieKeyframes(4, dieThrow);
		const frames = cube.map(({ transform }) => parseTransform(transform));
		const topFaces = new Set(
			frames.map(([, , , , x, y]) =>
				faces.reduce((top, face) => (getFacing(face, x, y) > getFacing(top, x, y) ? face : top))
			)
		);
		assert.ok(topFaces.size >= 4);
		assert.ok(Math.max(...frames.map(([, , z]) => z)) > 0.2);
	});

	it('starts slowly, speeds up and slows down before landing', () => {
		const { cube } = getDieKeyframes(4, dieThrow);
		const turns = cube.map(({ transform }) => parseTransform(transform)[4]);
		const last = turns.length - 1;
		const turnedBetween = (start: number, end: number) =>
			Math.abs(turns[Math.round(end * last)] - turns[Math.round(start * last)]);
		const middle = turnedBetween(0.4, 0.55);
		assert.ok(turnedBetween(0.05, 0.2) < middle / 2);
		assert.ok(turnedBetween(0.85, 1) < middle / 2);
	});

	it('never sinks into the table', () => {
		for (const { transform } of getDieKeyframes(5, dieThrow).cube) {
			const [, , z, , x, y] = parseTransform(transform);
			// Half the cube's vertical extent: one face of each opposite pair.
			const reach = [1, 2, 3].reduce((sum, face) => sum + Math.abs(getFacing(face, x, y)) / 2, 0);
			assert.ok(z - reach >= -1 - 1e-3);
		}
	});
});

describe('createDieThrow', () => {
	it('sends two dice in opposite directions', () => {
		for (const value of [0, 0.5, 0.99]) {
			assert.ok(createDieThrow(0, 2, () => value).driftX < 0);
			assert.ok(createDieThrow(1, 2, () => value).driftX > 0);
		}
	});
});

describe('runDiceRoll', () => {
	it('settles after the roll and reports the result after showing it', async () => {
		const events: unknown[] = [];
		await runDiceRoll({
			results: [4, 2],
			roll: async () => void events.push('rolled'),
			resultDisplayTime: 1000,
			wait: async (ms) => void events.push(ms),
			onSettled: () => events.push('settled'),
			onResult: (results) => events.push(results)
		});
		assert.deepEqual(events, ['rolled', 'settled', 1000, [4, 2]]);
	});

	it('does not emit a result after cancellation', async () => {
		let resultCalled = false;
		let waitCount = 0;
		await runDiceRoll({
			results: [4],
			roll: async () => void (waitCount += 1),
			resultDisplayTime: 1000,
			wait: async () => void (waitCount += 1),
			onSettled: () => {},
			onResult: () => (resultCalled = true),
			shouldContinue: () => waitCount < 2
		});
		assert.equal(resultCalled, false);
	});
});
