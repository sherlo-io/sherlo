import { expect, it } from 'vitest';
import {
  byDifference,
  differenceNameOf,
  markedParts,
  neverUsedDifferences,
} from '../differences.js';

const FILE = '.sherlo/scenes/Inbox/Inbox.scenes.ts';
const failed = { type: 'Identifier', name: 'failed' };
const nameFrom = (from: string, callee: { type: string } = failed, file = FILE) =>
  differenceNameOf({ type: 'CallExpression', callee }, file, () => from);

it('knows data by a relative path and by an alias', () => {
  for (const from of [
    '../data/message.mocks',
    '@scenes/data/message.mocks',
    '@data/message.mocks.ts',
    '~/.sherlo/scenes/data/message.mocks',
    'data/message.mocks',
  ]) {
    expect(nameFrom(from)).toBe('failed()');
  }
  for (const from of [
    '../app.mocks',
    '@scenes/app.mocks',
    '@acme/data/message',
    'metadata/a.mocks',
  ]) {
    expect(nameFrom(from)).toBeUndefined();
  }
  expect(nameFrom('@scenes/data/message.mocks', failed, 'src/Inbox.scenes.ts')).toBeUndefined();
});

it('names a member of an import', () => {
  const messages = { type: 'Identifier', name: 'messages' };
  const member = { type: 'MemberExpression', object: messages, property: failed, computed: false };
  expect(nameFrom('@scenes/data/message.mocks', member)).toBe('messages.failed()');
});

const request = (url: string, operationName?: string) => ({
  kind: 'request',
  rule: { matcher: { method: 'POST', url, operationName }, answer: {} },
});

it('counts everything one entry returns as one difference', () => {
  const marked = markedParts(
    ['app', ['first', ['second']], 'own'],
    [true, 'withMessages()', false]
  );
  expect(marked.map(({ part, isShared }) => [part, isShared])).toEqual([
    ['app', true],
    ['first', true],
    ['second', true],
    ['own', false],
  ]);
  expect(
    byDifference(marked.map(({ part, difference }) => ({ difference, held: [part] })))
  ).toEqual([{ name: 'withMessages()', held: ['first', 'second'] }]);
});

it('names a difference only when nothing in it was used', () => {
  const messages = request('/graphql', 'Messages');
  const count = request('/graphql', 'Count');
  const unread = { kind: 'module' };
  const clock = { kind: 'clock' };
  const unusedOf = (held: object[], unmatchedRules: string[]) =>
    neverUsedDifferences([{ name: 'it', held: held as (typeof unread)[] }], {
      declared: [messages, count, unread, clock],
      unmatchedRules,
      isUnreadModule: (mock) => mock === unread,
    });

  expect(unusedOf([messages, count], ['POST /graphql Messages'])).toEqual([]);
  expect(unusedOf([messages, unread], ['POST /graphql Messages'])).toEqual(['it']);
  expect(unusedOf([clock], [])).toEqual([]);
});

it('tells the last of two alike requests from the one it covers', () => {
  const [filled, failed] = [request('/messages'), request('/messages')];
  const unusedOf = (unmatchedRules: string[]) =>
    neverUsedDifferences([{ name: 'failed', held: [failed] }], {
      declared: [filled, failed],
      unmatchedRules,
    });
  expect(unusedOf(['POST /messages'])).toEqual([]);
  expect(unusedOf(['POST /messages', 'POST /messages'])).toEqual(['failed']);
});
