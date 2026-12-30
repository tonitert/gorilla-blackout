import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { opensTile, selectActiveTileView } from '../../components/game/tiles/tileVariant';

describe('getActiveTileView', () => {
	it('returns the landing variant by default', () => {
		const tile = selectActiveTileView(
			{
				message: 'Nopanheitto takaisin!',
				customElement: (() => null) as never,
				moveStartMessage: 'ignored'
			},
			'landing'
		);

		assert.equal(tile?.message, 'Nopanheitto takaisin!');
		assert.ok(tile?.element);
	});

	it('returns the move-start variant when a tile defines one', () => {
		const tile = selectActiveTileView(
			{
				message: 'landing',
				moveStartMessage:
					'Heitä kahta noppaa. Kun silmälukujen summa on 11 tai 12, liiku 35 taakse!',
				moveStartElement: (() => null) as never
			},
			'moveStart'
		);

		assert.equal(
			tile?.message,
			'Heitä kahta noppaa. Kun silmälukujen summa on 11 tai 12, liiku 35 taakse!'
		);
		assert.ok(tile?.element);
	});

	it('resolves translated message getters when selecting a tile', () => {
		let locale = 'fi';
		const source = {
			message: () => (locale === 'fi' ? 'Ota shotti!' : 'Take a shot!'),
			customElement: (() => null) as never
		};

		assert.equal(selectActiveTileView(source, 'landing').message, 'Ota shotti!');

		locale = 'en';
		assert.equal(selectActiveTileView(source, 'landing').message, 'Take a shot!');
	});

	it('falls back to the landing variant when no move-start variant exists', () => {
		const tile = selectActiveTileView(
			{
				message: 'Nopanheitto takaisin!',
				customElement: (() => null) as never
			},
			'moveStart'
		);

		assert.equal(tile?.message, 'Nopanheitto takaisin!');
		assert.ok(tile?.element);
	});
});

describe('opensTile', () => {
	it('opens a normal tile on landing', () => {
		assert.equal(opensTile({}, 'landing'), true);
	});

	it('keeps a next-turn tile closed on landing and opens it when the next turn starts', () => {
		assert.equal(opensTile({ activatesNextTurn: true }, 'landing'), false);
		assert.equal(opensTile({ activatesNextTurn: true }, 'moveStart'), true);
	});

	it('opens nothing outside the board', () => {
		assert.equal(opensTile(undefined, 'landing'), false);
	});
});
