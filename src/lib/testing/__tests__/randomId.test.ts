import assert from 'node:assert/strict';
import test from 'node:test';
import { randomId } from '../../helpers/randomId';

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('randomId returns a UUID when crypto.randomUUID exists', () => {
	assert.match(randomId(), uuidV4);
});

test('randomId returns unique UUIDs without crypto.randomUUID (plain http)', () => {
	const insecureCrypto = {
		getRandomValues: crypto.getRandomValues.bind(crypto) as Crypto['getRandomValues']
	};
	const ids = Array.from({ length: 200 }, () => randomId(insecureCrypto));
	for (const id of ids) assert.match(id, uuidV4);
	assert.equal(new Set(ids).size, ids.length);
});
