import { expect, it } from 'vitest';
import { neverUsedIn } from '../neverUsedIn.js';
import type { PagePart } from '../packedParts.js';

const messages = {
  kind: 'request',
  rule: { matcher: { method: 'GET', url: '/api/messages' } },
} as unknown as PagePart;
const scene = { name: 'Inbox/Failed', differences: [{ name: 'messagesFailed()', parts: [0] }] };

/** What the page's mocks report of the rules no request matched. */
const unmatched = (...rules: string[]) => ({
  findings: () =>
    rules.map((rule) => ({ kind: 'unmatched-rule', rule })) as unknown as ReturnType<
      Parameters<typeof neverUsedIn>[2]['findings']
    >,
});

it('names the Difference whose request the page never made, and no other', () => {
  expect(neverUsedIn(scene, [messages], unmatched('GET /api/messages'))).toEqual([
    expect.stringContaining('Scene "Inbox/Failed": messagesFailed() was never used.'),
  ]);
  expect(neverUsedIn(scene, [messages], unmatched('GET /api/teams'))).toEqual([]);
});
