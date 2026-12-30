/**
 * Pure geometry and timing for moving a player token along the board and following it with the
 * "camera" (a zoom + pan of the whole board). All board coordinates are percentages of the board's
 * size. Token coordinates are measured from the bottom left corner, like the CSS that places them.
 */
export type Point = [x: number, y: number];

export const tileSize = 12;
export const boardBorder = 2;

const zoomScale = 2.4;
const zoomInMs = 450;
const stepMs = 260;
// Long moves (35 back, back to start) speed up instead of taking tens of seconds.
const maxWalkMs = 2400;
const landingHoldMs = 400;
const zoomOutMs = 550;
const frameMs = 1000 / 30;
// The camera averages the token's path over this window so it glides through corners and hops.
const cameraSmoothingMs = 220;
const hopHeight = 1.6;

export const slideMs = 500;

/** Bottom left corner of a tile, excluding the board's border. The path spirals inwards. */
export function getTileOrigin(position: number): Point {
	const y =
		Math.min(7, position) -
		(position > 14 ? Math.min(21, position) - 14 : 0) +
		(position > 27 ? Math.min(33, position) - 27 : 0) -
		(position > 38 ? Math.min(43, position) - 38 : 0) +
		(position > 47 ? Math.min(51, position) - 47 : 0) -
		(position > 54 ? 3 : 0);
	const x =
		(position > 7 ? Math.min(14, position) - 7 : 0) -
		(position > 21 ? Math.min(27, position) - 21 : 0) +
		(position > 33 ? Math.min(38, position) - 33 : 0) -
		(position > 43 ? Math.min(47, position) - 43 : 0) +
		(position > 51 ? Math.min(54, position) - 51 : 0) -
		(position > 54 ? 2 : 0);
	return [x * tileSize, y * tileSize];
}

export interface TokenMove {
	fromPosition: number;
	toPosition: number;
	/** Where the token stood and will stand, including its random offset within the tile. */
	from: Point;
	to: Point;
	/** Token width and height. */
	size: number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const easeInOut = (t: number) => t * t * (3 - 2 * t);

export function getMoveTiming({ fromPosition, toPosition }: TokenMove) {
	const steps = Math.abs(toPosition - fromPosition);
	const walkMs = Math.min(steps * stepMs, maxWalkMs);
	const landedAt = zoomInMs + walkMs;
	const zoomOutAt = landedAt + landingHoldMs;
	return { steps, walkMs, landedAt, zoomOutAt, totalMs: zoomOutAt + zoomOutMs };
}

/** The token's coordinates at a moment of the move, and how high it is hopping. */
function tokenAt(move: TokenMove, timeMs: number): { point: Point; hop: number } {
	const { steps, walkMs } = getMoveTiming(move);
	const progress = walkMs === 0 ? 1 : clamp((timeMs - zoomInMs) / walkMs, 0, 1);
	if (progress === 0) return { point: move.from, hop: 0 };
	if (progress === 1) return { point: move.to, hop: 0 };

	const step = Math.min(Math.floor(progress * steps), steps - 1);
	const stepProgress = progress * steps - step;
	const direction = Math.sign(move.toPosition - move.fromPosition);
	const current = getTileOrigin(move.fromPosition + direction * step);
	const next = getTileOrigin(move.fromPosition + direction * (step + 1));
	const startOrigin = getTileOrigin(move.fromPosition);
	const endOrigin = getTileOrigin(move.toPosition);

	const coordinate = (axis: 0 | 1) =>
		lerp(current[axis], next[axis], easeInOut(stepProgress)) +
		// Blend from the token's offset within its first tile to the one within its last tile.
		lerp(move.from[axis] - startOrigin[axis], move.to[axis] - endOrigin[axis], progress);

	return {
		point: [coordinate(0), coordinate(1)],
		hop: hopHeight * Math.sin(Math.PI * stepProgress)
	};
}

function cameraTransform(move: TokenMove, timeMs: number): string {
	const { zoomOutAt, totalMs } = getMoveTiming(move);
	const zoom =
		timeMs < zoomInMs
			? easeInOut(timeMs / zoomInMs)
			: easeInOut(1 - clamp((timeMs - zoomOutAt) / (totalMs - zoomOutAt), 0, 1));

	const samples = 9;
	let x = 0;
	let y = 0;
	for (let i = 0; i < samples; i++) {
		const { point } = tokenAt(move, timeMs + cameraSmoothingMs * (i / (samples - 1) - 0.5) * 2);
		x += point[0] / samples;
		y += point[1] / samples;
	}
	const centerX = boardBorder + x + move.size / 2;
	const centerY = 100 - (boardBorder + y + move.size / 2);

	// Keep the board covering the whole viewport: tokens near an edge are not centered. Blending
	// from the identity transform keeps this true for every intermediate zoom level too.
	const translate = (center: number) =>
		zoom * clamp(50 - zoomScale * center, 100 * (1 - zoomScale), 0);
	const scale = 1 + zoom * (zoomScale - 1);
	return `translate(${translate(centerX).toFixed(3)}%, ${translate(centerY).toFixed(3)}%) scale(${scale.toFixed(4)})`;
}

/** Token offset from its final place. CSS translate percentages are relative to the token. */
function tokenTransform(move: TokenMove, point: Point, hop = 0): string {
	const x = ((point[0] - move.to[0]) / move.size) * 100;
	const y = (-(point[1] + hop - move.to[1]) / move.size) * 100;
	return `translate(${x.toFixed(3)}%, ${y.toFixed(3)}%)`;
}

/**
 * Keyframes for a zoomed move. They are computed up front so the browser can run both animations
 * on the compositor, which keeps them smooth and in sync on phones. Camera keyframes expect
 * `transform-origin: 0 0`.
 */
export function buildZoomedMove(move: TokenMove) {
	const { totalMs, zoomOutAt } = getMoveTiming(move);
	const frames = Math.ceil(totalMs / frameMs);
	const camera: { transform: string }[] = [];
	const token: { transform: string }[] = [];
	for (let i = 0; i <= frames; i++) {
		const time = (i / frames) * totalMs;
		const { point, hop } = tokenAt(move, time);
		camera.push({ transform: cameraTransform(move, time) });
		token.push({ transform: tokenTransform(move, point, hop) });
	}
	return { camera, token, totalMs, zoomOutAt };
}

/** Keyframes for sliding straight to the destination without the zoom effect. */
export function buildSlide(move: TokenMove): { transform: string }[] {
	return [
		{ transform: tokenTransform(move, move.from) },
		{ transform: tokenTransform(move, move.to) }
	];
}
