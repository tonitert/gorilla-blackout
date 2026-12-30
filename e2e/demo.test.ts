import { expect, test, type Page } from '@playwright/test';

type ExposedGameState = {
	players: { id?: string; name?: string; image?: string; position: number }[];
	turn: number;
	phase: 'idle' | 'rolling' | 'tile';
	activeTilePosition: number | null;
	activeTileTrigger?: 'landing' | 'moveStart' | null;
	activeTileSessionId?: number;
	currentTurnPlayerId?: string | null;
	turnOwnerId?: string | null;
	diceValue?: number | null;
	tileState?: Record<string, unknown> | null;
	drinkMultiplier?: number;
};

const unskippableTilePositions = new Set([32, 54, 55]);
const networkTimeoutMs = 45_000;
const syncTimeoutMs = 20_000;
const backendBaseUrl = 'http://localhost:3101';

test.describe.configure({ timeout: 120_000 });

async function getExposedState(page: Page): Promise<ExposedGameState> {
	return page.evaluate(() => {
		return (window as Window & { __GB_STATE__?: ExposedGameState }).__GB_STATE__!;
	});
}

async function getExposedRoll(page: Page): Promise<number | null | undefined> {
	return page.evaluate(() => {
		return (window as Window & { __GB_ROLL__?: number | null }).__GB_ROLL__;
	});
}

async function expectDiceToLandOn(page: Page, values: number[]) {
	const dice = page.locator('.dice[data-settled="true"]');
	await expect(dice).toHaveCount(values.length, { timeout: syncTimeoutMs });
	for (const [index, value] of values.entries()) {
		await expect(dice.nth(index)).toHaveAccessibleName(`Noppa, silmäluku ${value}`);
	}
}

function getExpectedLandingPosition(startPosition: number, roll: number): number {
	let endPosition = Math.min(startPosition + roll, 55);
	for (let step = 1; step <= roll; step++) {
		const tilePosition = startPosition + step;
		if (unskippableTilePositions.has(tilePosition)) {
			endPosition = tilePosition;
			break;
		}
	}
	return endPosition;
}

function getPossibleLandingPositions(startPosition: number): number[] {
	return Array.from(
		new Set(
			Array.from({ length: 6 }, (_, index) => getExpectedLandingPosition(startPosition, index + 1))
		)
	);
}

function getHostAndGuestPlayerIds(state: ExposedGameState): {
	hostPlayerId: string | null;
	guestPlayerId: string | null;
} {
	const hostPlayerId =
		state.players.find((player) => player.name === 'Host')?.id ?? state.players[0]?.id ?? null;
	const guestPlayerId =
		state.players.find((player) => player.name === 'Guest')?.id ??
		state.players.find((player) => player.id !== hostPlayerId)?.id ??
		state.players[1]?.id ??
		null;

	return { hostPlayerId, guestPlayerId };
}

async function savePlayerName(page: Page, name: string) {
	const playerNameInput = page.getByLabel('Nimi').first();
	await expect(playerNameInput).toBeVisible({ timeout: networkTimeoutMs });
	await playerNameInput.fill(name);
	await playerNameInput.blur();
}

async function startSingleDeviceGame(page: Page, url = '/?e2e=1') {
	await page.goto(url);
	await page.getByLabel('Nimi').nth(0).fill('Alpha');
	await page.getByLabel('Nimi').nth(1).fill('Beta');
	await page.getByRole('button', { name: 'Aloita peli' }).click();
	await expect(page.locator('.game')).toBeVisible({ timeout: 15_000 });
}

async function openCharacterPicker(page: Page) {
	await page.getByRole('button', { name: 'Valitse pelihahmo' }).click();
}

async function createLobbyAndReadCode(page: Page): Promise<string> {
	const createLobbyButton = page.getByRole('button', { name: 'Luo peli', exact: true });
	const inviteHint = page.getByText(
		'Skannaa QR-koodi, niin liittymiskoodi tayttyy automaattisesti.'
	);
	await expect(createLobbyButton).toBeVisible({ timeout: networkTimeoutMs });

	for (let attempt = 0; attempt < 8; attempt++) {
		await createLobbyButton.click();

		try {
			await expect(inviteHint).toBeVisible({ timeout: 8_000 });
			break;
		} catch (error) {
			if (attempt === 7) {
				throw error;
			}
			await page.waitForTimeout(1_000);
		}
	}

	const inviteCodeLabel = page.locator('p.text-3xl').first();
	await expect(inviteCodeLabel).toBeVisible({ timeout: 8_000 });
	const code = (await inviteCodeLabel.innerText()).trim();
	expect(code).toMatch(/^[A-Z0-9]{6}$/);
	return code;
}

async function joinLobbyWithCode(page: Page, code: string) {
	const joinCodeInput = page.locator('#multi-code');
	const joinLobbyButton = page.getByTestId('join-lobby-submit');
	await expect(joinCodeInput).toBeVisible({ timeout: networkTimeoutMs });
	await expect(joinLobbyButton).toBeVisible({ timeout: networkTimeoutMs });
	await joinCodeInput.fill(code);
	await joinLobbyButton.click();
}

function resumeMultiplayerButton(page: Page) {
	return page.getByTestId('resume-multiplayer-submit');
}

async function persistMultiplayerSession(page: Page, session: { code: string; playerId: string }) {
	await page.evaluate(async (sessionPayload) => {
		const request = indexedDB.open('gorillaBlackoutDB', 1);
		const db = await new Promise<IDBDatabase>((resolve, reject) => {
			request.onerror = () => reject(request.error);
			request.onsuccess = () => resolve(request.result);
		});

		const transaction = db.transaction('gameState', 'readwrite');
		const store = transaction.objectStore('gameState');
		store.put(sessionPayload, 'persistedMultiplayerSession');

		await new Promise<void>((resolve, reject) => {
			transaction.oncomplete = () => resolve();
			transaction.onerror = () => reject(transaction.error);
		});
	}, session);
}

async function injectGameState(page: Page, partial: Record<string, unknown>) {
	await page.evaluate((statePatch) => {
		(
			window as Window & { __GB_INJECT_STATE__?: (partial: Record<string, unknown>) => void }
		).__GB_INJECT_STATE__?.(statePatch);
	}, partial);
}

async function startMultiplayerGameInBrowser(
	browser: import('@playwright/test').Browser,
	url: string
) {
	const hostContext = await browser.newContext();
	const guestContext = await browser.newContext();
	const hostPage = await hostContext.newPage();
	const guestPage = await guestContext.newPage();

	await hostPage.goto(url);
	await guestPage.goto(url);

	await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
	await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
	const code = await createLobbyAndReadCode(hostPage);
	await savePlayerName(hostPage, 'Host');

	await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
	await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
	await joinLobbyWithCode(guestPage, code);
	await savePlayerName(guestPage, 'Guest');
	await hostPage.getByRole('button', { name: 'Aloita monen laitteen peli' }).click();

	await hostPage.evaluate(() => {
		(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.();
	});
	await guestPage.evaluate(() => {
		(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.();
	});

	await expect(hostPage.locator('.game')).toBeVisible();
	await expect(guestPage.locator('.game')).toBeVisible();

	let hostPlayerId: string | null = null;
	let guestPlayerId: string | null = null;

	await expect
		.poll(
			async () => {
				const state = await getExposedState(hostPage);
				({ hostPlayerId, guestPlayerId } = getHostAndGuestPlayerIds(state));

				return Boolean(hostPlayerId && guestPlayerId);
			},
			{ timeout: 15_000 }
		)
		.toBe(true);

	return {
		hostContext,
		guestContext,
		hostPage,
		guestPage,
		code,
		hostPlayerId,
		guestPlayerId
	};
}

async function startMultiplayerGameWithPlayers(
	browser: import('@playwright/test').Browser,
	url: string,
	names: string[]
) {
	const contexts = await Promise.all(names.map(() => browser.newContext()));
	const pages = await Promise.all(contexts.map((context) => context.newPage()));
	await Promise.all(pages.map((page) => page.goto(url)));

	const [hostPage, ...guestPages] = pages;
	await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
	await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
	const code = await createLobbyAndReadCode(hostPage);
	await savePlayerName(hostPage, names[0]);

	for (const [index, guestPage] of guestPages.entries()) {
		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);
		await savePlayerName(guestPage, names[index + 1]);
	}

	await hostPage.getByRole('button', { name: 'Aloita monen laitteen peli' }).click();

	await Promise.all(
		pages.map((page) =>
			page.evaluate(() => {
				(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.();
			})
		)
	);
	await Promise.all(pages.map((page) => expect(page.locator('.game')).toBeVisible()));

	const initialState = await getExposedState(hostPage);
	const playerIdsByName = Object.fromEntries(
		names.map((name, index) => [name, initialState.players[index]?.id ?? null])
	);

	return {
		contexts,
		pages,
		hostPage,
		code,
		playerIdsByName
	};
}

function characterToggle(page: Page, character: string) {
	return page
		.locator('button')
		.filter({ has: page.getByText(character, { exact: true }) })
		.first();
}

test('can switch between single and multiplayer setup modes', async ({ page }) => {
	await page.goto('/');
	await expect(page.getByRole('button', { name: 'Yksi laite' })).toBeVisible();
	await page.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
	await expect(page.getByRole('heading', { name: 'Monen laitteen peli (Beta)' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Hostaa peli' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Liity peliin' })).toBeVisible();
});

test('host setup shows a join QR code after creating a lobby', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
	await page.getByRole('button', { name: 'Hostaa peli' }).click();
	const code = await createLobbyAndReadCode(page);

	await expect(
		page.getByText('Skannaa QR-koodi, niin liittymiskoodi tayttyy automaattisesti.')
	).toBeVisible();
	await expect(page.getByAltText(`Liity peliin koodilla ${code}`)).toBeVisible();
});

test('join flow asks for code only after selecting join mode', async ({ page }) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
	await expect(page.locator('#multi-code')).toHaveCount(0);
	await page.getByRole('button', { name: 'Liity peliin' }).click();
	await expect(page.locator('#multi-code')).toBeVisible();
	await page.locator('#multi-code').fill('abc');
	await page.getByTestId('join-lobby-submit').click();
	await expect(page.getByText('Koodin tulee olla 6 merkkiä pitkä')).toBeVisible();
});

test('does not auto-enter previous game after refresh and keeps multiplayer rejoin disabled', async ({
	page
}) => {
	await page.goto('/');
	await page.getByRole('button', { name: 'Aloita peli' }).scrollIntoViewIfNeeded();
	await page.getByLabel('Nimi').nth(0).fill('Tester 1');
	await page.getByLabel('Nimi').nth(1).fill('Tester 2');
	await page.getByRole('button', { name: 'Aloita peli' }).click();
	await expect(page.locator('.game')).toBeVisible();

	await page.reload();

	await expect(page.locator('.game')).toHaveCount(0);
	await expect(page.getByText('Aikaisempi peli löytyi. Haluatko jatkaa?')).toBeVisible();
	await expect(resumeMultiplayerButton(page)).toBeDisabled();
	await expect(page.getByRole('button', { name: 'Aloita peli' })).toBeVisible();
});

