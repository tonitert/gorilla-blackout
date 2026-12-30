<script lang="ts">
	import '@fontsource/archivo-black/latin-400.css';
	import '@fontsource/ultra/latin-400.css';
	import { layoutNumber, type NumberSlot } from './layout';

	const {
		slots,
		size,
		multiplier
	}: {
		slots: NumberSlot[];
		size: { width: number; height: number };
		multiplier: number;
	} = $props();
</script>

<!-- Drawn on top of an image with the same aspect ratio. The amounts are also in the tile text. -->
<svg
	viewBox="0 0 {size.width} {size.height}"
	class="pointer-events-none absolute inset-0 h-full w-full select-none"
	aria-hidden="true"
	data-testid="drink-numbers"
>
	{#each slots as slot, i (i)}
		{@const number = layoutNumber(slot, multiplier)}
		<text
			transform={number.transform}
			y={number.baseline}
			text-anchor="middle"
			font-size={number.fontSize}
			fill={number.style.fill}
			stroke={number.style.stroke}
			stroke-width={number.strokeWidth}
			stroke-linejoin="round"
			paint-order="stroke"
			style:font-family="'{number.style.font}', 'Arial Black', sans-serif"
			style:font-weight="400"
			style:filter={number.style.filter}>{number.text}</text
		>
	{/each}
</svg>
