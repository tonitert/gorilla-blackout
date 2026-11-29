import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { productionBackendUrl, resolveBackendUrl } from '../backendUrl';

describe('resolveBackendUrl', () => {
	it('uses the same origin on the dev server so Vite can proxy to the local backend', () => {
		assert.equal(resolveBackendUrl({ DEV: true }), '');
	});

	it('uses the hosted backend in production builds', () => {
		assert.equal(resolveBackendUrl({ DEV: false }), productionBackendUrl);
		assert.equal(resolveBackendUrl({}), productionBackendUrl);
	});

	it('prefers an explicitly configured backend in any mode', () => {
		assert.equal(
			resolveBackendUrl({ DEV: true, VITE_PUBLIC_BACKEND_URL: 'http://localhost:3101' }),
			'http://localhost:3101'
		);
		assert.equal(
			resolveBackendUrl({ DEV: false, VITE_PUBLIC_BACKEND_URL: 'https://example.test/' }),
			'https://example.test'
		);
		assert.equal(
			resolveBackendUrl({ PUBLIC_BACKEND_URL: 'https://legacy.test' }),
			'https://legacy.test'
		);
	});

	it('ignores an empty configured value', () => {
		assert.equal(resolveBackendUrl({ DEV: true, VITE_PUBLIC_BACKEND_URL: '' }), '');
	});
});
