import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
	advancePointer,
	hasPassedOption,
	kickPointer,
	restingPointer
} from '../../components/game/tiles/elements/wheelPointer';

describe('wheelPointer', () => {
	it('detects when the wheel turns onto another option', () => {
		assert.equal(hasPassedOption(10, 29, 12), false);
		assert.equal(hasPassedOption(29, 31, 12), true);
		assert.equal(hasPassedOption(355, 2, 12), true);
		assert.equal(hasPassedOption(31, 179, 2), false);
		assert.equal(hasPassedOption(179, 181, 2), true);
	});

	it('ignores a still wheel and the slight backward turn at the start of a spin', () => {
		assert.equal(hasPassedOption(30, 30, 12), false);
		assert.equal(hasPassedOption(0, 359.9, 12), false);
	});

	it('swings the pointer with the wheel and returns it to rest', () => {
		let motion = kickPointer(restingPointer);
		let peak = 0;
		for (let frame = 0; frame < 120; frame++) {
			motion = advancePointer(motion, 1 / 60);
			peak = Math.max(peak, motion.angle);
		}
		assert.ok(peak > 12 && peak <= 30, `peak was ${peak}`);
		assert.equal(motion, restingPointer);
	});

	it('stays bounded when pegs hit it faster than it can return', () => {
		let motion = restingPointer;
		for (let frame = 0; frame < 300; frame++) {
			motion = advancePointer(frame % 2 ? motion : kickPointer(motion), 1 / 60);
			assert.ok(Math.abs(motion.angle) <= 30, `angle was ${motion.angle}`);
		}
	});
});
