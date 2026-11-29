import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { reconcileClientState, withPlayers } from '../../../../backend/src/players';

const player = (id: string, position = 0, name = id) => ({ id, name, image: 'default', position });

const baseState = {
	currentTurnPlayerId: 'b' as string | null,
	turnInProgress: false,
	turnOwnerId: null as string | null,
	phase: 'idle' as 'idle' | 'rolling' | 'tile',
	activeTilePosition: null as number | null,
	activeTileTrigger: null as 'landing' | 'moveStart' | null,
	diceValue: null as number | null,
	tileState: null as Record<string, unknown> | null
};

describe('server player list reconciliation', () => {
	it('does not bring back a player removed while the update was in flight', () => {
		const server = [player('a', 6), player('b', 6)];
		const incoming = {
			...baseState,
			players: [player('a', 6), player('b', 12), player('c', 0)],
			currentTurnPlayerId: 'c'
		};
		const next = reconcileClientState(server, incoming);
		assert.deepEqual(
			next.players.map((p) => `${p.id}@${p.position}`),
			['a@6', 'b@12']
		);
		// c's turn passes to the player after c in the client's order.
		assert.equal(next.currentTurnPlayerId, 'a');
	});

	it('keeps a late joiner the client did not know about yet', () => {
		const server = [player('a', 6), player('b', 6), player('late', 6)];
		const incoming = { ...baseState, players: [player('a', 12), player('b', 6)] };
		const next = reconcileClientState(server, incoming);
		assert.deepEqual(
			next.players.map((p) => `${p.id}@${p.position}`),
			['a@12', 'b@6', 'late@6']
		);
	});

	it('keeps server-side names and characters but client positions', () => {
		const server = [{ ...player('a', 0, 'Renamed'), image: 'Kalja' }, player('b')];
		const incoming = { ...baseState, players: [player('a', 6, 'Old'), player('b', 0)] };
		const next = reconcileClientState(server, incoming);
		assert.deepEqual(next.players[0], { id: 'a', name: 'Renamed', image: 'Kalja', position: 6 });
	});

	it('cancels a turn owned by a removed player', () => {
		const server = [player('a'), player('c')];
		const incoming = {
			...baseState,
			players: [player('a'), player('b', 5), player('c')],
			currentTurnPlayerId: 'b',
			turnInProgress: true,
			turnOwnerId: 'b',
			phase: 'rolling' as const
		};
		const next = reconcileClientState(server, incoming);
		assert.equal(next.turnOwnerId, null);
		assert.equal(next.turnInProgress, false);
		assert.equal(next.phase, 'idle');
		assert.equal(next.currentTurnPlayerId, 'c');
	});

	it('withPlayers passes the turn to the next player on removal', () => {
		const state = { ...baseState, players: [player('a'), player('b'), player('c'), player('d')] };
		const next = withPlayers(
			state,
			state.players.filter((p) => p.id !== 'b')
		);
		assert.equal(next.currentTurnPlayerId, 'c');
	});
});
