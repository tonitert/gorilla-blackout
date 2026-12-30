export type DiceRollOptions = {
	results: number[];
	/** Resolves when the dice have landed. */
	roll: () => Promise<void>;
	resultDisplayTime: number;
	wait: (ms: number) => Promise<void>;
	onSettled: () => void;
	onResult: (results: number[]) => void;
	shouldContinue?: () => boolean;
};

/** Describes how a single die tumbles. Randomised so that no two throws look the same. */
export type DieThrow = {
	/** Whole extra turns around the screen's x and y axes. The sign sets the direction. */
	turnsX: number;
	turnsY: number;
	/** Sideways and vertical drift at the middle of the throw, in die widths. */
	driftX: number;
	driftY: number;
	/** Twist around the viewing axis at the middle of the throw, in degrees. */
	twist: number;
};

export type DieKeyframes = {
	cube: Keyframe[];
	shadow: Keyframe[];
	/** Darkness of each face (index 0 is face 1), so that sides facing away look shaded. */
	shades: Keyframe[][];
};

type Vector = [number, number, number];
type DieFace = {
	normal: Vector;
	/** Places the face on the cube. */
	placement: string;
	/** Cube rotation in degrees that turns the face straight towards the viewer. */
	rotation: { x: number; y: number };
};

/** Faces 1-6. Opposite faces add up to seven, and an unrotated cube shows face 1. */
export const dieFaces: DieFace[] = [
	{ normal: [0, 0, 1], placement: 'rotateY(0deg)', rotation: { x: 0, y: 0 } },
	{ normal: [0, -1, 0], placement: 'rotateX(90deg)', rotation: { x: -90, y: 0 } },
	{ normal: [1, 0, 0], placement: 'rotateY(90deg)', rotation: { x: 0, y: -90 } },
	{ normal: [-1, 0, 0], placement: 'rotateY(-90deg)', rotation: { x: 0, y: 90 } },
	{ normal: [0, 1, 0], placement: 'rotateX(-90deg)', rotation: { x: 90, y: 0 } },
	{ normal: [0, 0, -1], placement: 'rotateY(180deg)', rotation: { x: 0, y: 180 } }
];

/** Share of the roll during which the die still lies flat before it is thrown. */
const restShare = 0.05;
const keyframeCount = 72;
const maxShade = 0.55;

/** Each hop is lower, shorter and slower than the previous one. The last one ends flat. */
const hops = [
	{ endTime: 0.5, endProgress: 0.58, height: 0.8 },
	{ endTime: 0.8, endProgress: 0.87, height: 0.28 },
	{ endTime: 1, endProgress: 1, height: 0.06 }
];

export function clampDieFace(value: number): number {
	return Math.min(6, Math.max(1, value));
}

/** Starts slowly, is fastest halfway through, and slows down towards the end. */
function easeInOut(time: number): number {
	return (1 - Math.cos(Math.PI * time)) / 2;
}

function getThrowPosition(time: number): { progress: number; height: number } {
	let startTime = 0;
	let startProgress = 0;
	for (const hop of hops) {
		if (time < hop.endTime) {
			const t = (time - startTime) / (hop.endTime - startTime);
			return {
				progress: startProgress + (hop.endProgress - startProgress) * t,
				height: hop.height * 4 * t * (1 - t)
			};
		}
		startTime = hop.endTime;
		startProgress = hop.endProgress;
	}
	return { progress: 1, height: 0 };
}

/** The direction towards the viewer, in the coordinates of a cube rotated by x and y. */
function getViewerDirection(x: number, y: number): Vector {
	const a = (x * Math.PI) / 180;
	const b = (y * Math.PI) / 180;
	return [-Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)];
}

export function getCubeTransform(
	rotation: { x: number; y: number },
	{ x = 0, y = 0, z = 0, twist = 0 } = {}
): string {
	// The cube's centre sits half a die below the screen plane, so a resting die's top face
	// is drawn at its exact size.
	const position = [x, y, z - 0.5].map((value) => `${value.toFixed(4)}em`).join(', ');
	return `translate3d(${position}) rotateZ(${twist.toFixed(2)}deg) rotateX(${rotation.x.toFixed(2)}deg) rotateY(${rotation.y.toFixed(2)}deg)`;
}

export function createDieThrow(
	index: number,
	count: number,
	random: () => number = Math.random
): DieThrow {
	const randomSign = () => (random() < 0.5 ? -1 : 1);
	// Dice next to each other drift apart so that they never pass through one another.
	const side = count === 1 ? randomSign() : index < count / 2 ? -1 : 1;
	return {
		turnsX: randomSign() * (random() < 0.5 ? 1 : 2),
		turnsY: randomSign(),
		// A single die is twice as big, so it has less room to drift before leaving the board.
		driftX: side * (count === 1 ? 0.15 + random() * 0.15 : 0.3 + random() * 0.25),
		driftY: count === 1 ? random() * 0.05 : -0.1 - random() * 0.15,
		twist: randomSign() * (20 + random() * 30)
	};
}

/** Keyframes for a die that starts flat on face 1, tumbles, and lands flat on `result`. */
export function getDieKeyframes(result: number, dieThrow: DieThrow): DieKeyframes {
	const target = dieFaces[clampDieFace(result) - 1].rotation;
	const totalX = target.x + dieThrow.turnsX * 360;
	const totalY = target.y + dieThrow.turnsY * 360;

	const cube: Keyframe[] = [];
	const shadow: Keyframe[] = [];
	const shades: Keyframe[][] = dieFaces.map(() => []);

	for (let i = 0; i <= keyframeCount; i++) {
		const offset = i / keyframeCount;
		const time = easeInOut(Math.max(0, (offset - restShare) / (1 - restShare)));
		const { progress, height } = getThrowPosition(time);
		const rotation = { x: totalX * progress, y: totalY * progress };
		const viewer = getViewerDirection(rotation.x, rotation.y);
		const arc = Math.sin(Math.PI * progress);
		const x = dieThrow.driftX * arc;
		// A tilted cube reaches further down than a flat one. Raise it so its lowest corner
		// touches the table instead of sinking into it.
		const tiltLift = (viewer.reduce((sum, value) => sum + Math.abs(value), 0) - 1) / 2;
		const z = height + tiltLift;
		// Airborne dice look bigger, so move them up a little to keep them inside short tiles.
		const y = dieThrow.driftY * arc - z * 0.4;

		cube.push({
			offset,
			transform: getCubeTransform(rotation, { x, y, z, twist: dieThrow.twist * arc })
		});
		shadow.push({
			offset,
			transform: `translate3d(${(x + z * 0.45).toFixed(4)}em, ${(y + z * 0.9).toFixed(4)}em, -1em) scale(${(1 + z * 0.3).toFixed(4)})`,
			opacity: Math.max(0.3, 0.7 - z * 0.3)
		});
		dieFaces.forEach(({ normal }, face) => {
			const facing = normal.reduce((sum, value, axis) => sum + value * viewer[axis], 0);
			shades[face].push({ offset, opacity: (1 - Math.max(0, facing)) * maxShade });
		});
	}

	return { cube, shadow, shades };
}

export async function runDiceRoll({
	results,
	roll,
	resultDisplayTime,
	wait,
	onSettled,
	onResult,
	shouldContinue = () => true
}: DiceRollOptions): Promise<void> {
	await roll();
	if (!shouldContinue()) return;
	onSettled();
	await wait(resultDisplayTime);
	if (!shouldContinue()) return;
	onResult(results);
}
