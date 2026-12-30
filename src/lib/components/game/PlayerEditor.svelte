<script lang="ts">
	import Button from '$lib/components/ui/button/button.svelte';
	import * as Dialog from '$lib/components/ui/dialog/index.js';
	import DrinkMultiplierSlider from './DrinkMultiplierSlider.svelte';
	import PlayerSelector from './PlayerSelector.svelte';
	import type { Player } from '$lib/player';
	import { lastTilePosition } from './Game.svelte';
	import { playerImages } from './playerImages';
	import QrCode from '$lib/components/ui/QrCode.svelte';
	import { buildJoinGameUrl } from '$lib/multiplayer/invite';
	import { Input } from '$lib/components/ui/input';
	import * as Collapsible from '$lib/components/ui/collapsible/index.js';
	import Toggle from '$lib/components/ui/toggle/toggle.svelte';
	import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
	import { buttonVariants } from '$lib/components/ui/button';
	import {
		multiplayerStore,
		quitCurrentGame,
		removeLobbyPlayer,
		updateLobbyPlayer
	} from '$lib/multiplayer/client';
	import { canRemovePlayer as canRemoveMultiplayerPlayer } from '$lib/multiplayer/playerPermissions';
	import { m } from '$lib/paraglide/messages';

	interface Props {
		players: Player[];
		onSubmit: (players: Player[]) => void;
		mode?: 'single' | 'multi';
		inviteCode?: string | null;
		disabled?: boolean;
		drinkMultiplier: number;
		onDrinkMultiplierChange: (value: number) => Promise<void>;
	}

	let {
		players,
		onSubmit,
		mode = 'single',
		inviteCode = null,
		disabled = false,
		drinkMultiplier,
		onDrinkMultiplierChange
	}: Props = $props();
	let open = $state(false);
	type PlayerImage = keyof typeof playerImages | 'default';
	let localName = $state('');
	let localImage = $state<PlayerImage>('default');
	// Stored as a message getter so the error re-translates if the language changes.
	let multiplayerError = $state<(() => string) | null>(null);

	const multiplayerPlayers = $derived.by(() => {
		if (mode !== 'multi') {
			return players;
		}

		const lobbyPlayers = $multiplayerStore.lobby?.players as Player[] | undefined;
		if (!lobbyPlayers) {
			return players;
		}

		// The lobby copy is only refreshed when someone joins, leaves or edits their player, so
		// its positions go stale as soon as anyone moves. Board positions come from the game state.
		const gamePositions = new Map(players.map((player) => [player.id, player.position]));
		return lobbyPlayers.map((player) => ({
			...player,
			position: gamePositions.get(player.id) ?? player.position
		}));
	});

	const localPlayer = $derived.by(() => {
		if (!$multiplayerStore.playerId) {
			return null;
		}

		return multiplayerPlayers.find((player) => player.id === $multiplayerStore.playerId) ?? null;
	});

	const usedImages = $derived.by(() => {
		const localPlayerId = $multiplayerStore.playerId;
		return new Set(
			multiplayerPlayers
				.filter((player) => player.id !== localPlayerId && player.image !== 'default')
				.map((player) => player.image as PlayerImage)
		);
	});

	const inviteUrl = $derived.by(() => {
		if (typeof window === 'undefined' || !inviteCode) {
			return null;
		}

		return buildJoinGameUrl(inviteCode, window.location.origin);
	});

	$effect(() => {
		if (disabled && open) {
			open = false;
		}
	});

	// Last name/image received from the server. The inputs are only overwritten when these
	// change, so updates caused by other players (moves, joins) do not wipe a name the local
	// player is in the middle of typing.
	let syncedName: string | null = null;
	let syncedImage: string | null = null;

	$effect(() => {
		if (!localPlayer) {
			return;
		}

		if (localPlayer.name !== syncedName) {
			syncedName = localPlayer.name;
			localName = localPlayer.name;
		}
		if (localPlayer.image !== syncedImage) {
			syncedImage = localPlayer.image;
			localImage = (
				localPlayer.image in playerImages ? localPlayer.image : 'default'
			) as PlayerImage;
		}
	});

	function canRemovePlayer(playerId?: string) {
		return canRemoveMultiplayerPlayer({
			isHost: $multiplayerStore.isHost,
			actorId: $multiplayerStore.playerId,
			targetPlayerId: playerId
		});
	}

	async function onSaveName() {
		if (!localName.trim()) {
			multiplayerError = m.common_name_required;
			return;
		}

		try {
			multiplayerError = null;
			await updateLobbyPlayer({ name: localName.trim() });
		} catch {
			multiplayerError = m.common_name_save_failed;
		}
	}

	async function onSaveImage(image: PlayerImage) {
		try {
			multiplayerError = null;
			await updateLobbyPlayer({ image });
		} catch {
			multiplayerError = m.common_image_save_failed;
			// Show the character the server still has instead of the one that failed to save.
			if (syncedImage !== null) {
				localImage = (syncedImage in playerImages ? syncedImage : 'default') as PlayerImage;
			}
		}
	}

	async function onRemovePlayer(playerId?: string) {
		if (!playerId || !canRemovePlayer(playerId)) {
			return;
		}

		try {
			multiplayerError = null;
			await removeLobbyPlayer(playerId);
			if (playerId === $multiplayerStore.playerId) {
				open = false;
			}
		} catch {
			multiplayerError = m.editor_remove_player_failed;
		}
	}

	async function onSaveDrinkMultiplier(value: number) {
		try {
			multiplayerError = null;
			await onDrinkMultiplierChange(value);
		} catch {
			multiplayerError = m.drink_multiplier_save_failed;
		}
	}

	async function onQuitGame() {
		await quitCurrentGame();
		open = false;
	}
