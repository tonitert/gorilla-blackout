<script lang="ts">
	import { onMount } from 'svelte';
	import { ElementPropsTile } from './elementProps';
	import { getRandomIntExcluding } from '$lib/helpers/wait';
	import { isValidTargetIndex } from './advancedTileState';
	import { sips } from '$lib/i18n/drinks';
	import { defaultDrinkMultiplier } from '$lib/drinkMultiplier';
	import { m } from '$lib/paraglide/messages';

	const targetKey = 'challenge_targetIndex';
	const {
		players,
		currentPlayerIndex,
		tileState,
		setTileState,
		canAct = true,
		drinkMultiplier = defaultDrinkMultiplier
	}: ElementPropsTile = $props();
	let targetIndex = $state<number | null>(null);

	function applyTarget(nextTargetIndex: number, options: { broadcast?: boolean } = {}) {
		const { broadcast = canAct } = options;

		if (!isValidTargetIndex(players.length, currentPlayerIndex, nextTargetIndex)) {
			return;
		}

		targetIndex = nextTargetIndex;

		if (broadcast) {
			setTileState?.((prev) =>
				prev[targetKey] === nextTargetIndex ? prev : { ...prev, [targetKey]: nextTargetIndex }
			);
		}
	}

	onMount(() => {
		if (!canAct) return;

		const remoteTargetIndex = tileState?.[targetKey];

		if (isValidTargetIndex(players.length, currentPlayerIndex, remoteTargetIndex)) {
			applyTarget(remoteTargetIndex, { broadcast: false });
			return;
		}

		applyTarget(getRandomIntExcluding(0, players.length, currentPlayerIndex));
	});

	$effect(() => {
		const remoteTargetIndex = tileState?.[targetKey];

		if (
			isValidTargetIndex(players.length, currentPlayerIndex, remoteTargetIndex) &&
			remoteTargetIndex !== targetIndex
		) {
			applyTarget(remoteTargetIndex, { broadcast: false });
		}
	});
</script>

{#if targetIndex !== null}
	<p class="text-center text-xl">
		{m.tile_challenge_text({
			name: players[targetIndex].name,
			sips: sips(10, drinkMultiplier)
		})}
	</p>
{/if}
