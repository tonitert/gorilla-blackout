import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
	buildSlide,
	buildZoomedMove,
	getMoveTiming,
	getTileOrigin,
	type TokenMove
} from '../boardMovement';

function moveBetween(fromPosition: number, toPosition: number): TokenMove {
	const [fromX, fromY] = getTileOrigin(fromPosition);
	const [toX, toY] = getTileOrigin(toPosition);
	return {
		fromPosition,
		toPosition,
		from: [fromX + 1, fromY + 5],
		to: [toX + 4, toY + 2],
		size: 9
	};
}

function parseTransform(transform: string) {
	const [x, y, scale = 1] = transform.match(/-?\d+(\.\d+)?/g)!.map(Number);
	return { x, y, scale };
}

describe('getTileOrigin', () => {
	it('moves exactly one tile at a time until the finish', () => {
		for (let position = 0; position < 54; position++) {
			const [x1, y1] = getTileOrigin(position);
			const [x2, y2] = getTileOrigin(position + 1);
			assert.equal(Math.abs(x1 - x2) + Math.abs(y1 - y2), 12, `step from ${position}`);
		}
		assert.deepEqual(getTileOrigin(0), [0, 0]);
		assert.deepEqual(getTileOrigin(14), [84, 84]);
		assert.deepEqual(getTileOrigin(55), [36, 24]);
	});
});

describe('buildZoomedMove', () => {
	const moves = [
		moveBetween(0, 6),
		moveBetween(5, 9),
		moveBetween(53, 18),
		moveBetween(38, 0),
		moveBetween(54, 55)
	];

	it('starts and ends with the whole board visible and the token in place', () => {
		for (const move of moves) {
			const { camera, token } = buildZoomedMove(move);
			for (const frame of [camera[0], camera.at(-1)!]) {
				const { x, y, scale } = parseTransform(frame.transform);
				assert.deepEqual([Math.abs(x), Math.abs(y), scale], [0, 0, 1]);
			}
			assert.equal(token[0].transform, buildSlide(move)[0].transform);
			const end = parseTransform(token.at(-1)!.transform);
			assert.deepEqual([Math.abs(end.x), Math.abs(end.y)], [0, 0]);
		}
	});

	it('never shows anything outside the board', () => {
		for (const move of moves) {
			for (const { transform } of buildZoomedMove(move).camera) {
				const { x, y, scale } = parseTransform(transform);
				for (const offset of [x, y]) {
					assert.ok(offset <= 0.01, transform);
					assert.ok(offset + scale * 100 >= 99.9, transform);
				}
			}
		}
	});

	it('keeps the moving token fully in view', () => {
		for (const move of moves) {
			const { camera, token } = buildZoomedMove(move);
			camera.forEach((frame, i) => {
				const view = parseTransform(frame.transform);
				const offset = parseTransform(token[i].transform);
				const left = 2 + move.to[0] + (offset.x / 100) * move.size;
				const top = 100 - 2 - move.to[1] - move.size + (offset.y / 100) * move.size;
				for (const [start, translate] of [
					[left, view.x],
					[top, view.y]
				]) {
					assert.ok(translate + start * view.scale >= -1, `${frame.transform} frame ${i}`);
					assert.ok(
						translate + (start + move.size) * view.scale <= 101,
						`${frame.transform} frame ${i}`
					);
				}
			});
		}
	});

	it('caps the duration of long moves', () => {
		assert.ok(getMoveTiming(moveBetween(0, 1)).totalMs < 2000);
		assert.ok(getMoveTiming(moveBetween(53, 18)).totalMs < 4000);
	});
});