</script>

<Dialog.Root bind:open>
	<Dialog.Trigger>
		<Button size="lg" class="m-auto grow-0" variant="outline" {disabled}
			>{m.editor_edit_players()}</Button
		>
	</Dialog.Trigger>
	<Dialog.Content class="max-h-[calc(100vh-24px)] overflow-y-auto sm:max-w-[425px]">
		{#if mode === 'multi'}
			<div class="space-y-4">
				{#if inviteCode && inviteUrl}
					<div class="rounded-xl border border-gray-500 bg-black/20 p-4 text-center">
						<p class="text-sm tracking-[0.2em] text-gray-300 uppercase">
							{m.editor_join_mid_game()}
						</p>
						<p class="mt-2 text-3xl font-semibold tracking-[0.3em] text-white">{inviteCode}</p>
						<p class="mt-3 text-sm text-gray-300">
							{m.common_scan_qr()}
						</p>
						<div class="mt-4 flex justify-center">
							<QrCode alt={m.common_join_with_code_alt({ code: inviteCode })} value={inviteUrl} />
						</div>
					</div>
				{/if}

				{#if localPlayer}
					<div class="rounded border border-gray-500 p-3">
						<label for="in-game-multi-name" class="text-sm">{m.common_name()}</label>
						<Input
							id="in-game-multi-name"
							class="mt-2"
							bind:value={localName}
							onblur={onSaveName}
						/>

						<Collapsible.Root class="mt-4">
							<Collapsible.Trigger
								class={buttonVariants({
									variant: 'ghost',
									size: 'sm',
									class: 'w-full justify-start p-2'
								})}
							>
								<div class="flex w-full items-center space-x-2">
									<h4 class="text-sm font-semibold">{m.common_choose_character()}</h4>
									<ChevronsUpDownIcon class="ml-auto" />
									<span class="sr-only">{m.common_toggle()}</span>
								</div>
							</Collapsible.Trigger>
							<Collapsible.Content>
								<div class="mt-2 grid w-full grid-cols-3 gap-2">
									<Toggle
										class="flex h-[unset] w-full flex-col items-center justify-center p-3"
										pressed={localImage === 'default'}
										onclick={(e) => {
											localImage = 'default';
											onSaveImage('default');
											e.preventDefault();
										}}
									>
										<p class="text-center text-xs">{m.common_no_character()}</p>
									</Toggle>
									{#each Object.entries(playerImages) as [name, image] (name)}
										<Toggle
											class="flex h-[unset] w-full flex-col items-center justify-center p-3"
											disabled={usedImages.has(name as PlayerImage)}
											pressed={localImage === name}
											onclick={(e) => {
												localImage = name as PlayerImage;
												onSaveImage(name as PlayerImage);
												e.preventDefault();
											}}
										>
											<img src={image} alt={name} class="h-16 w-16 object-contain" />
											<p class="mt-1 text-center text-xs break-words">{name}</p>
										</Toggle>
									{/each}
								</div>
							</Collapsible.Content>
						</Collapsible.Root>
					</div>
				{/if}

				<div>
					<h3 class="text-lg font-semibold">{m.common_players()}</h3>
					<ul class="mt-3 space-y-2">
						{#each multiplayerPlayers as player (player.id)}
							<li class="flex items-center gap-3 rounded-lg border border-gray-500 p-3">
								{#if player.image !== 'default' && player.image in playerImages}
									<img
										src={playerImages[player.image as keyof typeof playerImages]}
										alt={m.common_player_character_alt({ name: player.name })}
										class="h-10 w-10 object-contain"
									/>
								{:else}
									<div class="h-10 w-10 rounded-full bg-gray-700"></div>
								{/if}
								<div>
									<p class="font-medium">{player.name}</p>
									<p class="text-sm text-gray-400">
										{m.editor_tile({ position: player.position })}
									</p>
								</div>
								<Button
									type="button"
									class="ml-auto"
									variant="outline"
									disabled={!canRemovePlayer(player.id)}
									onclick={() => onRemovePlayer(player.id)}
								>
									{m.common_remove()}
								</Button>
							</li>
						{/each}
					</ul>
				</div>

				<DrinkMultiplierSlider
					value={drinkMultiplier}
					disabled={!$multiplayerStore.isHost}
					onChange={onSaveDrinkMultiplier}
				/>

				{#if multiplayerError}
					<p class="text-red-500">{multiplayerError()}</p>
				{/if}

				<Button type="button" class="w-full" variant="destructive" onclick={onQuitGame}
					>{m.common_leave_game()}</Button
				>
			</div>
		{:else}
			<div class="space-y-4">
				<DrinkMultiplierSlider value={drinkMultiplier} onChange={onSaveDrinkMultiplier} />

				<PlayerSelector
					submitText={m.editor_save()}
					compact={true}
					onSubmit={(players) => {
						onSubmit(players);
						open = false;
					}}
					onPlayerAdd={(player) => {
						player.position = Math.min(
							Math.floor(
								players.map((p) => p.position).reduce((a, b) => a + b, 0) / players.length
							),
							lastTilePosition - 1
						);
						return player;
					}}
					{players}
				/>

				<Button type="button" class="w-full" variant="destructive" onclick={onQuitGame}
					>{m.common_leave_game()}</Button
				>
			</div>
		{/if}
	</Dialog.Content>
</Dialog.Root>
