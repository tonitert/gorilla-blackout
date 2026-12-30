/** How the wheel's pointer reacts to the pegs between options: each peg kicks it, a spring returns it. */
export interface PointerMotion {
	/** Degrees; positive swings the tip along with the counterclockwise wheel. */
	angle: number;
	/** Degrees per second. */
	velocity: number;
}

export const restingPointer: PointerMotion = { angle: 0, velocity: 0 };

const kickVelocity = 900;
const stiffness = 700;
const damping = 18;
const maxAngle = 30;
const maxStepSeconds = 1 / 240;
// Longer gaps come from a background tab, where there is no motion worth catching up on.
const maxElapsedSeconds = 0.1;

export function kickPointer(motion: PointerMotion): PointerMotion {
	return { angle: motion.angle, velocity: kickVelocity };
}

export function advancePointer(motion: PointerMotion, elapsedSeconds: number): PointerMotion {
	let { angle, velocity } = motion;
	let remaining = Math.min(elapsedSeconds, maxElapsedSeconds);

	while (remaining > 0) {
		const step = Math.min(remaining, maxStepSeconds);
		velocity -= (stiffness * angle + damping * velocity) * step;
		angle += velocity * step;
		if (angle > maxAngle) {
			angle = maxAngle;
			velocity = 0;
		}
		remaining -= step;
	}

	return Math.abs(angle) < 0.05 && Math.abs(velocity) < 1 ? restingPointer : { angle, velocity };
}

/** Whether the wheel turned forward onto another option between two angles (degrees, 0-360). */
export function hasPassedOption(previous: number, current: number, optionCount: number): boolean {
	const turned = ((current - previous + 540) % 360) - 180;
	const optionSize = 360 / optionCount;

	return turned > 0 && Math.floor(previous / optionSize) !== Math.floor(current / optionSize);
}

/** Reads how far the wheel has turned (degrees, 0-360) from its computed CSS transform. */
export function getWheelAngle(wheel: HTMLElement): number {
	const { a, b } = new DOMMatrixReadOnly(getComputedStyle(wheel).transform);
	const degrees = (-Math.atan2(b, a) * 180) / Math.PI;

	return (degrees + 360) % 360;
}
