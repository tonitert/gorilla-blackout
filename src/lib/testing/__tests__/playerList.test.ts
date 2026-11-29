import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { nextTurnPlayerIdAfterRemoval, withPlayers } from '$lib/playerList';

const player = (id: string, position = 0) => ({ id, name: id, image: 'default', position });

const baseState = {
	turn: 3,
	currentTurnPlayerId: 'b',
	turnInProgress: false,
	turnOwnerId: null as string | null,
	phase: 'idle' as 'idle' | 'rolling' | 'tile',
	activeTilePosition: null as number | null,
	activeTileTrigger: null as 'landing' | 'moveStart' | null,
	diceValue: null as number | null,
	tileState: null as Record<string, unknown> | null
};

describe('nextTurnPlayerIdAfterRemoval', () => {
	const order = [player('a'), player('b'), player('c'), player('d')];

	it('gives the turn to the player after the removed one', () => {
		const remaining = order.filter((p) => p.id !== 'b');
		assert.equal(nextTurnPlayerIdAfterRemoval(order, remaining, 'b'), 'c');
	});

	it('wraps around when the last player is removed', () => {
		const remaining = order.filter((p) => p.id !== 'd');
		assert.equal(nextTurnPlayerIdAfterRemoval(order, remaining, 'd'), 'a');
	});

	it('skips players removed in the same edit and players who finished', () => {
		const withWinner = [player('a'), player('b'), player('c', 55), player('d')];
		const remaining = [withWinner[0], withWinner[2], withWinner[3]];
		assert.equal(nextTurnPlayerIdAfterRemoval(withWinner, remaining, 'b'), 'd');
		assert.equal(
			nextTurnPlayerIdAfterRemoval(withWinner, [withWinner[0], withWinner[2]], 'b'),
			'a'
		);
	});

	it('falls back to the first remaining player when the removed id is unknown', () => {
		assert.equal(nextTurnPlayerIdAfterRemoval([], [player('x'), player('y')], 'zzz'), 'x');
		assert.equal(nextTurnPlayerIdAfterRemoval(order, [], 'b'), null);
	});
});

describe('withPlayers', () => {
	it('keeps the current turn when another player is removed', () => {
		const state = { ...baseState, players: [player('a', 12), player('b', 6), player('c', 6)] };
		const next = withPlayers(state, [state.players[1], state.players[2]]);
		assert.equal(next.currentTurnPlayerId, 'b');
		assert.deepEqual(
			next.players.map((p) => [p.id, p.position]),
			[
				['b', 6],
				['c', 6]
			]
		);
	});

	it('passes the turn on when the current player is removed', () => {
		const state = { ...baseState, players: [player('a'), player('b'), player('c')] };
		const next = withPlayers(state, [state.players[0], state.players[2]]);
		assert.equal(next.currentTurnPlayerId, 'c');
		assert.equal(next.turn, 3);
	});

	it('cancels the turn in progress when the turn owner is removed', () => {
		const state = {
			...baseState,
			players: [player('a'), player('b', 9), player('c')],
			turnInProgress: true,
			turnOwnerId: 'b',
			phase: 'tile' as const,
			activeTilePosition: 9,
			activeTileTrigger: 'landing' as const,
			diceValue: 3,
			tileState: { stage: 1 }
		};
		const next = withPlayers(state, [state.players[0], state.players[2]]);
		assert.deepEqual(
			{
				currentTurnPlayerId: next.currentTurnPlayerId,
				turnInProgress: next.turnInProgress,
				turnOwnerId: next.turnOwnerId,
				phase: next.phase,
				activeTilePosition: next.activeTilePosition,
				activeTileTrigger: next.activeTileTrigger,
				diceValue: next.diceValue,
				tileState: next.tileState
			},
			{
				currentTurnPlayerId: 'c',
				turnInProgress: false,
				turnOwnerId: null,
				phase: 'idle',
				activeTilePosition: null,
				activeTileTrigger: null,
				diceValue: null,
				tileState: null
			}
		);
	});

	it('leaves a turn in progress alone when only other players change', () => {
		const state = {
			...baseState,
			players: [player('a'), player('b', 9)],
			turnInProgress: true,
			turnOwnerId: 'b',
			phase: 'tile' as const,
			activeTilePosition: 9
		};
		const next = withPlayers(state, [state.players[1], player('new', 4)]);
		assert.equal(next.turnOwnerId, 'b');
		assert.equal(next.phase, 'tile');
		assert.equal(next.activeTilePosition, 9);
	});
});
