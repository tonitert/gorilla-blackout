<script lang="ts" module>
	export const lastTilePosition = 55;
</script>

<script lang="ts">
	import Button from '$lib/components/ui/button/button.svelte';
	import Dice from '$lib/components/ui/dice/Dice.svelte';
	import { tiles } from './tiles/tiles';
	import type { ElementProps } from './tiles/elements/elementProps';
	import { fade } from 'svelte/transition';
	import { prefersReducedMotion } from 'svelte/motion';
	import {
		gameStateStore as gameState,
		clearGameState,
		type GameState
	} from '$lib/gameState.svelte';
	import { derived } from 'svelte/store';
	import board from '$lib/assets/gorilla.png';
	import { playerImages } from './playerImages';
	import * as Tooltip from '$lib/components/ui/tooltip/index.js';
	import X from '@lucide/svelte/icons/x';
	import PlayerEditor from './PlayerEditor.svelte';
	import { Player } from '$lib/player';
	import { IsUsingKeyboard } from 'bits-ui';
	import { isE2EMode } from '$lib/testing/e2eMode';
	import {
		multiplayerStore,
		requestServerDiceRoll,
		serverDiceRollStore,
		updateLobbySettings
	} from '$lib/multiplayer/client';
	import { canLocalMultiplayerPlayerAct } from '$lib/multiplayer/connection';
	import { getActiveTileView } from './tiles/activeTile';
	import type { ActiveTileTrigger } from './tiles/tileVariant';
	import { m } from '$lib/paraglide/messages';
	import { defaultDrinkMultiplier } from '$lib/drinkMultiplier';
	import MultipliedTileImage from './drinkNumbers/MultipliedTileImage.svelte';
	import DrinkNumbers from './drinkNumbers/DrinkNumbers.svelte';
	import { boardImageSize, boardNumbers } from './drinkNumbers/slots';
	import { withPlayers } from '$lib/playerList';
	import { onDestroy, untrack } from 'svelte';
	import { getSettings } from '$lib/settings/settings.svelte';
	import {
		boardBorder,
		buildSlide,
		buildZoomedMove,
		getTileOrigin,
		slideMs,
		type Point,
		type TokenMove
	} from './boardMovement';

	const colors = ['#3559e8', '#d8de23', '#12e627', '#db1229'];
	const urlSearchParams =
		typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
	const e2eMode = typeof window !== 'undefined' && isE2EMode(window.location.search);
	const useDeterministicE2EDice =
		typeof window !== 'undefined' && e2eMode && urlSearchParams?.get('randomDice') !== '1';
	const autoResolveTilesInE2EMode = e2eMode && urlSearchParams?.get('playTiles') !== '1';
	// The zoom delays tiles, so e2e tests only use it when they ask for it.
	const allowBoardZoom = !e2eMode || urlSearchParams?.get('boardZoom') === '1';
	const isUsingKeyboard = new IsUsingKeyboard();
	const shouldShowTooltip = $derived(isUsingKeyboard.current);

	const imagePlayerSize = 9;
	const playerSize = 4;
	const minDistance = 2;

	const xRandomPlacement = 6;
	const yRandomPlacement = 6;

	type Token = { position: number; coordinates: Point; colorIndex: number };
	// Tokens are tracked by player id, not list index, so editing the player list (removing,
	// adding or reordering players) does not move or recolor the remaining players' tokens.
	const tokenCache = new Map<string, Token>();
	let tokens = derived(gameState, ($gameState) => {
		const ids = new Set($gameState.players.map((player) => player.id));
		for (const id of tokenCache.keys()) {
			if (!ids.has(id)) tokenCache.delete(id);
		}
		for (const player of $gameState.players) {
			const cached = tokenCache.get(player.id);
			if (cached && cached.position === player.position) continue;
			tokenCache.set(player.id, {
				position: player.position,
				coordinates: placeInTile(player.position, player.id),
				colorIndex: cached?.colorIndex ?? nextFreeColorIndex()
			});
		}
		return new Map(tokenCache);
	});
	let overlayButtonText: string | null = $state(null);
	let overlayButtonSessionId: number | null = $state(null);
	// A backend that predates the multiplier sends game states without it.
	const drinkMultiplier = $derived($gameState.drinkMultiplier ?? defaultDrinkMultiplier);
	// Tiles with a number in the image open with the original amount. The multiplier then flies into
	// the number, and from that moment the image and the text show the multiplied amount.
	let mergedTileSessionId: number | null = $state(null);
	const animatesMultiplier = $derived(
		drinkMultiplier !== 1 &&
			!prefersReducedMotion.current &&
			$gameState.activeTilePosition !== null &&
			!!tiles[$gameState.activeTilePosition]?.numbers
	);
	const waitsForMerge = $derived(
		animatesMultiplier && mergedTileSessionId !== $gameState.activeTileSessionId
	);
	const shownMultiplier = $derived(waitsForMerge ? 1 : drinkMultiplier);
	let currentTile = $derived(
		getActiveTileView($gameState.activeTilePosition, $gameState.activeTileTrigger, shownMultiplier)
	);
	const activeOverlayButtonText = $derived(
		overlayButtonSessionId === $gameState.activeTileSessionId ? overlayButtonText : null
	);

	let cameraElement: HTMLElement;
	const tokenElements: Record<string, HTMLElement | null> = {};
	let shownTokens = new Map<string, Token>();
	let moveAnimations: Animation[] = [];
	let moveTimers: ReturnType<typeof setTimeout>[] = [];
	let zoomedPlayerId: string | null = $state(null);
	// While the camera follows a player, the tile they landed on waits and the game takes no input.
	let isFollowingMove = $state(false);
	// A tile is only shown once its session is revealed, so that it never flashes before a zoom.
	let revealedTileSessionId: number | null = $state(null);
	const isTileRevealed = $derived(revealedTileSessionId === $gameState.activeTileSessionId);

	// Moves are detected from the game state instead of being started by the code that changes it,
	// so they look the same whether the move was made here or on another player's device.
	$effect(() => {
		const { players, activeTilePosition, activeTileSessionId } = $gameState;
		const currentTokens = $tokens;
		untrack(() => {
			const moves = players.flatMap((player) => {
				const from = shownTokens.get(player.id);
				const to = currentTokens.get(player.id);
				if (!from || !to || from.position === to.position) return [];
				const move: TokenMove = {
					fromPosition: from.position,
					toPosition: to.position,
					from: from.coordinates,
					to: to.coordinates,
					size: getTokenSize(player)
				};
				return [{ playerId: player.id, move }];
			});
			shownTokens = currentTokens;

			if (moves.length > 0) {
				stopMoveAnimations();
				// A tile that stays open during the move covers the board, so there is nothing to follow.
				const isTileOpen = activeTilePosition !== null && isTileRevealed;
				// Several players only move at once when catching up after a reconnect.
				if (moves.length === 1 && allowBoardZoom && getSettings().boardZoom && !isTileOpen) {
					followMove(moves[0].playerId, moves[0].move);
				} else {
					for (const { playerId, move } of moves) {
						animate(tokenElements[playerId], buildSlide(move), slideMs, 'ease-in-out');
					}
				}
			}

			if (!isFollowingMove) revealedTileSessionId = activeTileSessionId;
		});
	});

	function animate(
		element: HTMLElement | null | undefined,
		keyframes: Keyframe[],
		duration: number,
		easing = 'linear'
	) {
		if (element) moveAnimations.push(element.animate(keyframes, { duration, easing }));
	}

	function followMove(playerId: string, move: TokenMove) {
		const { camera, token, totalMs, zoomOutAt } = buildZoomedMove(move);
		animate(cameraElement, camera, totalMs);
		animate(tokenElements[playerId], token, totalMs);
		zoomedPlayerId = playerId;
		isFollowingMove = true;
		// Timers rather than animation events: those are paused while the tab is in the background.
		moveTimers = [
			setTimeout(() => {
				isFollowingMove = false;
				revealedTileSessionId = $gameState.activeTileSessionId;
			}, zoomOutAt),
			setTimeout(() => (zoomedPlayerId = null), totalMs)
		];
	}

	function stopMoveAnimations() {
		moveAnimations.forEach((animation) => animation.cancel());
		moveAnimations = [];
		moveTimers.forEach(clearTimeout);
		moveTimers = [];
		zoomedPlayerId = null;
		isFollowingMove = false;
	}

	onDestroy(stopMoveAnimations);

	function getTokenSize(player: Player): number {
		return player.image === 'default' ? playerSize : imagePlayerSize;
	}

	let initializedTurnPlayer = $state(false);

	$effect(() => {
		if (initializedTurnPlayer || $gameState.players.length === 0 || $gameState.currentTurnPlayerId)
			return;
		initializedTurnPlayer = true;
		gameState.update((state) => ({ ...state, currentTurnPlayerId: state.players[0].id }));
	});

	let currentPlayer = derived(
		gameState,
		($gameState) =>
			$gameState.players.find((p) => p.id === $gameState.currentTurnPlayerId) ??
			new Player(m.game_unknown_player(), 'default')
	);
	let currentPlayerIndex = derived(gameState, ($gameState) =>
		$gameState.players.findIndex((p) => p.id === $gameState.currentTurnPlayerId)
	);

	function nextFreeColorIndex(): number {
		const used = new Set([...tokenCache.values()].map((token) => token.colorIndex));
		let index = 0;
		while (used.has(index)) index++;
		return index;
	}

	/** Picks a random spot within the tile that does not cover another player's token. */
	function placeInTile(position: number, playerId: string): Point {
		const [boardX, boardY] = getTileOrigin(position);
		const maxAttempts = 25;
		for (let attempt = 0; attempt < maxAttempts; attempt++) {
			let candidateX = boardX + xRandomPlacement * Math.random();
			let candidateY = boardY + yRandomPlacement * Math.random();
			const tooClose = [...tokenCache].some(
				([id, token]) =>
					id !== playerId &&
					Math.hypot(token.coordinates[0] - candidateX, token.coordinates[1] - candidateY) <
						minDistance
			);
			if (!tooClose) {
				return [candidateX, candidateY];
			}
		}
		return [boardX + xRandomPlacement * Math.random(), boardY + yRandomPlacement * Math.random()];
	}

	function hasPlayerWon(index: number): boolean {
		return $gameState.players[index].position >= lastTilePosition;
	}

	function allPlayersWon(): boolean {
		return $gameState.players.length > 0 && $gameState.players.every((_, i) => hasPlayerWon(i));
	}

	function hasPlayerWonInState(state: GameState, index: number): boolean {
		return state.players[index]?.position >= lastTilePosition;
	}

	function allPlayersWonInState(state: GameState): boolean {
		return (
			state.players.length > 0 &&
			state.players.every((_, index) => hasPlayerWonInState(state, index))
		);
	}

	function getNextTurnPlayerId(state: GameState): string | null {
		if (state.players.length === 0) {
			return null;
		}

		const currentIndex = state.players.findIndex(
			(player) => player.id === state.currentTurnPlayerId
		);
		const startIndex = currentIndex >= 0 ? currentIndex + 1 : 0;
		let nextIndex = startIndex;

		while (
			hasPlayerWonInState(state, nextIndex % state.players.length) &&
			nextIndex - startIndex <= state.players.length
		) {
			nextIndex++;
		}

		return state.players[nextIndex % state.players.length]?.id ?? null;
	}

	function buildEndTurnState(state: GameState): GameState {
		return {
			...state,
			turn: state.turn + 1,
			currentTurnPlayerId: getNextTurnPlayerId(state),
			turnInProgress: false,
			turnOwnerId: null,
			phase: 'idle',
			activeTilePosition: null,
			activeTileTrigger: null,
			diceValue: null,
			tileState: null
		};
	}

	function buildTileTransitionState(
		state: GameState,
		position: number,
		trigger: ActiveTileTrigger
	): GameState {
		if (tiles.hasOwnProperty(position)) {
			return {
				...state,
				activeTilePosition: position,
				activeTileTrigger: trigger,
				activeTileSessionId: state.activeTileSessionId + 1,
				phase: 'tile',
				tileState: null
			};
		}

		return buildEndTurnState({
			...state,
			activeTilePosition: null,
			activeTileTrigger: null,
			phase: 'idle',
			tileState: null
		});
	}

	function nextTurn() {
		if (allPlayersWon()) {
			gameState.update((state) => ({
				...state,
				turnInProgress: false,
				turnOwnerId: null,
				phase: 'idle',
				activeTilePosition: null,
				activeTileTrigger: null,
				diceValue: null
			}));
			return;
		}

		serverDiceRollStore.set(null);

		gameState.update((state) => ({
			...state,
			turnInProgress: true,
			turnOwnerId: state.currentTurnPlayerId,
			phase: 'rolling',
			activeTilePosition: null,
			activeTileTrigger: null,
			diceValue: null
		}));

		if (
			tiles.hasOwnProperty($currentPlayer.position) &&
			tiles[$currentPlayer.position].moveStartElement
		) {
			showTileForPlayer($currentPlayer, 'moveStart');
		}
	}

	async function onDiceRolled(results: number[]) {
		if (!canLocalPlayerAct) {
			return;
		}
		if ($gameState.phase !== 'rolling' || !$gameState.turnInProgress) {
			return;
		}
		if (
			$multiplayerStore.mode === 'multi' &&
			$gameState.turnOwnerId !== $multiplayerStore.playerId
		) {
			return;
		}
		if ($gameState.diceValue !== null) {
			return;
		}

		const startPos = $currentPlayer.position;
		const steps = useDeterministicE2EDice ? 6 : results[0];
		let endPos = Math.min(startPos + steps, lastTilePosition);

		for (let i = 1; i <= steps; i++) {
			const checkPos = startPos + i;
			if (tiles.hasOwnProperty(checkPos) && tiles[checkPos]?.unskippable) {
				endPos = checkPos;
				break;
			}
		}

		gameState.update((state) => ({
			...state,
			diceValue: steps,
			players: state.players.map((p) =>
				p.id === $currentPlayer.id ? { ...p, position: endPos } : p
			),
			phase: 'tile'
		}));
		showTileForPlayer($currentPlayer, 'landing');
	}

	function showTileForPlayer(player: Player, trigger: ActiveTileTrigger) {
		overlayButtonText = null;
		overlayButtonSessionId = null;
		customTileElement = {};
		if (autoResolveTilesInE2EMode) {
			gameState.update((state) => buildEndTurnState(state));
			return;
		}

		gameState.update((state) => buildTileTransitionState(state, player.position, trigger));
	}

	let customTileElement: { onActionButtonClick?: () => void } = $state({});

	function buildDefaultOverlayProps(): ElementProps {
		const tileSessionId = $gameState.activeTileSessionId;
		const isActiveTileSession = () =>
			$gameState.activeTilePosition !== null && $gameState.activeTileSessionId === tileSessionId;

		return {
			players: $gameState.players,
			setActionButtonText: (text: string | null) => {
				if (!isActiveTileSession()) {
					return;
				}
				overlayButtonText = text;
				overlayButtonSessionId = tileSessionId;
			},
			tileState: $gameState.tileState,
			setTileState: (updater: (prev: Record<string, unknown>) => Record<string, unknown>) => {
				gameState.update((state) => {
					if (state.activeTilePosition === null || state.activeTileSessionId !== tileSessionId) {
						return state;
					}

					const previousTileState = state.tileState ?? {};
					const nextTileState = updater(previousTileState);

					if (nextTileState === previousTileState) {
						return state;
					}

					return {
						...state,
						tileState: nextTileState
					};
				});
			},
			canAct: canLocalPlayerAct,
			drinkMultiplier: shownMultiplier,
			movePlayer: (offset: number, index: number, triggerTile?: boolean) => {
				gameState.update((state) => {
					if (state.activeTilePosition === null || state.activeTileSessionId !== tileSessionId) {
						return state;
					}

					const players = state.players.map((player, playerIndex) => {
						if (playerIndex !== index) return player;
						return { ...player, position: player.position + offset };
					});
					const movedPlayer = players[index];
					const movedState = { ...state, players };

					if (!movedPlayer || triggerTile === false) {
						return movedState;
					}

					return buildTileTransitionState(movedState, movedPlayer.position, 'landing');
				});
			},
			positions: $gameState.players.map((player) => player.position),
			currentPlayerIndex: $currentPlayerIndex
		};
	}

	/** Whether a key was pressed in a dialog or on the settings button, where space has its own use. */
	function isMenuKeyEvent(event: KeyboardEvent): boolean {
		return (
			event.target instanceof Element &&
			event.target.closest('[role="dialog"], [data-testid="settings-button"]') !== null
		);
	}

	function endTurn() {
		overlayButtonText = null;
		overlayButtonSessionId = null;
		customTileElement = {};
		gameState.update((state) => buildEndTurnState(state));
	}

	const canLocalPlayerAct = $derived.by(() => {
		return canLocalMultiplayerPlayerAct({
			mode: $multiplayerStore.mode,
			connectionState: $multiplayerStore.connectionState,
			localPlayerId: $multiplayerStore.playerId,
			currentTurnPlayerId: $gameState.currentTurnPlayerId
		});
	});

	const shouldShowReconnectOverlay = $derived(
		$multiplayerStore.mode === 'multi' && $multiplayerStore.connectionState !== 'connected'
	);

	$effect(() => {
		if ($multiplayerStore.mode !== 'multi') return;
		if (!canLocalPlayerAct) return;
		if ($gameState.phase !== 'rolling' || $gameState.diceValue !== null) return;
		if ($serverDiceRollStore !== null) return;
		requestServerDiceRoll();
	});

	function handleNextTurnButtonClick() {
		if (!canLocalPlayerAct || isFollowingMove) return;
		if (allPlayersWon()) {
			clearGameState();
		} else if (currentTile !== null) {
			if (activeOverlayButtonText) {
				customTileElement.onActionButtonClick?.();
			} else endTurn();
		} else {
			nextTurn();
		}
	}

	$effect(() => {
		if (!e2eMode || typeof window === 'undefined') return;
		const target = window as Window & {
			__GB_NEXT__?: () => void;
			__GB_TILE_ACTION__?: () => void;
		};
		target.__GB_NEXT__ = () => {
			handleNextTurnButtonClick();
		};
		target.__GB_TILE_ACTION__ = () => {
			customTileElement.onActionButtonClick?.();
		};
		return () => {
			delete target.__GB_NEXT__;
			delete target.__GB_TILE_ACTION__;
		};
	});
