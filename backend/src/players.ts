export const finishPosition = 55;

export type PlayerLike = { id: string; name: string; image: string; position: number };

export type TurnState<P extends PlayerLike = PlayerLike> = {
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
 * Applies a new player list to a game state and keeps the turn fields consistent with it:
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

/**
 * Merges a game state sent by the acting client with the server's player list.
 *
 * Joining, leaving, renaming and changing characters go through the REST endpoints, so the
 * server is the source of truth for who is in the game and what they are called. A client
 * that sent its update before it saw such a change would otherwise undo it (bringing a
 * removed player back, dropping a late joiner, reverting a name). Board positions are game
 * progress, so they come from the client.
 */
export function reconcileClientState<P extends PlayerLike, S extends TurnState<P>>(
	serverPlayers: readonly P[],
	incoming: S
): S {
	const incomingById = new Map(incoming.players.map((player) => [player.id, player]));
	const players = serverPlayers.map((serverPlayer) => {
		const incomingPlayer = incomingById.get(serverPlayer.id);
		return incomingPlayer
			? { ...serverPlayer, position: incomingPlayer.position }
			: { ...serverPlayer };
	});

	return withPlayers(incoming, players, incoming.players);
}