test('retries multiplayer resume lookup after transient availability failures', async ({
	page
}) => {
	await page.goto('/');
	await page.getByLabel('Nimi').nth(0).fill('Tester 1');
	await page.getByLabel('Nimi').nth(1).fill('Tester 2');
	await page.getByRole('button', { name: 'Aloita peli' }).click();
	await expect(page.locator('.game')).toBeVisible();

	await persistMultiplayerSession(page, { code: 'ABCDEF', playerId: 'player-1' });

	let lookupCalls = 0;
	await page.route('**/api/lobbies/ABCDEF', async (route) => {
		lookupCalls += 1;
		if (lookupCalls === 1) {
			await route.fulfill({ status: 503, body: 'temporary outage' });
			return;
		}

		await route.fulfill({
			status: 200,
			contentType: 'application/json',
			body: JSON.stringify({
				lobby: {
					code: 'ABCDEF',
					hostId: 'player-1',
					inGame: true,
					players: [{ id: 'player-1', name: 'Tester 1', image: '🐵', position: 0 }]
				}
			})
		});
	});

	await page.reload();

	await expect(page.getByText('Aikaisempi peli löytyi. Haluatko jatkaa?')).toBeVisible();
	await expect(resumeMultiplayerButton(page)).toBeDisabled();
	await expect(resumeMultiplayerButton(page)).toBeEnabled({ timeout: 10_000 });
	expect(lookupCalls).toBeGreaterThanOrEqual(2);
});

