<script lang="ts">
	import { formatDrinkMultiplier } from '$lib/i18n/drinks';
	import DrinkNumbers from './DrinkNumbers.svelte';
	import { getNumbersCenter, type NumberSlot } from './layout';
	import { tileImageSize } from './slots';

	const {
		image,
		alt,
		numbers = [],
		multiplier,
		merged,
		animated,
		onMerged
	}: {
		image: string;
		alt?: string;
		numbers?: NumberSlot[];
		multiplier: number;
		/** Whether the multiplier has already hit the number, so the final amount is shown. */
		merged: boolean;
		/** Whether to play the effects at all. */
		animated: boolean;
		onMerged: () => void;
	} = $props();

	const target = $derived(getNumbersCenter(numbers, tileImageSize));

	// Spread evenly around the circle, with varying distance, size and color. Distances are in
	// percent of the tile, so the explosion scales with the board.
	const colors = ['#fff6c2', '#ffd815', '#ff8a00', '#ff2a00'];
	const particles = Array.from({ length: 28 }, (_, i) => {
		const angle = (i / 28) * 2 * Math.PI + (i % 3) * 0.12;
		const distance = 45 + ((i * 37) % 50);
		return {
			x: Math.cos(angle) * distance,
			y: Math.sin(angle) * distance,
			size: 3 + ((i * 7) % 5),
			color: colors[i % colors.length],
			duration: 600 + ((i * 53) % 400)
		};
	});
</script>

<div
	class="tile relative w-[40%]"
	class:shake={animated && merged}
	style:--target-x="{target.x}%"
	style:--target-y="{target.y}%"
>
	<img src={image} {alt} class="w-full" />
	{#if numbers.length > 0}
		<div class="absolute inset-0" class:pop={animated && merged}>
			<DrinkNumbers slots={numbers} size={tileImageSize} multiplier={merged ? multiplier : 1} />
		</div>
	{/if}

	{#if animated && !merged}
		<div
			class="badge"
			data-testid="multiplier-badge"
			aria-hidden="true"
			onanimationend={(e) => {
				if (e.animationName.endsWith('badge-fly')) onMerged();
			}}
		>
			{formatDrinkMultiplier(multiplier)}×
		</div>
	{:else if animated}
		<div class="explosion" data-testid="multiplier-explosion" aria-hidden="true">
			<div class="flash"></div>
			<div class="ring"></div>
			<div class="late ring"></div>
			{#each particles as particle, i (i)}
				<div
					class="orbit"
					style:--x="{particle.x}%"
					style:--y="{particle.y}%"
					style:--duration="{particle.duration}ms"
				>
					<span style:width="{particle.size}%" style:background={particle.color}></span>
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.tile {
		container-type: inline-size;
	}

	.badge {
		position: absolute;
		z-index: 10;
		left: 131%;
		top: 50%;
		translate: -50% -50%;
		font-family: 'Archivo Black', 'Arial Black', sans-serif;
		font-size: 27cqw;
		line-height: 1;
		white-space: nowrap;
		color: #ffd815;
		-webkit-text-stroke: 0.12em #000;
		paint-order: stroke fill;
		filter: drop-shadow(0 0 0.12em #ff5a00);
		animation:
			badge-appear 450ms 500ms cubic-bezier(0.2, 1.6, 0.4, 1) backwards,
			badge-fly 450ms 1500ms cubic-bezier(0.6, -0.4, 0.9, 0.6) forwards;
	}

	@keyframes badge-appear {
		from {
			opacity: 0;
			scale: 0;
			rotate: -40deg;
		}
	}

	/* Pulls back first (the easing starts negative), then slams into the number. */
	@keyframes badge-fly {
		to {
			left: var(--target-x);
			top: var(--target-y);
			scale: 0.7;
			rotate: -360deg;
		}
	}

	.pop {
		transform-origin: var(--target-x) var(--target-y);
		animation: number-pop 700ms cubic-bezier(0.2, 1.4, 0.4, 1);
	}

	@keyframes number-pop {
		from {
			scale: 0;
		}
		45% {
			scale: 1.7;
		}
	}

	.shake {
		animation: tile-shake 450ms linear;
	}

	@keyframes tile-shake {
		15% {
			transform: translate(-3%, 2%) rotate(-2deg);
		}
		30% {
			transform: translate(3%, -2%) rotate(2deg);
		}
		50% {
			transform: translate(-2%, -1%) rotate(-1deg);
		}
		70% {
			transform: translate(1%, 1%) rotate(1deg);
		}
	}

	/* Same size as the tile and centered on the number, so percentages are relative to the tile. */
	.explosion {
		position: absolute;
		z-index: 10;
		width: 100%;
		aspect-ratio: 1;
		left: var(--target-x);
		top: var(--target-y);
		translate: -50% -50%;
		pointer-events: none;
	}

	.flash,
	.ring,
	.orbit {
		position: absolute;
		inset: 0;
		opacity: 0;
	}

	.flash {
		border-radius: 50%;
		background: radial-gradient(
			circle,
			#fff 0 15%,
			#ffe96b 30%,
			#ff8a00 48%,
			rgb(255 42 0 / 0.5) 60%,
			transparent 70%
		);
		animation: flash 500ms ease-out;
	}

	@keyframes flash {
		from {
			opacity: 1;
			scale: 0.2;
		}
		40% {
			opacity: 1;
			scale: 1.2;
		}
		to {
			opacity: 0;
			scale: 1.5;
		}
	}

	.ring {
		border: 3cqw solid #ffd815;
		border-radius: 50%;
		animation: ring 650ms ease-out;
	}

	.ring.late {
		border-color: #ff5a00;
		animation-delay: 120ms;
	}

	@keyframes ring {
		from {
			opacity: 1;
			scale: 0.1;
		}
		to {
			opacity: 0;
			scale: 2;
		}
	}

	.orbit {
		display: grid;
		place-items: center;
		animation: particle var(--duration) cubic-bezier(0.1, 0.7, 0.4, 1);
	}

	.orbit span {
		aspect-ratio: 1;
		border-radius: 50%;
		box-shadow: 0 0 2cqw #ff8a00;
	}

	@keyframes particle {
		from {
			opacity: 1;
			transform: none;
		}
		60% {
			opacity: 1;
		}
		to {
			opacity: 0;
			transform: translate(var(--x), var(--y));
		}
	}
</style>
