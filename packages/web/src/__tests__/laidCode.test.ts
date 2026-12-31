// What scripts/laySharedCode.js lays into this package, reached the way its own files reach it.
import { expect, it } from 'vitest';
import { HOST_DEFAULTS, mockRequest, networkMocksOf } from '../../mocking-engine/core.js';
import { applyWebMocks } from '../../mocking-engine/web.js';
import { sceneIdOf } from '../builtIn/scenes/index.js';

it('the mocking engine and the scene rules load with no private package installed', () => {
  expect(HOST_DEFAULTS).toBeTypeOf('object');
  expect(applyWebMocks).toBeTypeOf('function');
  expect(networkMocksOf([mockRequest('/me', { json: {} })])).toBeTruthy();
  expect(sceneIdOf('admin/Deck.scenes.ts', 'Item2Full')).toBe('deck--item-2-full');
});
