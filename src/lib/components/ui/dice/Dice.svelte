<script lang="ts">
	import { onMount } from 'svelte';
	import { wait, getRandomInt } from '$lib/helpers/wait';
	import { m } from '$lib/paraglide/messages';
	import {
		clampDieFace,
		createDieThrow,
		dieFaces,
		getCubeTransform,
		getDieKeyframes,
		runDiceRoll
	} from './diceAnimation';

	import dice1 from '$lib/assets/dice/1.svg';
	import dice2 from '$lib/assets/dice/2.svg';
	import dice3 from '$lib/assets/dice/3.svg';
	import dice4 from '$lib/assets/dice/4.svg';
	import dice5 from '$lib/assets/dice/5.svg';
	import dice6 from '$lib/assets/dice/6.svg';

	const {
		count: dieCount = 1,
		result = () => {},
		rollDuration = 1700,
		resultDisplayTime = 1000,
		riggedResult
	}: {
		count?: number;
		result?: (results: number[]) => void;
		/** Time from the first top view until the dice have landed, in milliseconds. */
		rollDuration?: number;
		/** How long the landed dice stay visible before `result` is called, in milliseconds. */
		resultDisplayTime?: number;
		riggedResult?: number[];
	} = $props();

	const diceSizePercentage = 34;
	const images = [dice1, dice2, dice3, dice4, dice5, dice6];
	// The outcome is fixed when the roll starts, so the dice can tumble towards it.
	const results = (riggedResult ?? Array.from({ length: dieCount }, () => getRandomInt(1, 7))).map(
		clampDieFace
	);

	let settled = $state(false);
	const cubes: HTMLElement[] = $state([]);
	const shadows: HTMLElement[] = $state([]);

	onMount(() => {
		let cancelled = false;
		const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		const animations: Animation[] = [];
		if (!reduceMotion) {
			results.forEach((value, index) => {
				const keyframes = getDieKeyframes(value, createDieThrow(index, results.length));
				animations.push(
					cubes[index].animate(keyframes.cube, rollDuration),
					shadows[index].animate(keyframes.shadow, rollDuration)
				);
				cubes[index].querySelectorAll('.shade').forEach((shade, face) => {
					animations.push(shade.animate(keyframes.shades[face], rollDuration));
				});
			});
		}

		async function roll() {
			// Browsers may pause animations in background tabs. The timer keeps the game going there.
			await Promise.race([
				Promise.all(animations.map((animation) => animation.finished)),
				wait(rollDuration + 500)
			]);
			animations.forEach((animation) => animation.cancel());
		}

		runDiceRoll({
			results,
			roll,
			resultDisplayTime,
			wait,
			onSettled: () => (settled = true),
			onResult: result,
			shouldContinue: () => !cancelled
		});

		return () => {
			cancelled = true;
		};
	});
</script>

<div class="dice-area flex h-full w-full flex-wrap items-center justify-center">
	<div class="flex gap-2" style="font-size: {diceSizePercentage / results.length}cqw;">
		{#each results as value, index (index)}
			<!-- 1em is the width of one die. -->
			<div
				class="dice"
				role="img"
				aria-label={settled ? m.dice_result_alt({ number: value }) : m.dice_rolling_alt()}
				data-settled={settled}
			>
				<div bind:this={shadows[index]} class="shadow"></div>
				<div
					bind:this={cubes[index]}
					class="cube"
					style="transform: {getCubeTransform(dieFaces[value - 1].rotation)};"
				>
					{#each dieFaces as face, faceIndex (faceIndex)}
						<div class="face" style="transform: {face.placement} translateZ(0.5em);">
							<img src={images[faceIndex]} alt="" class="h-full w-full" />
							<div class="shade"></div>
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-area {
		container-type: inline-size;
	}

	.dice {
		position: relative;
		width: 1em;
		height: 1em;
		perspective: 5em;
	}

	.cube,
	.face,
	.shade,
	.shadow {
		position: absolute;
		inset: 0;
	}

	.cube {
		transform-style: preserve-3d;
	}

	.face {
		backface-visibility: hidden;
	}

	.shade {
		background: black;
		opacity: 0;
	}

	.shadow {
		inset: -0.15em;
		background: radial-gradient(closest-side, black 60%, transparent);
		opacity: 0;
	}
</style>
