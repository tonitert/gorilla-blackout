// Keep in sync with backend/src/players.ts: the frontend Docker build does not include the
// backend directory, so the two cannot share a module.

export const finishPosition = 55;

type PlayerLike = { id: string; position: number };

type TurnState<P extends PlayerLike> = {
	players: P[];
	currentTurnPlayerId: string | null;
	turnInProgress: boolean;
	turnOwnerId: string | null;
	phase: 'idle' | 'rolling' | 'tile';
	activeTilePosition: number | null;
	activeTileTrigger: 'landing' | 'moveStart' | null;
	diceValue: number | null;
	tileState: Record<string, unknown> | null;
};

/**
 * Picks who plays next when the player whose turn it was is no longer in the game.
 * Walks the previous turn order from the removed player onwards, so the player who would
 * have played after them gets the turn instead of whoever happens to be first in the list.
 * Players who already reached the finish are skipped, like in a normal turn change.
 */
export function nextTurnPlayerIdAfterRemoval(
	previousOrder: readonly PlayerLike[],
	remaining: readonly PlayerLike[],
	removedPlayerId: string
): string | null {
	if (remaining.length === 0) return null;

	const remainingById = new Map(remaining.map((player) => [player.id, player]));
	const removedIndex = previousOrder.findIndex((player) => player.id === removedPlayerId);
	if (removedIndex >= 0) {
		const candidates: PlayerLike[] = [];
		for (let offset = 1; offset < previousOrder.length; offset++) {
			const candidate = remainingById.get(
				previousOrder[(removedIndex + offset) % previousOrder.length].id
			);
			if (candidate) candidates.push(candidate);
		}
		const next =
			candidates.find((player) => player.position < finishPosition) ?? candidates[0] ?? null;
		if (next) return next.id;
	}

	return (remaining.find((player) => player.position < finishPosition) ?? remaining[0]).id;
}

/**
 * Applies an edited player list to a game state and keeps the turn fields consistent with it:
 * a removed turn owner cancels the turn in progress, and a removed current player passes
 * the turn to the player after them in the previous order.
 */
export function withPlayers<P extends PlayerLike, S extends TurnState<P>>(
	state: S,
	players: P[],
	previousOrder: readonly PlayerLike[] = state.players
): S {
	const ids = new Set(players.map((player) => player.id));
	let next: S = { ...state, players };

	if (next.turnOwnerId !== null && !ids.has(next.turnOwnerId)) {
		next = {
			...next,
			turnInProgress: false,
			turnOwnerId: null,
			phase: 'idle',
			activeTilePosition: null,
			activeTileTrigger: null,
			diceValue: null,
			tileState: null
		};
	}

	if (next.currentTurnPlayerId !== null && !ids.has(next.currentTurnPlayerId)) {
		next = {
			...next,
			currentTurnPlayerId: nextTurnPlayerIdAfterRemoval(
				previousOrder,
				players,
				next.currentTurnPlayerId
			)
		};
	}

	return next;
}