test('single-device deterministic turns still advance players correctly', async ({ page }) => {
	await startSingleDeviceGame(page);

	const initialState = await getExposedState(page);
	expect(initialState.players.map((player) => player.position)).toEqual([0, 0]);

	await page.evaluate(() => {
		(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
	});

	await expect
		.poll(
			async () => {
				const nextState = await getExposedState(page);
				return {
					positions: nextState.players.map((player) => player.position),
					currentTurnPlayerId: nextState.currentTurnPlayerId,
					phase: nextState.phase
				};
			},
			{ timeout: syncTimeoutMs }
		)
		.toEqual({
			positions: [6, 0],
			currentTurnPlayerId: initialState.players[1].id ?? null,
			phase: 'idle'
		});
});

test('language switcher defaults to Finnish and remembers English after reload', async ({
	page
}) => {
	await page.goto('/?e2e=1');

	await expect(page.locator('html')).toHaveAttribute('lang', 'fi');
	await expect(page.getByTestId('language-fi')).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('button', { name: 'Aloita peli' })).toBeVisible();

	await page.getByTestId('language-en').click();

	await expect(page.locator('html')).toHaveAttribute('lang', 'en');
	await expect(page.getByTestId('language-en')).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Add player' })).toBeVisible();
	await expect(page.getByText('Welcome to Gorilla Blackout')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Aloita peli' })).toHaveCount(0);

	await page.getByRole('button', { name: 'Start game' }).click();
	await expect(page.getByText('Name is required').first()).toBeVisible();

	// Validation errors already on screen follow the language too.
	await page.getByTestId('language-fi').click();
	await expect(page.getByText('Nimi on pakollinen').first()).toBeVisible();
	await page.getByTestId('language-en').click();
	await expect(page.getByText('Name is required').first()).toBeVisible();

	await page.reload();
	await expect(page.getByRole('button', { name: 'Start game' })).toBeVisible();
	await expect(page).toHaveTitle(/hardcore student drinking game/);

	await page.getByTestId('language-fi').click();
	await expect(page.getByRole('button', { name: 'Aloita peli' })).toBeVisible();
});

test('switching language mid-game translates the open tile without losing game state', async ({
	page
}) => {
	await startSingleDeviceGame(page, '/?e2e=1&playTiles=1');

	await page.evaluate(() => {
		const target = window as Window & {
			__GB_INJECT_STATE__?: (partial: Record<string, unknown>) => void;
		};
		target.__GB_INJECT_STATE__?.({
			phase: 'tile',
			activeTilePosition: 5,
			activeTileTrigger: 'landing',
			activeTileSessionId: 1,
			tileState: null
		});
	});

	const game = page.locator('.game');
	await expect(game.getByText('Ota shotti!')).toBeVisible();
	await expect(page.getByRole('button', { name: 'Sulje' })).toBeVisible();
	await expect(page.getByText('Pelaajan Alpha vuoro!')).toBeVisible();

	await page.getByTestId('language-en').click();

	await expect(game.getByText('Take a shot!')).toBeVisible();
	await expect(game.getByText('Ota shotti!')).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Close' })).toBeVisible();
	await expect(page.getByText("Alpha's turn!")).toBeVisible();

	const state = await getExposedState(page);
	expect(state.activeTilePosition).toBe(5);
	expect(state.players.map((player) => player.name)).toEqual(['Alpha', 'Beta']);
});

test('drink multiplier set before the game scales tile text and images', async ({ page }) => {
	await page.goto('/?e2e=1&playTiles=1');
	const slider = page.getByRole('slider', { name: 'Juomien määrän kerroin' });
	await slider.fill('2');
	await expect(page.getByTestId('drink-multiplier-value')).toHaveText('2×');
	await page.getByLabel('Nimi').nth(0).fill('Alpha');
	await page.getByLabel('Nimi').nth(1).fill('Beta');
	await page.getByRole('button', { name: 'Aloita peli' }).click();
	await expect(page.locator('.game')).toBeVisible();
	expect((await getExposedState(page)).drinkMultiplier).toBe(2);

	// Tile 40 is "drink 5".
	await injectGameState(page, {
		phase: 'tile',
		activeTilePosition: 40,
		activeTileTrigger: 'landing',
		activeTileSessionId: 1
	});
	await expect(page.getByText('Juo 10 huikkaa!')).toBeVisible();
	await expect(page.locator('.backdrop').getByTestId('drink-numbers')).toHaveText('10');

	// The multiplier can also be changed while playing.
	await page.getByRole('button', { name: 'Muokkaa pelaajia' }).first().click();
	await slider.fill('0.5');
	await expect(page.getByTestId('drink-multiplier-value')).toHaveText('0,5×');
	await page.keyboard.press('Escape');
	await expect(page.getByText('Juo 3 huikkaa!')).toBeVisible();
	await expect(page.locator('.backdrop').getByTestId('drink-numbers')).toHaveText('3');
});

test('multiplier flies into the tile number and changes the amount', async ({ page }) => {
	const openTile = async (position: number, sessionId: number) =>
		injectGameState(page, {
			phase: 'tile',
			activeTilePosition: position,
			activeTileTrigger: 'landing',
			activeTileSessionId: sessionId
		});
	const badge = page.getByTestId('multiplier-badge');
	const number = page.locator('.backdrop').getByTestId('drink-numbers');

	await startSingleDeviceGame(page, '/?e2e=1&playTiles=1');

	// Nothing to animate without a multiplier.
	await openTile(40, 1);
	await expect(number).toHaveText('5');
	await expect(badge).toHaveCount(0);

	await injectGameState(page, { phase: 'idle', activeTilePosition: null, drinkMultiplier: 2 });
	await openTile(40, 2);
	await expect(badge).toHaveText('2×');
	await expect(number).toHaveText('5');
	await expect(page.getByTestId('multiplier-explosion')).toBeAttached();
	await expect(badge).toHaveCount(0);
	await expect(number).toHaveText('10');
	await expect(page.getByText('Juo 10 huikkaa!')).toBeVisible();

	// With reduced motion the final amount is there right away.
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await injectGameState(page, { phase: 'idle', activeTilePosition: null });
	await openTile(20, 3);
	await expect(number).toHaveText('8', { timeout: 1_000 });
	await expect(badge).toHaveCount(0);
});

test('starting a turn on a move-start tile opens that interaction for the current player', async ({
	page
}) => {
	await startSingleDeviceGame(page, '/?e2e=1&playTiles=1');

	const initialState = await getExposedState(page);
	const playerId = initialState.players[0].id;
	expect(playerId).toBeTruthy();

	await page.evaluate(
		({ playerId }) => {
			const target = window as Window & {
				__GB_STATE__?: ExposedGameState;
				__GB_INJECT_STATE__?: (partial: Record<string, unknown>) => void;
			};
			const current = target.__GB_STATE__!;
			target.__GB_INJECT_STATE__?.({
				players: current.players.map((player, index) =>
					index === 0 ? { ...player, position: 53 } : player
				),
				currentTurnPlayerId: playerId,
				turnInProgress: false,
				turnOwnerId: null,
				phase: 'idle',
				activeTilePosition: null,
				activeTileTrigger: null,
				activeTileSessionId: 0,
				diceValue: null,
				tileState: null
			});
		},
		{ playerId }
	);

	await page.evaluate(() => {
		(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
	});

	await expect
		.poll(
			async () => {
				const nextState = await getExposedState(page);
				return {
					activeTilePosition: nextState.activeTilePosition,
					activeTileTrigger: nextState.activeTileTrigger,
					turnOwnerId: nextState.turnOwnerId,
					phase: nextState.phase
				};
			},
			{ timeout: syncTimeoutMs }
		)
		.toEqual({
			activeTilePosition: 53,
			activeTileTrigger: 'moveStart',
			turnOwnerId: playerId,
			phase: 'tile'
		});

	await expect(page.getByRole('button', { name: 'Heitä noppaa' })).toBeVisible();
});

test('dice rollback tiles reset their interaction state for each new tile session', async ({
	page
}) => {
	await startSingleDeviceGame(page, '/?e2e=1&playTiles=1');

	const initialState = await getExposedState(page);
	const playerId = initialState.players[0].id;
	expect(playerId).toBeTruthy();

	await page.evaluate(
		({ playerId }) => {
			const target = window as Window & {
				__GB_STATE__?: ExposedGameState;
				__GB_INJECT_STATE__?: (partial: Record<string, unknown>) => void;
			};
			const current = target.__GB_STATE__!;
			target.__GB_INJECT_STATE__?.({
				players: current.players.map((player, index) =>
					index === 0 ? { ...player, position: 13 } : player
				),
				currentTurnPlayerId: playerId,
				turnInProgress: true,
				turnOwnerId: playerId,
				phase: 'tile',
				activeTilePosition: 13,
				activeTileTrigger: 'landing',
				activeTileSessionId: 1,
				diceValue: null,
				tileState: null
			});
		},
		{ playerId }
	);

	await expect(page.getByRole('button', { name: 'Heitä noppaa' })).toBeVisible();

	await page.evaluate(() => {
		(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
	});

	await expect(page.getByRole('button', { name: 'Pyöritetään..' })).toBeVisible();

	await page.evaluate(
		({ playerId }) => {
			const target = window as Window & {
				__GB_STATE__?: ExposedGameState;
				__GB_INJECT_STATE__?: (partial: Record<string, unknown>) => void;
			};
			const current = target.__GB_STATE__!;
			target.__GB_INJECT_STATE__?.({
				players: current.players.map((player, index) =>
					index === 0 ? { ...player, position: 29 } : player
				),
				currentTurnPlayerId: playerId,
				turnInProgress: true,
				turnOwnerId: playerId,
				phase: 'tile',
				activeTilePosition: 29,
				activeTileTrigger: 'landing',
				activeTileSessionId: (current.activeTileSessionId ?? 0) + 1,
				diceValue: null,
				tileState: null
			});
		},
		{ playerId }
	);

	await expect(page.getByRole('button', { name: 'Heitä noppaa' })).toBeVisible();
	await expect(page.getByRole('button', { name: 'Pyöritetään..' })).toHaveCount(0);

	await page.evaluate(() => {
		(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
	});

	await expect(page.getByRole('button', { name: 'Pyöritetään..' })).toBeVisible();
});

async function placeForTurn(
	page: Page,
	positions: number[],
	partial: Record<string, unknown> = {}
) {
	const { players } = await getExposedState(page);
	await injectGameState(page, {
		players: players.map((player, index) => ({ ...player, position: positions[index] })),
		currentTurnPlayerId: players[0].id,
		turnInProgress: false,
		turnOwnerId: null,
		phase: 'idle',
		activeTilePosition: null,
		activeTileTrigger: null,
		diceValue: null,
		tileState: null,
		...partial
	});
	return players.map((player) => player.id);
}

async function expectTurn(pages: Page[], expected: Record<string, unknown>) {
	for (const page of pages) {
		await expect
			.poll(
				async () => {
					const state = await getExposedState(page);
					return {
						positions: state.players.map((player) => player.position),
						currentTurnPlayerId: state.currentTurnPlayerId,
						phase: state.phase,
						activeTilePosition: state.activeTilePosition
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual(expected);
	}
}

const setDiceTileRolls = (page: Page, rolls: number[]) =>
	injectGameState(page, { tileState: { dice_stage: 'waitingForRoll', dice_rolls: rolls } });

test('the last tile only activates on the turn after the player reaches it', async ({ page }) => {
	await startSingleDeviceGame(page, '/?e2e=1&playTiles=1');
	const [alpha, beta] = await placeForTurn(page, [53, 0]);
	const nextTurn = page.getByRole('button', { name: 'Seuraava vuoro' });
	const roll = page.getByRole('button', { name: 'Heitä noppaa', exact: true });

	// Tile 53 moves the player to the last tile and the turn ends there.
	await nextTurn.click();
	await expect(roll).toBeVisible();
	await setDiceTileRolls(page, [2, 3]);
	await roll.click();
	await expectTurn([page], {
		positions: [54, 0],
		currentTurnPlayerId: beta,
		phase: 'idle',
		activeTilePosition: null
	});
	await expect(roll).toHaveCount(0);

	// The other player's turn does not activate it either.
	await nextTurn.click();
	await expectTurn([page], {
		positions: [54, 6],
		currentTurnPlayerId: beta,
		phase: 'tile',
		activeTilePosition: 6
	});
	await page.getByRole('button', { name: 'Sulje', exact: true }).click();

	await nextTurn.click();
	await expectTurn([page], {
		positions: [54, 6],
		currentTurnPlayerId: alpha,
		phase: 'tile',
		activeTilePosition: 54
	});
	await setDiceTileRolls(page, [6]);
	await roll.click();
	await expectTurn([page], {
		positions: [55, 6],
		currentTurnPlayerId: alpha,
		phase: 'tile',
		activeTilePosition: 55
	});
	await expect(page.getByText('Voitit pelin!')).toBeVisible();
});

test('a normal roll that reaches the last tile ends the turn', async ({ page }) => {
	await startSingleDeviceGame(page, '/?e2e=1&playTiles=1');
	const [, beta] = await placeForTurn(page, [50, 0]);
	await page.getByRole('button', { name: 'Seuraava vuoro' }).click();
	await expectTurn([page], {
		positions: [54, 0],
		currentTurnPlayerId: beta,
		phase: 'idle',
		activeTilePosition: null
	});
});

test.describe('3D dice', () => {
	/** Samples how the dice are turned on every frame, from the first one shown until they land. */
	async function recordDice(page: Page) {
		await page.evaluate(() => {
			const target = window as Window & { __DICE__?: { facing: number; settled: boolean }[][] };
			const frames: { facing: number; settled: boolean }[][] = (target.__DICE__ = []);
			const sample = () => {
				const dice = [...document.querySelectorAll<HTMLElement>('.dice')];
				if (dice.length > 0) {
					frames.push(
						dice.map((die) => {
							const { transform } = getComputedStyle(die.querySelector('.cube')!);
							const { m13, m23, m33 } = new DOMMatrix(transform);
							return {
								// 1 when one side faces the viewer exactly, less when the die is tilted.
								facing: Math.max(Math.abs(m13), Math.abs(m23), Math.abs(m33)),
								settled: die.dataset.settled === 'true'
							};
						})
					);
				}
				requestAnimationFrame(sample);
			};
			sample();
		});
	}

	async function expectThrowFromTopViewToTopView(page: Page, count: number) {
		const frames = await page.evaluate(
			() =>
				(window as Window & { __DICE__?: { facing: number; settled: boolean }[][] }).__DICE__ ?? []
		);
		for (let die = 0; die < count; die++) {
			const samples = frames.map((frame) => frame[die]);
			expect(samples[0].facing).toBeCloseTo(1, 3);
			expect(Math.min(...samples.map(({ facing }) => facing))).toBeLessThan(0.85);
			const settledSamples = samples.filter(({ settled }) => settled);
			expect(settledSamples.length).toBeGreaterThan(0);
			for (const { facing } of settledSamples) expect(facing).toBeCloseTo(1, 3);
		}
	}

	test('a turn throws one die and moves the player by the number shown', async ({ page }) => {
		await startSingleDeviceGame(page, '/?e2e=1&playTiles=1&randomDice=1');
		await recordDice(page);
		await page.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});

		const die = page.locator('.dice[data-settled="true"]');
		await expect(die).toHaveCount(1);
		const roll = Number((await die.getAttribute('aria-label'))?.match(/\d/)?.[0]);
		await expectThrowFromTopViewToTopView(page, 1);
		await expect
			.poll(async () => (await getExposedState(page)).players[0].position)
			.toBe(getExpectedLandingPosition(0, roll));
	});

	async function rollTwoDice(page: Page, rolls: number[]) {
		await startSingleDeviceGame(page, '/?e2e=1&playTiles=1');
		const { players } = await getExposedState(page);
		await injectGameState(page, {
			players: players.map((player, index) => (index === 0 ? { ...player, position: 53 } : player)),
			currentTurnPlayerId: players[0].id,
			turnInProgress: true,
			turnOwnerId: players[0].id,
			phase: 'tile',
			activeTilePosition: 53,
			activeTileTrigger: 'landing',
			activeTileSessionId: 1,
			diceValue: null,
			tileState: { dice_stage: 'waitingForRoll', dice_rolls: rolls }
		});
		await expect(page.getByRole('button', { name: 'Heitä noppaa', exact: true })).toBeVisible();
		await recordDice(page);
		await page.evaluate(() => {
			(window as Window & { __GB_TILE_ACTION__?: () => void }).__GB_TILE_ACTION__?.();
		});
	}

	test('the two-dice tile throws both dice', async ({ page }) => {
		await rollTwoDice(page, [2, 5]);
		await expectDiceToLandOn(page, [2, 5]);
		await expectThrowFromTopViewToTopView(page, 2);
	});

	test('shows the result without tumbling when the device asks for reduced motion', async ({
		page
	}) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await rollTwoDice(page, [2, 5]);
		await expectDiceToLandOn(page, [2, 5]);
		const animations = await page.evaluate(
			() =>
				document
					.getAnimations()
					.filter(({ effect }) => (effect as KeyframeEffect).target?.closest('.dice')).length
		);
		expect(animations).toBe(0);
	});
});

test.describe.serial('multiplayer and advanced flows', () => {
	test('multiplayer turn passes on when a player reaches the last tile', async ({ browser }) => {
		const { hostContext, guestContext, hostPage, guestPage, hostPlayerId, guestPlayerId } =
			await startMultiplayerGameInBrowser(browser, '/?e2e=1&playTiles=1');
		const pages = [hostPage, guestPage];

		await placeForTurn(hostPage, [53, 0], {
			currentTurnPlayerId: hostPlayerId,
			turnInProgress: true,
			turnOwnerId: hostPlayerId,
			phase: 'tile',
			activeTilePosition: 53,
			activeTileTrigger: 'landing',
			activeTileSessionId: 5,
			tileState: { dice_stage: 'waitingForRoll', dice_rolls: [2, 3] }
		});
		await hostPage.getByRole('button', { name: 'Heitä noppaa', exact: true }).click();
		await expectTurn(pages, {
			positions: [54, 0],
			currentTurnPlayerId: guestPlayerId,
			phase: 'idle',
			activeTilePosition: null
		});

		await hostContext.close();
		await guestContext.close();
	});

	test('multiplayer enforces unique character selection across sessions', async ({ browser }) => {
		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const hostPage = await hostContext.newPage();
		const guestPage = await guestContext.newPage();

		await hostPage.goto('/');
		await guestPage.goto('/');

		await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(hostPage);

		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);

		await openCharacterPicker(hostPage);
		await characterToggle(hostPage, 'Kalja').click();
		await savePlayerName(hostPage, 'Host');

		await openCharacterPicker(guestPage);
		await expect(characterToggle(guestPage, 'Kalja')).toBeDisabled();

		await hostContext.close();
		await guestContext.close();
	});

	test('keeps deterministic multiplayer turns synchronized on both screens', async ({
		browser
	}) => {
		test.setTimeout(90_000);

		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const hostPage = await hostContext.newPage();
		const guestPage = await guestContext.newPage();

		await hostPage.goto('/?e2e=1');
		await guestPage.goto('/?e2e=1');

		await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(hostPage);
		await savePlayerName(hostPage, 'Host');

		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);
		await savePlayerName(guestPage, 'Guest');

		await hostPage.getByRole('button', { name: 'Aloita monen laitteen peli' }).click();

		await hostPage.evaluate(() => {
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.();
		});
		await guestPage.evaluate(() => {
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.();
		});

		await expect(hostPage.locator('.game')).toBeVisible();
		await expect(guestPage.locator('.game')).toBeVisible();

		const initialState = await getExposedState(hostPage);
		expect(initialState.players.length).toBeGreaterThanOrEqual(2);
		const hostPlayerId = initialState.players[0]?.id;
		const guestPlayerId = initialState.players[1]?.id;
		expect(hostPlayerId).toBeTruthy();
		expect(guestPlayerId).toBeTruthy();

		for (let i = 0; i < 90; i++) {
			const previous = await getExposedState(hostPage);
			const actorPage = previous.currentTurnPlayerId === guestPlayerId ? guestPage : hostPage;
			await actorPage.evaluate(() => {
				(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
			});

			const hostState = await getExposedState(hostPage);
			await expect
				.poll(
					async () => {
						const nextHostState = await getExposedState(hostPage);
						const nextGuestState = await getExposedState(guestPage);
						return (
							JSON.stringify(nextGuestState.players.map((p) => p.position)) ===
							JSON.stringify(nextHostState.players.map((p) => p.position))
						);
					},
					{ timeout: syncTimeoutMs }
				)
				.toBe(true);
			if (hostState.players.every((player) => player.position >= 55)) {
				break;
			}
		}

		const finalHostState = await getExposedState(hostPage);
		const finalGuestState = await getExposedState(guestPage);
		expect(finalGuestState.players.map((p) => p.position)).toEqual(
			finalHostState.players.map((p) => p.position)
		);

		await hostContext.close();
		await guestContext.close();
	});

	test('keeps multiplayer movement synchronized with random dice throws', async ({ browser }) => {
		test.setTimeout(120_000);

		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const hostPage = await hostContext.newPage();
		const guestPage = await guestContext.newPage();

		await hostPage.goto('/?e2e=1&randomDice=1');
		await guestPage.goto('/?e2e=1&randomDice=1');

		await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(hostPage);
		await savePlayerName(hostPage, 'Host');

		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);
		await savePlayerName(guestPage, 'Guest');

		await hostPage.getByRole('button', { name: 'Aloita monen laitteen peli' }).click();

		await hostPage.evaluate(() => {
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.();
		});
		await guestPage.evaluate(() => {
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.();
		});

		await expect(hostPage.locator('.game')).toBeVisible();
		await expect(guestPage.locator('.game')).toBeVisible();

		const initialState = await getExposedState(hostPage);
		const { hostPlayerId, guestPlayerId } = getHostAndGuestPlayerIds(initialState);
		expect(hostPlayerId).toBeTruthy();
		expect(guestPlayerId).toBeTruthy();

		let movesChecked = 0;
		for (let i = 0; i < 18; i++) {
			const before = await getExposedState(hostPage);
			const actorId = before.currentTurnPlayerId;
			const actorIndex = before.players.findIndex((player) => player.id === actorId);
			expect(actorIndex).toBeGreaterThanOrEqual(0);
			const possibleLandingPositions = getPossibleLandingPositions(
				before.players[actorIndex].position
			);
			const actorPage = before.currentTurnPlayerId === guestPlayerId ? guestPage : hostPage;
			await actorPage.evaluate(() => {
				(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
			});

			await expect
				.poll(
					async () => {
						const hostRoll = await getExposedRoll(hostPage);
						const guestRoll = await getExposedRoll(guestPage);
						return hostRoll !== null && hostRoll !== undefined && hostRoll === guestRoll;
					},
					{ timeout: syncTimeoutMs }
				)
				.toBe(true);

			await expect
				.poll(
					async () => {
						const hs = await getExposedState(hostPage);
						const gs = await getExposedState(guestPage);
						const positionsMatch =
							JSON.stringify(hs.players.map((p) => p.position)) ===
							JSON.stringify(gs.players.map((p) => p.position));
						const nextPosition = hs.players[actorIndex].position;
						return (
							positionsMatch &&
							nextPosition !== before.players[actorIndex].position &&
							possibleLandingPositions.includes(nextPosition)
						);
					},
					{ timeout: syncTimeoutMs }
				)
				.toBe(true);

			const syncedHostState = await getExposedState(hostPage);
			expect(possibleLandingPositions).toContain(syncedHostState.players[actorIndex].position);
			movesChecked += 1;
		}

		expect(movesChecked).toBe(18);

		await hostContext.close();
		await guestContext.close();
	});

	test('shows the same dice value on screen as server-calculated roll', async ({ browser }) => {
		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const hostPage = await hostContext.newPage();
		const guestPage = await guestContext.newPage();

		await hostPage.goto('/?e2e=1&randomDice=1');
		await guestPage.goto('/?e2e=1&randomDice=1');

		await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(hostPage);
		await savePlayerName(hostPage, 'Host');

		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);
		await savePlayerName(guestPage, 'Guest');

		await hostPage.getByRole('button', { name: 'Aloita monen laitteen peli' }).click();

		await hostPage.evaluate(() => {
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.();
		});
		await guestPage.evaluate(() => {
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.();
		});

		await expect(hostPage.locator('.game')).toBeVisible();
		await expect(guestPage.locator('.game')).toBeVisible();

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});

		await expect
			.poll(async () => await getExposedRoll(hostPage), { timeout: syncTimeoutMs })
			.not.toBeNull();

		const hostRoll = await getExposedRoll(hostPage);
		expect(hostRoll).not.toBeNull();
		await Promise.all(
			[hostPage, guestPage].map((page) => expectDiceToLandOn(page, [hostRoll as number]))
		);

		await hostContext.close();
		await guestContext.close();
	});

	test('non-host sees waiting message and host does not', async ({ browser }) => {
		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const hostPage = await hostContext.newPage();
		const guestPage = await guestContext.newPage();

		await hostPage.goto('/');
		await guestPage.goto('/');

		await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(hostPage);

		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);

		await expect(guestPage.getByText('Odotetaan pelin alkamista..')).toBeVisible({
			timeout: 10_000
		});
		await expect(hostPage.getByText('Odotetaan pelin alkamista..')).toHaveCount(0);
		await expect(
			hostPage.getByRole('button', { name: 'Aloita monen laitteen peli' })
		).toBeVisible();

		await hostContext.close();
		await guestContext.close();
	});

	test('host sets the drink multiplier for everyone', async ({ browser }) => {
		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const host = await hostContext.newPage();
		const guest = await guestContext.newPage();
		const slider = (page: Page) => page.getByRole('slider', { name: 'Juomien määrän kerroin' });

		await host.goto('/?e2e=1');
		await guest.goto('/?e2e=1');
		await host.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await host.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(host);
		await guest.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guest.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guest, code);

		// Only the host can move the slider, and the guest sees the chosen value.
		await expect(slider(guest)).toBeDisabled({ timeout: networkTimeoutMs });
		await slider(host).fill('3');
		await expect(slider(guest)).toHaveValue('3', { timeout: syncTimeoutMs });

		await host.getByRole('button', { name: 'Aloita monen laitteen peli' }).click();
		for (const page of [host, guest]) {
			await expect(page.locator('.game')).toBeVisible({ timeout: syncTimeoutMs });
			await expect
				.poll(async () => (await getExposedState(page)).drinkMultiplier, { timeout: syncTimeoutMs })
				.toBe(3);
		}

		await host.getByRole('button', { name: 'Muokkaa pelaajia' }).first().click();
		await slider(host).fill('1.5');
		await expect
			.poll(async () => (await getExposedState(guest)).drinkMultiplier, { timeout: syncTimeoutMs })
			.toBe(1.5);

		// A turn played by the host keeps the multiplier.
		await host.keyboard.press('Escape');
		await host.getByRole('button', { name: 'Seuraava vuoro' }).last().click();
		await expect
			.poll(async () => (await getExposedState(guest)).turn, { timeout: syncTimeoutMs })
			.toBe(1);
		expect((await getExposedState(guest)).drinkMultiplier).toBe(1.5);

		await hostContext.close();
		await guestContext.close();
	});

	test('character selection auto-saves without Tallenna button', async ({ browser }) => {
		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const hostPage = await hostContext.newPage();
		const guestPage = await guestContext.newPage();

		await hostPage.goto('/');
		await guestPage.goto('/');

		await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(hostPage);

		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);

		// No "Tallenna pelaaja" button should exist
		await expect(hostPage.getByRole('button', { name: 'Tallenna pelaaja' })).toHaveCount(0);
		await expect(guestPage.getByRole('button', { name: 'Tallenna pelaaja' })).toHaveCount(0);

		// Selecting a character on host should auto-save and propagate to guest
		await openCharacterPicker(hostPage);
		await characterToggle(hostPage, 'Kalja').click();

		// Guest's character picker should show Kalja as disabled (already taken by host)
		await openCharacterPicker(guestPage);
		await expect(characterToggle(guestPage, 'Kalja')).toBeDisabled({ timeout: 10_000 });

		// Name saved on blur propagates too
		await savePlayerName(hostPage, 'HostAuto');
		await expect(guestPage.getByText('HostAuto')).toBeVisible({ timeout: 10_000 });

		await hostContext.close();
		await guestContext.close();
	});

	test('single-device player menu can quit the game', async ({ page }) => {
		await page.goto('/?e2e=1');
		await page.getByLabel('Nimi').nth(0).fill('Alpha');
		await page.getByLabel('Nimi').nth(1).fill('Beta');
		await page.getByRole('button', { name: 'Aloita peli' }).click();
		await expect(page.locator('.game')).toBeVisible({ timeout: 15_000 });

		await page.locator('button').filter({ hasText: 'Muokkaa pelaajia' }).last().click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await page.getByRole('button', { name: 'Poistu pelistä' }).click();

		await expect(page.locator('.game')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Aloita peli' })).toBeVisible({
			timeout: 15_000
		});
	});

	test('single-device player menu supports rename, character change, and remove', async ({
		page
	}) => {
		await page.goto('/?e2e=1');
		await page.getByLabel('Nimi').nth(0).fill('Alpha');
		await page.getByLabel('Nimi').nth(1).fill('Beta');
		await page.getByRole('button', { name: 'Lisää pelaaja' }).click();
		await page.getByLabel('Nimi').nth(2).fill('Gamma');
		await page.getByRole('button', { name: 'Aloita peli' }).click();
		await expect(page.locator('.game')).toBeVisible({ timeout: 15_000 });

		await page.locator('button').filter({ hasText: 'Muokkaa pelaajia' }).last().click();
		await expect(page.getByRole('dialog')).toBeVisible();

		await page.getByLabel('Nimi').first().fill('AlphaUpdated');
		await page.getByLabel('Nimi').first().blur();

		await page.getByRole('button', { name: 'Valitse pelihahmo' }).first().click();
		await characterToggle(page, 'Kalja').click();

		const beforeRemoveState = await getExposedState(page);
		expect(beforeRemoveState.players.length).toBe(3);

		await page.getByRole('button', { name: 'Poista' }).nth(1).click();
		await page.getByRole('button', { name: 'Tallenna' }).click();

		await expect
			.poll(
				async () => {
					const state = await getExposedState(page);
					return {
						playerCount: state.players.length,
						hasUpdatedName: state.players.some((player) => player.name === 'AlphaUpdated'),
						hasUpdatedImage: state.players.some((player) => player.image === 'Kalja')
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				playerCount: 2,
				hasUpdatedName: true,
				hasUpdatedImage: true
			});
	});

	test('players can join an in-progress game from the invite link', async ({ browser }) => {
		test.setTimeout(90_000);

		const { hostContext, guestContext, hostPage, guestPage, code, hostPlayerId, guestPlayerId } =
			await startMultiplayerGameInBrowser(browser, '/?e2e=1');

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});

		await expect
			.poll(
				async () => {
					const hostState = await getExposedState(hostPage);
					const guestState = await getExposedState(guestPage);

					return {
						hostPositions: hostState.players.map((player) => player.position),
						guestPositions: guestState.players.map((player) => player.position),
						currentTurnPlayerId: hostState.currentTurnPlayerId,
						playerCount: hostState.players.length
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				hostPositions: [6, 0],
				guestPositions: [6, 0],
				currentTurnPlayerId: guestPlayerId,
				playerCount: 2
			});

		await hostPage.locator('button').filter({ hasText: 'Muokkaa pelaajia' }).last().click();
		await expect(hostPage.getByText(code, { exact: false })).toBeVisible();
		const inviteQrCode = hostPage.locator(`img[alt="Liity peliin koodilla ${code}"]`);
		await expect(inviteQrCode).toBeVisible();
		await expect(inviteQrCode).toHaveAttribute('src', /^data:image\/png;base64,/);
		await hostPage.keyboard.press('Escape');

		const lateJoinerContext = await browser.newContext();
		const lateJoinerPage = await lateJoinerContext.newPage();
		await lateJoinerPage.goto(`/?e2e=1&join=${code}`);

		await expect(lateJoinerPage.locator('#multi-code')).toBeVisible();
		await expect(lateJoinerPage.locator('#multi-code')).toHaveValue(code);
		await joinLobbyWithCode(lateJoinerPage, code);
		const lateJoinerNextTurnButton = lateJoinerPage
			.locator('button')
			.filter({ hasText: 'Seuraava vuoro' })
			.first();

		let lateJoinerId: string | null = null;

		await expect
			.poll(
				async () => {
					const hostState = await getExposedState(hostPage);
					const guestState = await getExposedState(guestPage);
					lateJoinerId =
						hostState.players.find(
							(player) => player.id !== hostPlayerId && player.id !== guestPlayerId
						)?.id ?? null;

					return {
						hostCount: hostState.players.length,
						guestCount: guestState.players.length,
						lateJoinerPosition:
							hostState.players.find((player) => player.id === lateJoinerId)?.position ?? null,
						currentTurnPlayerId: hostState.currentTurnPlayerId
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				hostCount: 3,
				guestCount: 3,
				lateJoinerPosition: 3,
				currentTurnPlayerId: guestPlayerId
			});
		await expect(lateJoinerNextTurnButton).toBeDisabled();

		await guestPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});

		await expect
			.poll(
				async () => {
					const hostState = await getExposedState(hostPage);
					return hostState.currentTurnPlayerId;
				},
				{ timeout: syncTimeoutMs }
			)
			.toBe(lateJoinerId);
		await expect(lateJoinerNextTurnButton).toBeEnabled();

		await hostContext.close();
		await guestContext.close();
		await lateJoinerContext.close();
	});

	test('player can rejoin an in-progress multiplayer game after closing the tab', async ({
		browser
	}) => {
		test.setTimeout(90_000);

		const { hostContext, guestContext, hostPage, guestPage, hostPlayerId, guestPlayerId } =
			await startMultiplayerGameInBrowser(browser, '/?e2e=1');

		expect(hostPlayerId).toBeTruthy();
		expect(guestPlayerId).toBeTruthy();

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(
				async () => {
					const state = await getExposedState(hostPage);
					return {
						positions: state.players.map((player) => player.position),
						currentTurnPlayerId: state.currentTurnPlayerId
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				positions: [6, 0],
				currentTurnPlayerId: guestPlayerId
			});

		await guestPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(
				async () => {
					const state = await getExposedState(hostPage);
					return {
						positions: state.players.map((player) => player.position),
						currentTurnPlayerId: state.currentTurnPlayerId
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				positions: [6, 6],
				currentTurnPlayerId: hostPlayerId
			});

		await guestPage.close();

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(
				async () => {
					const state = await getExposedState(hostPage);
					return {
						positions: state.players.map((player) => player.position),
						currentTurnPlayerId: state.currentTurnPlayerId
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				positions: [12, 6],
				currentTurnPlayerId: guestPlayerId
			});

		const rejoinPage = await guestContext.newPage();
		await rejoinPage.goto('/?e2e=1');

		await expect(rejoinPage.getByText('Aikaisempi peli löytyi. Haluatko jatkaa?')).toBeVisible();
		await expect(resumeMultiplayerButton(rejoinPage)).toBeEnabled({ timeout: networkTimeoutMs });
		await resumeMultiplayerButton(rejoinPage).click();

		await expect(rejoinPage.locator('.game')).toBeVisible({ timeout: networkTimeoutMs });
		await expect
			.poll(
				async () => {
					const rejoinedState = await getExposedState(rejoinPage);
					const hostState = await getExposedState(hostPage);
					return {
						rejoinedPositions: rejoinedState.players.map((player) => player.position),
						hostPositions: hostState.players.map((player) => player.position),
						currentTurnPlayerId: rejoinedState.currentTurnPlayerId
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				rejoinedPositions: [12, 6],
				hostPositions: [12, 6],
				currentTurnPlayerId: guestPlayerId
			});

		await rejoinPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(
				async () => {
					const rejoinedState = await getExposedState(rejoinPage);
					const hostState = await getExposedState(hostPage);
					return {
						rejoinedPositions: rejoinedState.players.map((player) => player.position),
						hostPositions: hostState.players.map((player) => player.position),
						currentTurnPlayerId: rejoinedState.currentTurnPlayerId
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				rejoinedPositions: [12, 12],
				hostPositions: [12, 12],
				currentTurnPlayerId: hostPlayerId
			});

		await hostContext.close();
		await guestContext.close();
	});

	test('rejoin button stays disabled when the saved multiplayer player was removed', async ({
		browser
	}) => {
		test.setTimeout(90_000);

		const { hostContext, guestContext, hostPage, guestPage, code, hostPlayerId, guestPlayerId } =
			await startMultiplayerGameInBrowser(browser, '/?e2e=1');

		expect(hostPlayerId).toBeTruthy();
		expect(guestPlayerId).toBeTruthy();

		await guestPage.close();

		const removeResponse = await hostPage.request.post(
			`${backendBaseUrl}/api/lobbies/${code}/player/remove`,
			{
				data: {
					actorId: hostPlayerId,
					targetPlayerId: guestPlayerId
				}
			}
		);
		expect(removeResponse.ok()).toBe(true);

		const rejoinPage = await guestContext.newPage();
		await rejoinPage.goto('/?e2e=1');

		await expect(rejoinPage.getByText('Aikaisempi peli löytyi. Haluatko jatkaa?')).toBeVisible();
		await expect(resumeMultiplayerButton(rejoinPage)).toBeDisabled({ timeout: networkTimeoutMs });

		await hostContext.close();
		await guestContext.close();
	});

	test('shows reconnect overlay and disables multiplayer controls while offline', async ({
		browser
	}) => {
		const { hostContext, guestContext, hostPage } = await startMultiplayerGameInBrowser(
			browser,
			'/?e2e=1'
		);

		const nextTurnButton = hostPage.getByRole('button', { name: 'Seuraava vuoro' });
		const playerEditorButton = hostPage
			.locator('button')
			.filter({ hasText: 'Muokkaa pelaajia' })
			.last();

		await hostContext.setOffline(true);

		await expect(hostPage.getByTestId('multiplayer-reconnect-overlay')).toContainText(
			'Yhteys katkennut, yritetään uudelleenyhdistää..',
			{ timeout: networkTimeoutMs }
		);
		await expect(nextTurnButton).toBeDisabled();
		await expect(playerEditorButton).toBeDisabled();

		await hostContext.setOffline(false);

		await expect(hostPage.getByTestId('multiplayer-reconnect-overlay')).toHaveCount(0, {
			timeout: networkTimeoutMs
		});
		await expect(nextTurnButton).toBeEnabled({ timeout: networkTimeoutMs });
		await expect(playerEditorButton).toBeEnabled({ timeout: networkTimeoutMs });

		await hostContext.close();
		await guestContext.close();
	});

	test('active player reconnects cleanly after disconnecting during a server roll', async ({
		browser
	}) => {
		test.setTimeout(90_000);

		const { hostContext, guestContext, hostPage, guestPage, hostPlayerId, guestPlayerId } =
			await startMultiplayerGameInBrowser(browser, '/?e2e=1&randomDice=1');

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await hostContext.setOffline(true);

		await expect
			.poll(async () => await getExposedRoll(guestPage), { timeout: syncTimeoutMs })
			.not.toBeNull();

		await hostPage.waitForTimeout(3_000);
		await hostContext.setOffline(false);

		await expect
			.poll(
				async () => {
					const hostState = await getExposedState(hostPage);
					const guestState = await getExposedState(guestPage);

					return (
						JSON.stringify(hostState.players.map((player) => player.position)) ===
							JSON.stringify(guestState.players.map((player) => player.position)) &&
						hostState.players[0].position > 0 &&
						hostState.currentTurnPlayerId === guestPlayerId &&
						guestState.currentTurnPlayerId === guestPlayerId
					);
				},
				{ timeout: networkTimeoutMs }
			)
			.toBe(true);

		const syncedHostState = await getExposedState(hostPage);
		expect(syncedHostState.players[0].position).toBeGreaterThan(0);
		expect(syncedHostState.currentTurnPlayerId).toBe(guestPlayerId);
		expect(hostPlayerId).toBeTruthy();

		await hostContext.close();
		await guestContext.close();
	});

	test('offline player catches up after other players advance three turns in a four-player game', async ({
		browser
	}) => {
		test.setTimeout(120_000);

		const { contexts, pages, hostPage, playerIdsByName } = await startMultiplayerGameWithPlayers(
			browser,
			'/?e2e=1&randomDice=1',
			['Host', 'P2', 'P3', 'P4']
		);
		const [hostContext, p2Context, p3Context, p4Context] = contexts;
		const [, p2Page, p3Page, p4Page] = pages;

		await p4Context.setOffline(true);

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(hostPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.P2);

		await p2Page.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(hostPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.P3);

		await p3Page.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(hostPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.P4);

		await p4Context.setOffline(false);

		await expect
			.poll(
				async () => {
					const hostState = await getExposedState(hostPage);
					const p4State = await getExposedState(p4Page);

					return (
						JSON.stringify(hostState.players.map((player) => player.position)) ===
							JSON.stringify(p4State.players.map((player) => player.position)) &&
						hostState.currentTurnPlayerId === playerIdsByName.P4 &&
						p4State.currentTurnPlayerId === playerIdsByName.P4
					);
				},
				{ timeout: networkTimeoutMs }
			)
			.toBe(true);

		const hostStateBeforeP4Turn = await getExposedState(hostPage);
		const p4StateBeforeTurn = await getExposedState(p4Page);
		expect(p4StateBeforeTurn.players.map((player) => player.position)).toEqual(
			hostStateBeforeP4Turn.players.map((player) => player.position)
		);

		await p4Page.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(hostPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.Host);

		await hostContext.close();
		await p2Context.close();
		await p3Context.close();
		await p4Context.close();
	});

	test('rejoin restores a four-player session after other players advance three turns', async ({
		browser
	}) => {
		test.setTimeout(120_000);

		const { contexts, pages, hostPage, code, playerIdsByName } =
			await startMultiplayerGameWithPlayers(browser, '/?e2e=1&randomDice=1', [
				'Host',
				'P2',
				'P3',
				'P4'
			]);
		const [hostContext, p2Context, p3Context, p4Context] = contexts;
		const [, p2Page, p3Page, p4Page] = pages;

		await p4Page.close();

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(hostPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.P2);

		await p2Page.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(hostPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.P3);

		await p3Page.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(hostPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.P4);

		const hostStateBeforeRejoin = await getExposedState(hostPage);
		const rejoinPage = await p4Context.newPage();
		await rejoinPage.goto(`/?e2e=1&randomDice=1&join=${code}`);

		await expect(rejoinPage.getByText('Aikaisempi peli löytyi. Haluatko jatkaa?')).toBeVisible();
		await expect(resumeMultiplayerButton(rejoinPage)).toBeEnabled({ timeout: networkTimeoutMs });
		await resumeMultiplayerButton(rejoinPage).click();
		await expect(rejoinPage.locator('.game')).toBeVisible({ timeout: networkTimeoutMs });

		await expect
			.poll(async () => (await getExposedState(rejoinPage)).currentTurnPlayerId, {
				timeout: networkTimeoutMs
			})
			.toBe(playerIdsByName.P4);

		const rejoinedState = await getExposedState(rejoinPage);
		expect(rejoinedState.players.map((player) => player.position)).toEqual(
			hostStateBeforeRejoin.players.map((player) => player.position)
		);

		await rejoinPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(hostPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.Host);

		await hostContext.close();
		await p2Context.close();
		await p3Context.close();
		await p4Context.close();
	});

	test('tileState syncs across multiplayer players when on a tile', async ({ browser }) => {
		test.setTimeout(90_000);
		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const hostPage = await hostContext.newPage();
		const guestPage = await guestContext.newPage();

		await hostPage.goto('/?e2e=1');
		await guestPage.goto('/?e2e=1');

		await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(hostPage);
		await savePlayerName(hostPage, 'Host');

		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);
		await savePlayerName(guestPage, 'Guest');

		await hostPage.getByRole('button', { name: 'Aloita monen laitteen peli' }).click();

		await hostPage.evaluate(() =>
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.()
		);
		await guestPage.evaluate(() =>
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.()
		);

		await expect(hostPage.locator('.game')).toBeVisible();
		await expect(guestPage.locator('.game')).toBeVisible();

		const initialState = await getExposedState(hostPage);
		const { hostPlayerId } = getHostAndGuestPlayerIds(initialState);

		// Inject tileState without activeTilePosition — no Spinner mounts to override it.
		// This tests the pure tileState sync channel through WebSocket.
		await hostPage.evaluate(
			({ hostId }) => {
				(
					window as Window & { __GB_INJECT_STATE__?: (p: Record<string, unknown>) => void }
				).__GB_INJECT_STATE__?.({
					turnInProgress: true,
					turnOwnerId: hostId,
					tileState: { spin_0_stage: 'waitingForSpin', spin_0_result: 2.5 }
				});
			},
			{ hostId: hostPlayerId }
		);

		// Guest should receive the same tileState via WebSocket sync
		await expect
			.poll(
				async () => {
					const gs = await getExposedState(guestPage);
					return (
						gs.tileState?.['spin_0_stage'] === 'waitingForSpin' &&
						gs.tileState?.['spin_0_result'] === 2.5
					);
				},
				{ timeout: syncTimeoutMs }
			)
			.toBe(true);

		// Update tileState stage to 'spinning'
		await hostPage.evaluate(
			({ hostId }) => {
				(
					window as Window & { __GB_INJECT_STATE__?: (p: Record<string, unknown>) => void }
				).__GB_INJECT_STATE__?.({
					turnInProgress: true,
					turnOwnerId: hostId,
					tileState: { spin_0_stage: 'spinning', spin_0_result: 2.5 }
				});
			},
			{ hostId: hostPlayerId }
		);

		await expect
			.poll(async () => (await getExposedState(guestPage)).tileState?.['spin_0_stage'], {
				timeout: syncTimeoutMs
			})
			.toBe('spinning');

		await hostContext.close();
		await guestContext.close();
	});

	test('guest sees the nested 50/50 spinner when the host updates its stage', async ({
		browser
	}) => {
		test.setTimeout(90_000);
		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const hostPage = await hostContext.newPage();
		const guestPage = await guestContext.newPage();

		await hostPage.goto('/?e2e=1');
		await guestPage.goto('/?e2e=1');

		await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(hostPage);
		await savePlayerName(hostPage, 'Host');

		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);
		await savePlayerName(guestPage, 'Guest');

		await hostPage.getByRole('button', { name: 'Aloita monen laitteen peli' }).click();

		await hostPage.evaluate(() =>
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.()
		);
		await guestPage.evaluate(() =>
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.()
		);

		await expect(hostPage.locator('.game')).toBeVisible();
		await expect(guestPage.locator('.game')).toBeVisible();

		const hostState = await getExposedState(hostPage);
		expect(hostState.players.length).toBeGreaterThanOrEqual(2);
		const { hostPlayerId } = getHostAndGuestPlayerIds(hostState);
		expect(hostPlayerId).toBeTruthy();

		await guestPage.evaluate((playerId) => {
			(
				window as Window & { __GB_INJECT_STATE__?: (p: Record<string, unknown>) => void }
			).__GB_INJECT_STATE__?.({
				currentTurnPlayerId: playerId,
				turnInProgress: true,
				turnOwnerId: playerId,
				phase: 'tile',
				activeTilePosition: 14,
				tileState: {
					spin_0_stage: 'result',
					spin_0_result: 3.25
				}
			});
		}, hostPlayerId!);

		await expect
			.poll(
				async () => {
					const guestState = await getExposedState(guestPage);
					return (
						guestState.currentTurnPlayerId === hostPlayerId &&
						guestState.activeTilePosition === 14 &&
						guestState.tileState?.['spin_0_stage'] === 'result'
					);
				},
				{ timeout: syncTimeoutMs }
			)
			.toBe(true);

		await guestPage.evaluate((playerId) => {
			(
				window as Window & { __GB_INJECT_STATE__?: (p: Record<string, unknown>) => void }
			).__GB_INJECT_STATE__?.({
				currentTurnPlayerId: playerId,
				turnInProgress: true,
				turnOwnerId: playerId,
				phase: 'tile',
				activeTilePosition: 14,
				activeTileSessionId: 1,
				tileState: {
					spin_0_stage: 'result',
					spin_0_result: 3.25,
					spin_1_stage: 'waitingForSpin',
					spin_1_result: 0.5
				}
			});
		}, hostPlayerId!);

		await expect
			.poll(
				async () =>
					await guestPage.evaluate(
						() => document.querySelectorAll('img[alt="Raju Osoitin"]').length
					),
				{
					timeout: 20_000
				}
			)
			.toBe(2);

		await hostContext.close();
		await guestContext.close();
	});

	test('multiplayer Raju wheel intro resolves on both screens without getting stuck', async ({
		browser
	}) => {
		test.setTimeout(90_000);

		const hostContext = await browser.newContext();
		const guestContext = await browser.newContext();
		const hostPage = await hostContext.newPage();
		const guestPage = await guestContext.newPage();

		await hostPage.goto('/?e2e=1&playTiles=1');
		await guestPage.goto('/?e2e=1&playTiles=1');

		await hostPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await hostPage.getByRole('button', { name: 'Hostaa peli' }).click();
		const code = await createLobbyAndReadCode(hostPage);
		await savePlayerName(hostPage, 'Host');

		await guestPage.getByRole('button', { name: 'Monen laitteen peli (Beta)' }).click();
		await guestPage.getByRole('button', { name: 'Liity peliin' }).click();
		await joinLobbyWithCode(guestPage, code);
		await savePlayerName(guestPage, 'Guest');

		await hostPage.getByRole('button', { name: 'Aloita monen laitteen peli' }).click();

		await hostPage.evaluate(() =>
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.()
		);
		await guestPage.evaluate(() =>
			(window as Window & { __GB_ENTER_GAME__?: () => void }).__GB_ENTER_GAME__?.()
		);

		await expect(hostPage.locator('.game')).toBeVisible();
		await expect(guestPage.locator('.game')).toBeVisible();

		const hostState = await getExposedState(hostPage);
		const { hostPlayerId } = getHostAndGuestPlayerIds(hostState);
		expect(hostPlayerId).toBeTruthy();

		await hostPage.evaluate((playerId) => {
			(
				window as Window & { __GB_INJECT_STATE__?: (p: Record<string, unknown>) => void }
			).__GB_INJECT_STATE__?.({
				currentTurnPlayerId: playerId,
				turnInProgress: true,
				turnOwnerId: playerId,
				phase: 'tile',
				activeTilePosition: 14,
				activeTileTrigger: 'landing',
				activeTileSessionId: 1,
				tileState: null
			});
		}, hostPlayerId!);

		await expect
			.poll(
				async () => {
					const hostSnapshot = await hostPage.evaluate(() => ({
						sessionId: (window as Window & { __GB_STATE__?: ExposedGameState }).__GB_STATE__
							?.activeTileSessionId,
						trigger: (window as Window & { __GB_STATE__?: ExposedGameState }).__GB_STATE__
							?.activeTileTrigger,
						stage: (window as Window & { __GB_STATE__?: ExposedGameState }).__GB_STATE__
							?.tileState?.['spin_0_stage']
					}));
					const guestSnapshot = await guestPage.evaluate(() => ({
						sessionId: (window as Window & { __GB_STATE__?: ExposedGameState }).__GB_STATE__
							?.activeTileSessionId,
						trigger: (window as Window & { __GB_STATE__?: ExposedGameState }).__GB_STATE__
							?.activeTileTrigger,
						stage: (window as Window & { __GB_STATE__?: ExposedGameState }).__GB_STATE__
							?.tileState?.['spin_0_stage']
					}));

					return { hostSnapshot, guestSnapshot };
				},
				{ timeout: 35_000 }
			)
			.toEqual({
				hostSnapshot: {
					sessionId: 1,
					trigger: 'landing',
					stage: 'waitingForSpin'
				},
				guestSnapshot: {
					sessionId: 1,
					trigger: 'landing',
					stage: 'waitingForSpin'
				}
			});

		await expect(
			hostPage.getByRole('button', { name: 'Pyöräytä pyörää', exact: true })
		).toBeVisible();
		await expect(
			guestPage.getByRole('button', { name: 'Pyöräytä pyörää', exact: true })
		).toBeVisible();

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});

		await expect
			.poll(async () => (await getExposedState(guestPage)).tileState?.['spin_0_stage'], {
				timeout: syncTimeoutMs
			})
			.toBe('spinning');

		await hostContext.close();
		await guestContext.close();
	});

	test('Raju intro video stays visible and topmost during the intro', async ({ page }) => {
		test.setTimeout(45_000);

		await startSingleDeviceGame(page, '/?e2e=1&playTiles=1');

		const state = await getExposedState(page);
		const playerId = state.players[0]?.id;
		expect(playerId).toBeTruthy();

		await injectGameState(page, {
			currentTurnPlayerId: playerId,
			turnInProgress: true,
			turnOwnerId: playerId,
			phase: 'tile',
			activeTilePosition: 14,
			activeTileTrigger: 'landing',
			activeTileSessionId: 1,
			tileState: null
		});

		const introStage = page.getByTestId('spinner-stage');
		const introContainer = page.getByTestId('spinner-intro');
		const introVideo = page.getByTestId('spinner-intro-video');

		await expect(introStage).toBeVisible({ timeout: 12_000 });
		await expect(introContainer).toBeVisible({ timeout: 12_000 });
		await expect(introVideo).toBeVisible({ timeout: 12_000 });
		// The wheel must not show before the video starts.
		await expect(introVideo).not.toHaveAttribute('poster');
		await expect(introContainer).toHaveCSS('background-image', 'none');
		await expect(page.getByTestId('spinner-wheel')).toHaveCount(0);
		await expect.poll(async () => await introVideo.evaluate((node) => node.muted)).toBe(false);
		await expect.poll(async () => await introVideo.evaluate((node) => node.volume)).toBe(1);
		await expect
			.poll(async () => await introVideo.evaluate((node) => node.currentSrc.includes('rajupyora')))
			.toBe(true);
		await expect
			.poll(async () => {
				return await introVideo.evaluate((node) => {
					const rect = node.getBoundingClientRect();
					const centerX = rect.left + rect.width / 2;
					const centerY = rect.top + rect.height / 2;
					const topElement = document.elementFromPoint(centerX, centerY);

					return {
						width: rect.width,
						height: rect.height,
						topElementTag: topElement?.tagName ?? null,
						videoContainsTopElement: topElement ? node.contains(topElement) : false,
						topElementContainsVideo: topElement ? topElement.contains(node) : false
					};
				});
			})
			.toMatchObject({
				topElementTag: 'VIDEO',
				videoContainsTopElement: true,
				topElementContainsVideo: true
			});
	});

	test('Raju wheel ticks and flicks the pointer while it spins past options', async ({ page }) => {
		test.setTimeout(60_000);

		await page.addInitScript(() => {
			const target = window as Window & { __TICKS__?: number };
			target.__TICKS__ = 0;
			const start = AudioBufferSourceNode.prototype.start;
			AudioBufferSourceNode.prototype.start = function (...args) {
				target.__TICKS__!++;
				return start.apply(this, args);
			};
		});
		await startSingleDeviceGame(page, '/?e2e=1&playTiles=1');

		const playerId = (await getExposedState(page)).players[0]?.id;
		await injectGameState(page, {
			currentTurnPlayerId: playerId,
			turnInProgress: true,
			turnOwnerId: playerId,
			phase: 'tile',
			activeTilePosition: 14,
			activeTileTrigger: 'landing',
			activeTileSessionId: 1,
			tileState: { spin_0_stage: 'waitingForSpin', spin_0_result: 4.5 }
		});

		const pointer = page.getByTestId('spinner-pointer');
		const getPointerAngle = () =>
			pointer.evaluate((node) => Math.abs(parseFloat(getComputedStyle(node).rotate) || 0));
		const getTicks = () =>
			page.evaluate(() => (window as Window & { __TICKS__?: number }).__TICKS__!);

		await expect(pointer).toBeVisible();
		expect(await getPointerAngle()).toBe(0);
		expect(await getTicks()).toBe(0);

		await page.getByRole('button', { name: 'Pyöräytä pyörää', exact: true }).click();
		await expect.poll(getPointerAngle, { intervals: [50] }).toBeGreaterThan(5);

		await expect
			.poll(async () => (await getExposedState(page)).tileState?.['spin_0_stage'], {
				timeout: 25_000
			})
			.toBe('result');
		await expect.poll(getPointerAngle).toBe(0);
		// 6 full turns of 12 options plus 4 more; slow test machines may skip a few between frames.
		const ticks = await getTicks();
		expect(ticks).toBeGreaterThan(20);
		expect(ticks).toBeLessThanOrEqual(77);
	});

	test('multiplayer dice rollback clears stale rolling state after moving onto a new tile', async ({
		browser
	}) => {
		test.setTimeout(90_000);

		const { hostContext, guestContext, hostPage, guestPage, hostPlayerId } =
			await startMultiplayerGameInBrowser(browser, '/?e2e=1&playTiles=1');

		const currentState = await getExposedState(hostPage);

		await injectGameState(hostPage, {
			players: currentState.players.map((player, index) =>
				index === 0 ? { ...player, position: 13 } : player
			),
			currentTurnPlayerId: hostPlayerId,
			turnInProgress: true,
			turnOwnerId: hostPlayerId,
			phase: 'tile',
			activeTilePosition: 13,
			activeTileTrigger: 'landing',
			activeTileSessionId: 1,
			diceValue: null,
			tileState: { dice_stage: 'waitingForRoll', dice_rolls: [3] }
		});

		await expect(hostPage.getByRole('button', { name: 'Heitä noppaa', exact: true })).toBeVisible();
		await hostPage.evaluate(() => {
			(window as Window & { __GB_TILE_ACTION__?: () => void }).__GB_TILE_ACTION__?.();
		});

		await expect
			.poll(
				async () => {
					const hostState = await getExposedState(hostPage);
					const guestState = await getExposedState(guestPage);

					return {
						host: {
							position: hostState.players[0]?.position,
							activeTilePosition: hostState.activeTilePosition,
							sessionId: hostState.activeTileSessionId,
							button: await hostPage.getByRole('button', { name: 'Sulje' }).isVisible()
						},
						guest: {
							position: guestState.players[0]?.position,
							activeTilePosition: guestState.activeTilePosition,
							sessionId: guestState.activeTileSessionId,
							button: await guestPage.getByRole('button', { name: 'Sulje' }).isVisible()
						}
					};
				},
				{ timeout: 15_000 }
			)
			.toEqual({
				host: { position: 10, activeTilePosition: 10, sessionId: 2, button: true },
				guest: { position: 10, activeTilePosition: 10, sessionId: 2, button: true }
			});

		await expect(hostPage.getByRole('button', { name: 'Pyöritetään..', exact: true })).toHaveCount(
			0
		);
		await expect(guestPage.getByRole('button', { name: 'Pyöritetään..', exact: true })).toHaveCount(
			0
		);

		await hostContext.close();
		await guestContext.close();
	});

	test('multiplayer 35-back tile does not keep stale rolling actions after movement', async ({
		browser
	}) => {
		test.setTimeout(90_000);

		const { hostContext, guestContext, hostPage, guestPage, hostPlayerId } =
			await startMultiplayerGameInBrowser(browser, '/?e2e=1&playTiles=1');

		const currentState = await getExposedState(hostPage);

		await injectGameState(hostPage, {
			players: currentState.players.map((player, index) =>
				index === 0 ? { ...player, position: 53 } : player
			),
			currentTurnPlayerId: hostPlayerId,
			turnInProgress: true,
			turnOwnerId: hostPlayerId,
			phase: 'tile',
			activeTilePosition: 53,
			activeTileTrigger: 'landing',
			activeTileSessionId: 5,
			diceValue: null,
			tileState: { dice_stage: 'waitingForRoll', dice_rolls: [6, 6] }
		});

		await expect(hostPage.getByRole('button', { name: 'Heitä noppaa', exact: true })).toBeVisible();
		await hostPage.evaluate(() => {
			(window as Window & { __GB_TILE_ACTION__?: () => void }).__GB_TILE_ACTION__?.();
		});

		await expect
			.poll(
				async () => {
					const hostState = await getExposedState(hostPage);
					const guestState = await getExposedState(guestPage);

					return {
						host: {
							position: hostState.players[0]?.position,
							activeTilePosition: hostState.activeTilePosition,
							sessionId: hostState.activeTileSessionId
						},
						guest: {
							position: guestState.players[0]?.position,
							activeTilePosition: guestState.activeTilePosition,
							sessionId: guestState.activeTileSessionId
						}
					};
				},
				{ timeout: 15_000 }
			)
			.toEqual({
				host: { position: 18, activeTilePosition: 18, sessionId: 6 },
				guest: { position: 18, activeTilePosition: 18, sessionId: 6 }
			});

		await expect(hostPage.getByRole('button', { name: 'Sulje', exact: true })).toBeVisible();
		await expect(guestPage.getByRole('button', { name: 'Sulje', exact: true })).toBeVisible();
		await expect(hostPage.getByRole('button', { name: 'Pyöritetään..', exact: true })).toHaveCount(
			0
		);
		await expect(guestPage.getByRole('button', { name: 'Pyöritetään..', exact: true })).toHaveCount(
			0
		);

		await hostContext.close();
		await guestContext.close();
	});

	test('multiplayer six-to-win failure clears rolling state and leaves the tile closable', async ({
		browser
	}) => {
		test.setTimeout(90_000);

		const { hostContext, guestContext, hostPage, guestPage, hostPlayerId, guestPlayerId } =
			await startMultiplayerGameInBrowser(browser, '/?e2e=1&playTiles=1');

		const currentState = await getExposedState(hostPage);

		await injectGameState(hostPage, {
			players: currentState.players.map((player, index) =>
				index === 0 ? { ...player, position: 54 } : player
			),
			currentTurnPlayerId: hostPlayerId,
			turnInProgress: true,
			turnOwnerId: hostPlayerId,
			phase: 'tile',
			activeTilePosition: 54,
			activeTileTrigger: 'landing',
			activeTileSessionId: 9,
			diceValue: null,
			tileState: { dice_stage: 'waitingForRoll', dice_rolls: [5] }
		});

		await expect(hostPage.getByRole('button', { name: 'Heitä noppaa', exact: true })).toBeVisible();
		await hostPage.evaluate(() => {
			(window as Window & { __GB_TILE_ACTION__?: () => void }).__GB_TILE_ACTION__?.();
		});

		await expect
			.poll(
				async () => {
					const hostState = await getExposedState(hostPage);
					const guestState = await getExposedState(guestPage);

					return {
						host: {
							position: hostState.players[0]?.position,
							activeTilePosition: hostState.activeTilePosition,
							sessionId: hostState.activeTileSessionId,
							stage: hostState.tileState?.['dice_stage']
						},
						guest: {
							position: guestState.players[0]?.position,
							activeTilePosition: guestState.activeTilePosition,
							sessionId: guestState.activeTileSessionId,
							stage: guestState.tileState?.['dice_stage']
						}
					};
				},
				{ timeout: 15_000 }
			)
			.toEqual({
				host: { position: 53, activeTilePosition: 54, sessionId: 9, stage: 'resolved' },
				guest: { position: 53, activeTilePosition: 54, sessionId: 9, stage: 'resolved' }
			});

		await expect(hostPage.getByRole('button', { name: 'Sulje', exact: true })).toBeVisible();
		await expect(guestPage.getByRole('button', { name: 'Sulje', exact: true })).toBeVisible();
		await expect(hostPage.getByRole('button', { name: 'Pyöritetään..', exact: true })).toHaveCount(
			0
		);
		await expect(guestPage.getByRole('button', { name: 'Pyöritetään..', exact: true })).toHaveCount(
			0
		);

		await hostPage.getByRole('button', { name: 'Sulje', exact: true }).click();

		await expect
			.poll(
				async () => {
					const hostState = await getExposedState(hostPage);
					const guestState = await getExposedState(guestPage);

					return {
						host: {
							currentTurnPlayerId: hostState.currentTurnPlayerId,
							activeTilePosition: hostState.activeTilePosition,
							phase: hostState.phase
						},
						guest: {
							currentTurnPlayerId: guestState.currentTurnPlayerId,
							activeTilePosition: guestState.activeTilePosition,
							phase: guestState.phase
						}
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				host: { currentTurnPlayerId: guestPlayerId, activeTilePosition: null, phase: 'idle' },
				guest: { currentTurnPlayerId: guestPlayerId, activeTilePosition: null, phase: 'idle' }
			});

		await hostContext.close();
		await guestContext.close();
	});

	test('single-device editor passes the turn on and keeps tokens in place after removals', async ({
		page
	}) => {
		await page.goto('/?e2e=1');
		await page.getByLabel('Nimi').nth(0).fill('Alpha');
		await page.getByLabel('Nimi').nth(1).fill('Beta');
		await page.getByRole('button', { name: 'Lisää pelaaja' }).click();
		await page.getByLabel('Nimi').nth(2).fill('Gamma');
		await page.getByRole('button', { name: 'Aloita peli' }).click();
		await expect(page.locator('.game')).toBeVisible({ timeout: 15_000 });

		await page.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(page)).players.map((player) => player.position), {
				timeout: syncTimeoutMs
			})
			.toEqual([6, 0, 0]);

		const initialState = await getExposedState(page);
		const [alphaId, betaId, gammaId] = initialState.players.map((player) => player.id!);
		expect(initialState.currentTurnPlayerId).toBe(betaId);

		const tokenOf = (playerId: string) =>
			page.locator(`[data-testid="player-token"][data-player-id="${playerId}"]`);
		const readToken = async (playerId: string) => {
			const token = tokenOf(playerId);
			return {
				left: await token.evaluate((element) => (element as HTMLElement).style.left),
				bottom: await token.evaluate((element) => (element as HTMLElement).style.bottom),
				color: await token.evaluate(
					(element) => (element.firstElementChild as HTMLElement).style.backgroundColor
				)
			};
		};
		const alphaBefore = await readToken(alphaId);
		const gammaBefore = await readToken(gammaId);

		// Remove Beta, whose turn it is: the turn must pass to Gamma, not to a missing player.
		await page.locator('button').filter({ hasText: 'Muokkaa pelaajia' }).last().click();
		await expect(page.getByRole('dialog')).toBeVisible();
		await page.getByRole('dialog').getByRole('button', { name: 'Poista' }).nth(1).click();
		await page.getByRole('button', { name: 'Tallenna' }).click();
		await expect(page.getByRole('dialog')).toHaveCount(0);

		await expect
			.poll(
				async () => {
					const state = await getExposedState(page);
					return {
						players: state.players.map((player) => `${player.name}@${player.position}`),
						currentTurnPlayerId: state.currentTurnPlayerId
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({ players: ['Alpha@6', 'Gamma@0'], currentTurnPlayerId: gammaId });
		await expect(page.getByText('Pelaajan Gamma vuoro!')).toBeVisible();
		await expect(page.locator('[data-testid="player-token"]')).toHaveCount(2);
		expect(await readToken(alphaId)).toEqual(alphaBefore);
		expect(await readToken(gammaId)).toEqual(gammaBefore);

		await page.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(
				async () => {
					const state = await getExposedState(page);
					return {
						players: state.players.map((player) => `${player.name}@${player.position}`),
						currentTurnPlayerId: state.currentTurnPlayerId
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({ players: ['Alpha@6', 'Gamma@6'], currentTurnPlayerId: alphaId });
	});

	test('multiplayer removal passes the turn on and the editor shows live positions', async ({
		browser
	}) => {
		const { contexts, pages, hostPage, playerIdsByName } = await startMultiplayerGameWithPlayers(
			browser,
			'/?e2e=1',
			['Anna', 'Bert', 'Cara', 'Dan']
		);
		const [, bertPage, caraPage, danPage] = pages;

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(bertPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.Bert);
		await bertPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(hostPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.Cara);

		await hostPage.locator('button').filter({ hasText: 'Muokkaa pelaajia' }).last().click();
		const hostDialog = hostPage.getByRole('dialog');
		await expect(hostDialog.locator('li').filter({ hasText: 'Anna' })).toContainText('Ruutu 6');
		await expect(hostDialog.locator('li').filter({ hasText: 'Bert' })).toContainText('Ruutu 6');
		await expect(hostDialog.locator('li').filter({ hasText: 'Dan' })).toContainText('Ruutu 0');

		// Remove Cara while it is her turn: Dan plays next, not Anna.
		await hostDialog
			.locator('li')
			.filter({ hasText: 'Cara' })
			.getByRole('button', { name: 'Poista' })
			.click();
		await expect(hostDialog.locator('li')).toHaveCount(3);
		await hostPage.keyboard.press('Escape');

		for (const page of [hostPage, bertPage, danPage]) {
			await expect
				.poll(
					async () => {
						const state = await getExposedState(page);
						return {
							players: state.players.map((player) => `${player.name}@${player.position}`),
							currentTurnPlayerId: state.currentTurnPlayerId
						};
					},
					{ timeout: syncTimeoutMs }
				)
				.toEqual({
					players: ['Anna@6', 'Bert@6', 'Dan@0'],
					currentTurnPlayerId: playerIdsByName.Dan
				});
		}
		await expect(caraPage.locator('.game')).toHaveCount(0);
		await expect(danPage.locator('[data-testid="player-token"]')).toHaveCount(3);

		await danPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(
				async () => {
					const state = await getExposedState(hostPage);
					return {
						players: state.players.map((player) => `${player.name}@${player.position}`),
						currentTurnPlayerId: state.currentTurnPlayerId
					};
				},
				{ timeout: syncTimeoutMs }
			)
			.toEqual({
				players: ['Anna@6', 'Bert@6', 'Dan@6'],
				currentTurnPlayerId: playerIdsByName.Anna
			});

		await Promise.all(contexts.map((context) => context.close()));
	});

	test('a delayed state update does not undo a removal or a late join', async ({ browser }) => {
		const { contexts, pages, hostPage, code, playerIdsByName } =
			await startMultiplayerGameWithPlayers(browser, '/?e2e=1', ['Anna', 'Bert', 'Cara']);
		const [, bertPage] = pages;

		await hostPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
		await expect
			.poll(async () => (await getExposedState(bertPage)).currentTurnPlayerId, {
				timeout: syncTimeoutMs
			})
			.toBe(playerIdsByName.Bert);

		// Hold back Bert's socket messages so his turn reaches the server only after the host
		// has removed Cara and a new player has joined.
		await bertPage.evaluate(() => {
			const send = WebSocket.prototype.send;
			WebSocket.prototype.send = function (data) {
				window.setTimeout(() => send.call(this, data), 1500);
			};
		});
		await bertPage.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});

		const removeResponse = await fetch(`${backendBaseUrl}/api/lobbies/${code}/player/remove`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ actorId: playerIdsByName.Anna, targetPlayerId: playerIdsByName.Cara })
		});
		expect(removeResponse.ok).toBe(true);
		const joinResponse = await fetch(`${backendBaseUrl}/api/lobbies/${code}/join`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ name: 'Eve', image: 'default' })
		});
		expect(joinResponse.ok).toBe(true);
		const { playerId: eveId } = (await joinResponse.json()) as { playerId: string };

		for (const page of [hostPage, bertPage]) {
			await expect
				.poll(
					async () => {
						const state = await getExposedState(page);
						return {
							players: state.players.map((player) => `${player.name}@${player.position}`),
							currentTurnPlayerId: state.currentTurnPlayerId
						};
					},
					{ timeout: syncTimeoutMs }
				)
				.toEqual({ players: ['Anna@6', 'Bert@6', 'Eve@3'], currentTurnPlayerId: eveId });
		}

		const lobbyResponse = await fetch(`${backendBaseUrl}/api/lobbies/${code}`);
		const { lobby } = (await lobbyResponse.json()) as {
			lobby: { players: { name: string; position: number }[] };
		};
		expect(lobby.players.map((player) => `${player.name}@${player.position}`)).toEqual([
			'Anna@6',
			'Bert@6',
			'Eve@3'
		]);

		await Promise.all(contexts.map((context) => context.close()));
	});
});

