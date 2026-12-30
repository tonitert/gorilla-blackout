import { expect, test, type Page } from '@playwright/test';

type TestWindow = Window & { __GB_STATE__?: { phase: string }; __GB_CANCELS__?: number };

const smallPhone = { width: 320, height: 568 };

async function startGame(page: Page) {
	await page.goto('/?e2e=1&playTiles=1');
	// Set on mount: before that, the start button would submit the form natively.
	await page.waitForFunction(() => (window as TestWindow).__GB_STATE__ !== undefined);
	await page.getByLabel('Nimi').nth(0).fill('Alpha');
	await page.getByLabel('Nimi').nth(1).fill('Beta');
	await page.getByRole('button', { name: 'Aloita peli' }).click();
	await expect(page.locator('.game')).toBeVisible({ timeout: 15_000 });
}

const getPhase = (page: Page) =>
	page.evaluate(() => (window as TestWindow).__GB_STATE__?.phase ?? null);

const getRootOverflow = (page: Page) =>
	page.evaluate(() => getComputedStyle(document.documentElement).overflowY);

test.describe('phone', () => {
	test.use({ viewport: smallPhone, isMobile: true, hasTouch: true });

	test('the page is locked only while in game and a tap advances the turn', async ({ page }) => {
		await page.goto('/?e2e=1');
		await expect(page.getByRole('button', { name: 'Aloita peli' })).toBeVisible();
		expect(await getRootOverflow(page)).toBe('visible');

		await startGame(page);
		expect(await getRootOverflow(page)).toBe('hidden');

		const touchActions = await page
			.locator('.game-screen')
			.evaluate((screen) => [
				...new Set(
					[screen, ...screen.querySelectorAll('*')].map((el) => getComputedStyle(el).touchAction)
				)
			]);
		expect(touchActions).toEqual(['pinch-zoom']);

		expect(await getPhase(page)).toBe('idle');
		await page.locator('.game').tap();
		await expect.poll(() => getPhase(page)).not.toBe('idle');
	});

	test('a game starts over plain http, where crypto.randomUUID is missing', async ({ page }) => {
		await page.addInitScript(() => {
			Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined });
		});
		await startGame(page);
		expect(await getPhase(page)).toBe('idle');
	});

	test('the game buttons fit on a small phone', async ({ page }) => {
		await startGame(page);
		for (const name of ['Seuraava vuoro', 'Muokkaa pelaajia']) {
			await expect(page.getByRole('button', { name }).last()).toBeInViewport({ ratio: 1 });
		}
		const { scrollWidth, scrollHeight } = await page.evaluate(() => ({
			scrollWidth: document.documentElement.scrollWidth,
			scrollHeight: document.documentElement.scrollHeight
		}));
		expect(scrollWidth).toBeLessThanOrEqual(smallPhone.width);
		expect(scrollHeight).toBeLessThanOrEqual(smallPhone.height);
	});

	test('the player editor still scrolls while the page is locked', async ({ page }) => {
		await page.setViewportSize({ width: 320, height: 320 });
		await startGame(page);
		await page.getByRole('button', { name: 'Muokkaa pelaajia' }).last().tap();
		const dialog = page.getByRole('dialog');
		await expect(dialog).toBeVisible();
		const result = await dialog.evaluate((el) => {
			el.scrollTop = 50;
			const style = getComputedStyle(el);
			return { top: el.scrollTop, overflow: style.overflowY, touchAction: style.touchAction };
		});
		expect(result).toEqual({ top: 50, overflow: 'auto', touchAction: 'auto' });
	});

	test('a tap with a drifting finger is not taken over by scrolling', async ({
		page,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'Real touch drags need the Chrome DevTools Protocol');
		await startGame(page);
		await page.evaluate(() => {
			const target = window as TestWindow;
			target.__GB_CANCELS__ = 0;
			window.addEventListener('pointercancel', () => target.__GB_CANCELS__!++);
		});
		const cdp = await page.context().newCDPSession(page);
		const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
			cdp.send('Input.dispatchTouchEvent', {
				type,
				touchPoints: y === undefined ? [] : [{ x: 160, y }]
			});
		await touch('touchStart', 260);
		for (const y of [250, 235, 215, 190]) await touch('touchMove', y);
		await touch('touchEnd');
		expect(await page.evaluate(() => (window as TestWindow).__GB_CANCELS__)).toBe(0);
		expect(await page.evaluate(() => window.scrollY)).toBe(0);
	});
});

test.describe('scrolling input', () => {
	// Mobile WebKit has no wheel support in Playwright, so use a desktop page of the same size.
	test.use({ viewport: smallPhone, isMobile: false, hasTouch: false });

	test('the game page does not move', async ({ page }) => {
		await startGame(page);
		await page.mouse.move(160, 260);
		await page.mouse.wheel(200, 200);
		await page.waitForTimeout(500);
		expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
	});
});