</script>

<section
	style="height: 100vh; height: 100svh;"
	class="game-screen flex w-full flex-col items-start pb-2"
>
	<!-- svelte-ignore a11y_click_events_have_key_events -->
	<div
		class="game relative m-auto aspect-square max-h-[100vw] max-w-[100vw] grow-1 cursor-pointer"
		class:overflow-hidden={zoomedPlayerId !== null}
		onclick={handleNextTurnButtonClick}
		role="button"
		tabindex="-1"
	>
		<div
			bind:this={cameraElement}
			data-testid="board-camera"
			class="absolute inset-0 isolate origin-top-left bg-contain bg-no-repeat"
			style="background-image: url({board});"
		>
			<DrinkNumbers slots={boardNumbers} size={boardImageSize} multiplier={drinkMultiplier} />
			{#each $gameState.players as player, i (player.id)}
				{@const token = $tokens.get(player.id)}
				<div
					bind:this={tokenElements[player.id]}
					data-testid="player-token"
					data-player-id={player.id}
					style="
				left: {boardBorder + (token?.coordinates[0] ?? 0)}%;
				bottom: {boardBorder + (token?.coordinates[1] ?? 0)}%;
				height: {getTokenSize(player)}%;
				aspect-ratio: 1/1;
				"
					class="absolute flex aspect-square items-center justify-center"
					class:z-10={zoomedPlayerId === player.id}
				>
					{#if player.image === 'default'}
						<div
							class="aspect-square h-full w-full rounded-xl border-2 border-solid border-black"
							style="background-color: {colors[(token?.colorIndex ?? i) % colors.length]}"
						></div>
					{:else}
						<img
							src={playerImages[player.image]}
							alt={m.game_player_alt({ number: i + 1 })}
							class="absolute aspect-square drop-shadow-2xl"
						/>
					{/if}
				</div>
			{/each}
		</div>
		<div class="absolute flex h-full w-full flex-col items-center justify-center">
			{#if $gameState.phase === 'rolling'}
				{#if $multiplayerStore.mode === 'multi' && !useDeterministicE2EDice && $serverDiceRollStore === null}
					<p class="rounded bg-black/60 px-4 py-2 text-white">{m.game_rolling_dice()}</p>
				{:else}
					<Dice
						result={onDiceRolled}
						riggedResult={useDeterministicE2EDice
							? [6]
							: $multiplayerStore.mode === 'multi' && $serverDiceRollStore !== null
								? [$serverDiceRollStore]
								: undefined}
						timeBetweenChanges={useDeterministicE2EDice ? 30 : 70}
						changesBeforeSettle={useDeterministicE2EDice ? 3 : 9}
						finalWaitTime={useDeterministicE2EDice ? 250 : 2000}
					/>
				{/if}
			{/if}
			{#if currentTile !== null && isTileRevealed}
				{#key $gameState.activeTileSessionId}
					<div
						in:fade={{ duration: 1200 }}
						class="backdrop relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-black/60"
					>
						<p class="p-5 text-center text-2xl text-white">{currentTile.message}</p>
						{#if currentTile.image}
							<MultipliedTileImage
								image={currentTile.image}
								alt={currentTile.message}
								numbers={currentTile.numbers}
								multiplier={drinkMultiplier}
								merged={!waitsForMerge}
								animated={animatesMultiplier}
								onMerged={() => (mergedTileSessionId = $gameState.activeTileSessionId)}
							/>
						{/if}
						{#if currentTile.element}
							<currentTile.element
								bind:this={customTileElement}
								{...{ ...currentTile.props, ...buildDefaultOverlayProps() }}
							/>
						{/if}
					</div>
				{/key}
			{/if}
		</div>
	</div>
	<style>
		.game {
			color: white;
		}
	</style>
	{#if $gameState.players.length > 0}
		<p class="my-4 w-full grow-0 text-center text-2xl text-white">
			{m.game_turn({ name: $currentPlayer.name })}
		</p>
	{/if}

	<div class="relative m-auto flex grow-0 flex-wrap items-center justify-center gap-x-12 gap-y-2">
		{#if shouldShowReconnectOverlay}
			<div
				class="absolute inset-0 z-10 flex items-center justify-center rounded-lg bg-black/75 px-4 text-center text-sm font-semibold text-white"
				data-testid="multiplayer-reconnect-overlay"
			>
				{m.game_reconnecting()}
			</div>
		{/if}
		{#snippet nextTurnButton()}
			<Button
				size="lg"
				class="m-auto grow-0"
				variant="outline"
				disabled={$gameState.phase === 'rolling' || isFollowingMove || !canLocalPlayerAct}
				onclick={handleNextTurnButtonClick}
			>
				{currentTile !== null
					? activeOverlayButtonText
						? activeOverlayButtonText
						: m.game_close()
					: allPlayersWon()
						? m.game_back_to_start()
						: m.game_next_turn()}
			</Button>
		{/snippet}
		{#if $gameState.spacebarTooltipShown || !shouldShowTooltip}
			{@render nextTurnButton()}
		{:else}
			<Tooltip.Provider>
				<Tooltip.Root>
					<Tooltip.Trigger>
						{@render nextTurnButton()}
					</Tooltip.Trigger>
					<Tooltip.Content class="align-center flex gap-2 text-center">
						<p class="text-lg">
							{m.game_spacebar_tip()}
						</p>
						<button
							onclick={() => {
								gameState.update((state) => {
									state.spacebarTooltipShown = true;
									return state;
								});
							}}
							disabled={$gameState.spacebarTooltipShown}
						>
							<X class="h-6 w-6 cursor-pointer" />
						</button>
					</Tooltip.Content>
				</Tooltip.Root>
			</Tooltip.Provider>
		{/if}
		<PlayerEditor
			players={$gameState.players}
			mode={$multiplayerStore.mode === 'multi' ? 'multi' : 'single'}
			inviteCode={$multiplayerStore.lobby?.code ?? null}
			disabled={shouldShowReconnectOverlay}
			{drinkMultiplier}
			onDrinkMultiplierChange={async (value) => {
				if ($multiplayerStore.mode === 'multi') {
					await updateLobbySettings({ drinkMultiplier: value });
				} else {
					gameState.update((state) => ({ ...state, drinkMultiplier: value }));
				}
			}}
			onSubmit={(players) => {
				gameState.update((state) => withPlayers(state, players));
			}}
		/>
	</div>
</section>

<svelte:window
	on:keydown={(e) => {
		if (isMenuKeyEvent(e)) return;
		if (e.key === ' ' && $gameState.phase !== 'rolling' && canLocalPlayerAct) {
			handleNextTurnButtonClick();
		}
	}}
/>

<style>
	/* Lock the page while in game. Otherwise a tap that moves slightly starts a scroll in mobile
	   Safari, which cancels the click. Dialogs render outside .game-screen, so they still scroll.
	   Pinch zoom stays available so nobody gets stuck zoomed in. */
	:global(html:has(.game-screen)),
	:global(html:has(.game-screen) body) {
		overflow: hidden;
		overscroll-behavior: none;
	}

	.game-screen,
	.game-screen :global(*) {
		touch-action: pinch-zoom;
	}
</style>
