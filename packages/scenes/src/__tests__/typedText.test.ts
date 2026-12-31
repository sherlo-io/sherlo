import { expect, it } from 'vitest';
import { hidesTyped } from '../typedText.js';

const hiding = (typed: string, said: string): string =>
  hidesTyped([{ type: { testID: 'Field', text: typed } }])(said);

it.each([
  ['4', 'status code 404'],
  ['a', 'Cannot read a value'],
  ['can', 'cancelled'],
])('a short text typed, "%s", leaves "%s" readable', (typed, said) => {
  expect(hiding(typed, said)).toBe(said);
});

it.each([
  ['anna', 'no user anna, Joanna', 'no user <typed>, Joanna'],
  ['hunter2', 'key xhunter2y', 'key x<typed>y'],
  ['a+b c', 'GET /me?q=a%2Bb%20c', 'GET /me?q=<typed>'],
  ['anna', 'GET /me?to=%20anna', 'GET /me?to=%20<typed>'],
])('"%s" is taken out of "%s"', (typed, said, hidden) => {
  expect(hiding(typed, said)).toBe(hidden);
});

it('a text that holds a shorter one is taken out whole, and what stands for one stays', () => {
  const hide = hidesTyped([
    { type: { testID: 'Name', text: 'typed' } },
    { type: { testID: 'Password', text: 'typed secret' } },
  ]);
  expect(hide('sent typed secret by typed')).toBe('sent <typed> by <typed>');
});
