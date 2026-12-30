<script lang="ts">
	import { type ElementProps } from './elementProps';
	import { type SvelteComponent, type Component } from 'svelte';
	import Text from './text.svelte';
	import Spinner, { SpinnerOption } from './Spinner.svelte';

	import wheel5050 from '$lib/assets/5050.png';
	import wheelImage from '$lib/assets/rajupyora.png';
	import MoveToStart from './raju/MoveToStart.svelte';
	import { wheelImageSize, wheelNumbers } from '../../drinkNumbers/slots';
	import { scaleDrinks } from '$lib/drinkMultiplier';
	import { formatDrinkMultiplier, sips } from '$lib/i18n/drinks';
	import { m } from '$lib/paraglide/messages';

	const {
		players,
		setActionButtonText,
		movePlayer,
		currentPlayerIndex,
		positions,
		tileState,
		setTileState,
		canAct,
		drinkMultiplier
	}: ElementProps = $props();

	let spinnerInstance: SvelteComponent | undefined = $state(undefined);

	const options: SpinnerOption<any>[] = [
		{
			name: () => m.wheel_group_shot()
		},
		{
			name: (multiplier) => m.wheel_drink_and_give({ count: scaleDrinks(10, multiplier) })
		},
		{
			name: () => m.wheel_back_to_start(),
			element: MoveToStart,
			props: {
				movePlayer,
				currentPlayerIndex,
				positions
			}
		},
		// 50/50
		new SpinnerOption(undefined, Spinner, {
			animation: false,
			options: [
				new SpinnerOption(() => m.wheel_take3_shots()),
				new SpinnerOption(() => m.wheel_give3_shots())
			],
			spinsBeforeStop: 6,
			spinnerImage: wheel5050,
			depth: 1,
			setActionButtonText: setActionButtonText
		}),
		{
			name: (multiplier) => m.wheel_least_drunk_drinks({ count: scaleDrinks(10, multiplier) })
		},
		{
			name: (multiplier) =>
				multiplier === 1
					? m.wheel_drink_card_value()
					: m.wheel_drink_card_value_multiplied({ multiplier: formatDrinkMultiplier(multiplier) })
		},
		{
			name: (multiplier) => m.wheel_drink({ count: scaleDrinks(5, multiplier) })
		},
		new SpinnerOption(() => m.wheel_super_rule(), Text, {
			text: () => m.wheel_super_rule_text()
		}),
		{
			name: (multiplier) => m.wheel_give({ count: scaleDrinks(50, multiplier) })
		},
		{
			name: () => m.wheel_empty_drink()
		},
		{
			name: (multiplier) => m.wheel_drink_and_give_sips({ sips: sips(10, multiplier) })
		},
		{
			name: () => m.wheel_take_shot()
		}
	];
	const spinsBeforeStop = 6;

	export function onActionButtonClick() {
		spinnerInstance?.onActionButtonClick?.();
	}
</script>

<Spinner
	{options}
	{spinsBeforeStop}
	animation={true}
	spinnerImage={wheelImage}
	spinnerNumbers={wheelNumbers}
	spinnerImageSize={wheelImageSize}
	{drinkMultiplier}
	animationDuration={15000}
	{players}
	{setActionButtonText}
	{tileState}
	{setTileState}
	{canAct}
	depth={0}
	bind:this={spinnerInstance}
	topOffset={6}
/>