test.describe('board zoom', () => {
	const zoomUrl = '/?e2e=1&playTiles=1&boardZoom=1';

	function readBoardScale(page: Page): Promise<number> {
		return page
			.getByTestId('board-camera')
			.evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).a);
	}

	async function playTurn(page: Page) {
		await page.evaluate(() => {
			(window as Window & { __GB_NEXT__?: () => void }).__GB_NEXT__?.();
		});
	}

	/** Records the largest zoom and whether a tile was ever shown while the board was zoomed in. */
	async function recordZoom(page: Page) {
		await page.evaluate(() => {
			const target = window as Window & { __ZOOM__?: { max: number; tileDuringWalk: boolean } };
			const record = (target.__ZOOM__ = { max: 1, tileDuringWalk: false });
			const camera = document.querySelector('[data-testid="board-camera"]')!;
			const sample = () => {
				const scale = new DOMMatrix(getComputedStyle(camera).transform).a;
				const time = Number(camera.getAnimations()[0]?.currentTime ?? 0);
				record.max = Math.max(record.max, scale);
				if (time > 0 && time < 1800 && document.querySelector('.backdrop')) {
					record.tileDuringWalk = true;
				}
				requestAnimationFrame(sample);
			};
			sample();
		});
	}

	function readRecord(page: Page) {
		return page.evaluate(
			() => (window as Window & { __ZOOM__?: { max: number; tileDuringWalk: boolean } }).__ZOOM__!
		);
	}

	test.use({ viewport: { width: 390, height: 664 } });

	test('zooms in on the moving player before showing the tile', async ({ page }) => {
		await startSingleDeviceGame(page, zoomUrl);
		await recordZoom(page);
		await playTurn(page);

		await expect(page.getByText('Juo 2 huikkaa!')).toBeVisible({ timeout: syncTimeoutMs });
		await expect.poll(() => readBoardScale(page)).toBe(1);
		const { max, tileDuringWalk } = await readRecord(page);
		expect(max).toBeGreaterThan(2);
		expect(tileDuringWalk).toBe(false);

		await page.getByRole('button', { name: 'Sulje' }).click();
		await expect(page.getByText('Pelaajan Beta vuoro!')).toBeVisible();
	});

	test('can be turned off in the settings and stays off after a reload', async ({ page }) => {
		await page.goto(zoomUrl);
		const zoomSwitch = page.getByRole('switch', { name: 'Zoomaus pelaajan liikkuessa' });
		await page.getByTestId('settings-button').click();
		await expect(zoomSwitch).toBeChecked();
		await zoomSwitch.click();
		await expect(zoomSwitch).not.toBeChecked();

		await startSingleDeviceGame(page, zoomUrl);
		await page.getByTestId('settings-button').click();
		await expect(zoomSwitch).not.toBeChecked();
		await page.keyboard.press('Escape');
		await expect(page.getByRole('dialog')).toHaveCount(0);

		await recordZoom(page);
		await playTurn(page);
		await expect(page.getByText('Juo 2 huikkaa!')).toBeVisible({ timeout: syncTimeoutMs });
		await page.waitForTimeout(800);
		expect((await readRecord(page)).max).toBe(1);
	});

	test('is off by default when the device asks for reduced motion', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto(zoomUrl);
		await page.getByTestId('settings-button').click();
		await expect(page.getByRole('switch')).not.toBeChecked();
	});

	test('pressing space in the settings does not play a turn', async ({ page }) => {
		await startSingleDeviceGame(page, zoomUrl);
		await page.getByTestId('settings-button').click();
		const zoomSwitch = page.getByRole('switch');
		await zoomSwitch.focus();
		await page.keyboard.press('Space');
		await expect(zoomSwitch).not.toBeChecked();
		expect((await getExposedState(page)).phase).toBe('idle');
	});

	test('zooms on every device in a multiplayer game', async ({ browser }) => {
		const { hostContext, guestContext, hostPage, guestPage } = await startMultiplayerGameInBrowser(
			browser,
			zoomUrl
		);
		await Promise.all([recordZoom(hostPage), recordZoom(guestPage)]);
		await playTurn(hostPage);

		for (const page of [hostPage, guestPage]) {
			await expect(page.getByText('Juo 2 huikkaa!')).toBeVisible({ timeout: syncTimeoutMs });
			const { max, tileDuringWalk } = await readRecord(page);
			expect(max).toBeGreaterThan(2);
			expect(tileDuringWalk).toBe(false);
		}

		await hostContext.close();
		await guestContext.close();
	});
});
