import { writable, type Writable, get } from 'svelte/store';
import { type PlayerList } from './components/game/PlayerSelector.svelte';
import { stateVersion } from './gameStateVersion';
import { defaultDrinkMultiplier } from './drinkMultiplier';
import { setItem, getItem } from './helpers/indexedDB';

export interface GameState {
	players: PlayerList;
	turn: number;
	currentTurnPlayerId: string | null;
	turnInProgress: boolean;
	turnOwnerId: string | null;
	phase: 'idle' | 'rolling' | 'tile';
	activeTilePosition: number | null;
	activeTileTrigger: 'landing' | 'moveStart' | null;
	activeTileSessionId: number;
	diceValue: number | null;
	tileState: Record<string, unknown> | null;
	inGame: boolean;
	drinkMultiplier: number;
	spacebarTooltipShown: boolean;
	version: number;
	versionAvailable: string | null;
}

const constantAttributes = {
	version: stateVersion,
	versionAvailable: null
};

const initialGameState: GameState = {
	players: [],
	turn: 0,
	currentTurnPlayerId: null,
	turnInProgress: false,
	turnOwnerId: null,
	phase: 'idle',
	activeTilePosition: null,
	activeTileTrigger: null,
	activeTileSessionId: 0,
	diceValue: null,
	tileState: null,
	inGame: false,
	drinkMultiplier: defaultDrinkMultiplier,
	spacebarTooltipShown: false,
	...constantAttributes
};

export const gameStateStore: Writable<GameState> = writable(initialGameState);
let firstLoad = true;
if (typeof window !== 'undefined') {
	gameStateStore.subscribe((gameState) => {
		if (firstLoad) {
			firstLoad = false;
			return;
		}
		setItem('gameState', {
			...$state.snapshot(gameState),
			...constantAttributes
		}).catch((error) => {
			console.error('Failed to save game state to IndexedDB:', error);
		});
	});
}

export function clearGameState() {
	gameStateStore.set({
		...get(gameStateStore),
		...constantAttributes,
		players: [],
		turn: 0,
		currentTurnPlayerId: null,
		turnInProgress: false,
		turnOwnerId: null,
		phase: 'idle',
		activeTilePosition: null,
		activeTileTrigger: null,
		activeTileSessionId: 0,
		diceValue: null,
		tileState: null,
		inGame: false,
		drinkMultiplier: defaultDrinkMultiplier
	});
}

export async function tryLoadData(): Promise<GameState | undefined> {
	if (typeof window === 'undefined') {
		return undefined;
	}
	try {
		const data = await getItem<GameState>('gameState');
		if (!data) return undefined;

		const mergedData: GameState = {
			...initialGameState,
			...data,
			...constantAttributes
		};

		return mergedData;
	} catch (error) {
		console.error('Failed to load game state from IndexedDB:', error);
		return undefined;
	}
}
