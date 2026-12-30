<script lang="ts">
	import {
		drinkMultiplierStep,
		maxDrinkMultiplier,
		minDrinkMultiplier
	} from '$lib/drinkMultiplier';
	import { formatDrinkMultiplier } from '$lib/i18n/drinks';
	import { m } from '$lib/paraglide/messages';

	let {
		value,
		onChange,
		disabled = false
	}: {
		value: number;
		/** Called when the slider is released, not on every step while dragging. */
		onChange: (value: number) => void | Promise<void>;
		disabled?: boolean;
	} = $props();

	const id = $props.id();
	// Follows `value`, but can be ahead of it while the slider is being dragged.
	let shown = $derived(value);

	async function change(next: number) {
		await onChange(next);
		// Falls back to the current value if the change was not accepted.
		shown = value;
	}
</script>

<div class="flex flex-col gap-2">
	<div class="flex items-center justify-between">
		<label for={id}>{m.drink_multiplier_label()}</label>
		<output for={id} class="font-semibold" data-testid="drink-multiplier-value"
			>{formatDrinkMultiplier(shown)}×</output
		>
	</div>
	<input
		{id}
		type="range"
		class="w-full cursor-pointer accent-primary disabled:cursor-not-allowed disabled:opacity-50"
		min={minDrinkMultiplier}
		max={maxDrinkMultiplier}
		step={drinkMultiplierStep}
		value={shown}
		aria-valuetext="{formatDrinkMultiplier(shown)}×"
		{disabled}
		oninput={(e) => (shown = e.currentTarget.valueAsNumber)}
		onchange={(e) => change(e.currentTarget.valueAsNumber)}
	/>
	<p class="text-sm text-gray-400">{m.drink_multiplier_hint()}</p>
</div>
