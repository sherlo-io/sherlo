import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { describeFile } from '../describeScene.js';
import { browserStorage, mockClock, mockRequest, type Scene } from '../scenes.js';

const FILE = 'Cart.scenes.ts';
// Every private value holds "s3cr3t", so one search finds a leak.
const TEXT = `import { browserStorage, mockRequest, scenes } from '@sherlo/web/scenes';
// the token is s3cr3t-stored-token
const PIN = 's3cr3t-typed-pin';
export default scenes({
  scenes: {
    Full: {
      open: '/cart?key=s3cr3t-query&page=2',
      given: [
        browserStorage({
          local: {
            auth: { idToken: 's3cr3t-stored-token', pin: 4711 },
            invite: 'https://app.test/invite/s3cr3t-code?ref=mail',
          },
          cookies: [{ name: 'sid', value: 's3cr3t-cookie' }],
        }),
        mockRequest(
          { method: 'GET', url: 'https://api.test/me?apiKey=s3cr3t-matcher*' },
          {
            headers: { 'content-type': 'application/json', 'x-key': 's3cr3t-header' },
            body: { user: 'Ada', password: 's3cr3t-password', list: [{ token: \`s3cr3t-template\` }] },
          }
        ),
      ],
      play: [{ type: { testID: 'pin', text: PIN } }, { tap: { text: 'Pay' } }],
      ready: { text: 'Paid', gone: 'spinner' },
    },
    Long: { given: mockRequest({ url: /items/ }, { body: 'x'.repeat(3000), delayMs: 5 }), ready: 'x' },
  },
});
`;

const scenes: Record<string, Scene> = {
  Full: {
    open: '/cart?key=s3cr3t-query&page=2',
    given: [
      browserStorage({
        local: {
          auth: { idToken: 's3cr3t-stored-token', pin: 4711 },
          invite: 'https://app.test/invite/s3cr3t-code?ref=mail',
        },
        cookies: [{ name: 'sid', value: 's3cr3t-cookie' }],
      }),
      mockClock('2026-01-02T03:04:05.000Z'),
      mockRequest(
        { method: 'GET', url: 'https://api.test/me?apiKey=s3cr3t-matcher*' },
        {
          headers: { 'content-type': 'application/json', 'x-key': 's3cr3t-header' },
          body: { user: 'Ada', password: 's3cr3t-password', list: [{ token: 's3cr3t-template' }] },
        }
      ),
    ],
    play: [{ type: { testID: 'pin', text: 's3cr3t-typed-pin' } }, { tap: { text: 'Pay' } }],
    ready: { text: 'Paid', gone: 'spinner' },
  },
  Long: {
    given: mockRequest({ url: /items/ }, { body: 'x'.repeat(3000), delayMs: 5 }),
    ready: 'x',
  },
};

let cwd: string;
beforeAll(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'describe-'));
  await writeFile(join(cwd, FILE), TEXT);
});
afterAll(() => rm(cwd, { recursive: true, force: true }));

describe('what a scene says about itself', () => {
  it('hides every private value, in the description and in the file', async () => {
    const { descriptions, fileText } = await describeFile(cwd, FILE, scenes);
    expect(JSON.stringify(descriptions)).not.toContain('s3cr3t');
    expect(fileText).not.toContain('s3cr3t');
    expect(fileText).not.toContain('4711');
    expect(fileText).toContain("invite: 'hidden'");
    expect(fileText).toContain("name: 'sid', value: 'hidden'");
    expect(fileText).toContain("'content-type': 'application/json', 'x-key': 'hidden'");
    expect(fileText).toContain("user: 'Ada', password: 'hidden'");
    expect(fileText).toContain("open: '/cart?key=hidden&page=hidden'");
    expect(fileText!.split('\n')).toHaveLength(TEXT.split('\n').length);
    expect(descriptions['cart--full']).toMatchObject({
      name: 'Cart/Full',
      opens: { path: '/cart?key=hidden&page=hidden' },
      clock: '2026-01-02T03:04:05.000Z',
      storage: [
        { kind: 'cookie', name: 'sid', value: { hidden: true } },
        { kind: 'local', name: 'auth', value: { hidden: true } },
        { kind: 'local', name: 'invite', value: { hidden: true } },
      ],
      play: ['Type into the item with testID "pin"', 'Tap the text "Pay"'],
      ready: ['The text "Paid" shows', 'The item with testID "spinner" is gone'],
      requests: [
        {
          method: 'GET',
          address: 'https://api.test/me?apiKey=hidden',
          match: 'prefix',
          status: 200,
          delayMs: 0,
          contentType: 'application/json',
          hiddenHeaders: ['x-key'],
        },
      ],
    });
    expect(JSON.parse(descriptions['cart--full'].requests[0].body!)).toEqual({
      user: 'Ada',
      password: 'hidden',
      list: [{ token: 'hidden' }],
    });
  });

  it('names the lines of each scene, and cuts a long body', async () => {
    const { descriptions } = await describeFile(cwd, FILE, scenes);
    const lines = TEXT.split('\n');
    const { source } = descriptions['cart--full'];
    expect(source?.path).toBe(FILE);
    expect(lines[source!.from - 1]).toBe('    Full: {');
    expect(lines[source!.to - 1]).toBe('    },');
    const long = descriptions['cart--long'];
    expect(long.source?.from).toBe(long.source?.to);
    expect(long.requests[0]).toMatchObject({
      match: 'regex',
      address: '/items/',
      delayMs: 5,
      isCut: true,
    });
    expect(long.requests[0].body).toHaveLength(2000);
  });

  it('sends no text of a file that does not parse', async () => {
    await writeFile(join(cwd, 'Odd.scenes.ts'), 'export default {{ s3cr3t');
    const told = await describeFile(cwd, 'Odd.scenes.ts', { Full: scenes.Full });
    expect(told).not.toHaveProperty('fileText');
    expect(told.descriptions['odd--full']).not.toHaveProperty('source');
  });
});
