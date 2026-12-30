import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { parseSettings } from '../storedSettings';

describe('parseSettings', () => {
	it('uses the defaults when nothing valid is stored', () => {
		for (const stored of [null, '', '{broken', 'null', '{}', '{"boardZoom":"no"}']) {
			assert.deepEqual(parseSettings(stored, { boardZoom: true }), { boardZoom: true });
			assert.deepEqual(parseSettings(stored, { boardZoom: false }), { boardZoom: false });
		}
	});

	it('prefers the stored choice over the default', () => {
		assert.deepEqual(parseSettings('{"boardZoom":false}', { boardZoom: true }), {
			boardZoom: false
		});
		assert.deepEqual(parseSettings('{"boardZoom":true}', { boardZoom: false }), {
			boardZoom: true
		});
	});
});
