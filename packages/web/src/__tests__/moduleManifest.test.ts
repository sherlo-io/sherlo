import { chmod, mkdir, mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { WebScene } from '../drawWebScene.js';
import { SITE_KEY } from '../moduleManifest.js';
import { packScenes } from '../packScenes.js';
import { linkPackage } from './fixtures/linkPackage.js';

const CART = 'src/Cart.scenes.ts';
const MAP = 'src/Map.scenes.ts';

let cwd: string;
const write = async (path: string, text: string) => {
  await mkdir(dirname(join(cwd, path)), { recursive: true });
  await writeFile(join(cwd, path), text);
};
const scenesFile = (scenes: string) =>
  `import { mockRequest, scenes } from '@sherlo/web/scenes';\nimport { price } from './price';\n` +
  `export default scenes({ scenes: { ${scenes} } });`;
const cartOf = (more = '') =>
  scenesFile(`Full: {
    open: '/',
    given: [mockRequest({ url: /cart/ }, { body: { price } })],
    ready: { text: 'Cart' },
  }, ${more}`);
const mapOf = (html: string) =>
  scenesFile(`Own: { open: { html: () => '${html}' }, ready: { text: 'Map' } }`);

const pack = async () => {
  const { moduleManifest, scenesJson } = await packScenes({ cwd });
  return {
    moduleManifest: moduleManifest!,
    manifest: JSON.parse(moduleManifest!),
    scenes: JSON.parse(scenesJson).scenes as WebScene[],
  };
};
/** The keys whose hash is another one after the change; a new key too. */
const changedBy = async (change: () => Promise<unknown>): Promise<string[]> => {
  const before = (await pack()).manifest.moduleHashes;
  await change();
  const after = (await pack()).manifest.moduleHashes;
  return Object.keys(after).filter((key) => after[key] !== before[key]);
};

beforeEach(async () => {
  cwd = await mkdtemp(join(tmpdir(), 'sherlo-manifest-'));
  await linkPackage(cwd);
  await write('package.json', '{ "name": "shop" }');
  await write('sherlo.config.json', '{ "web": { "site": "out" } }');
  await write('out/index.html', '<h1>Cart</h1>');
  await write('out/assets/app.js', '1');
  await write('src/price.ts', 'export const price = 5;');
  await write(CART, cartOf());
  await write(MAP, mapOf('<h1>Map</h1>'));
});
afterEach(() => rm(cwd, { recursive: true, force: true }));

it('is the same text each time the same scenes are packed', async () => {
  const first = await pack();
  await utimes(join(cwd, 'out/index.html'), 1, 1);
  await chmod(join(cwd, 'out/index.html'), 0o600);
  expect((await pack()).moduleManifest).toBe(first.moduleManifest);
  expect(first.manifest).toEqual({
    version: 1,
    header: { metroVersion: 'web', babelConfigDigest: 'web', envDigest: 'web', envKeys: [] },
    moduleHashes: {
      [CART]: expect.stringMatching(/^[0-9a-f]{64}$/),
      [MAP]: expect.stringMatching(/^[0-9a-f]{64}$/),
      [SITE_KEY]: expect.stringMatching(/^[0-9a-f]{64}$/),
    },
    storyClosures: { [CART]: [SITE_KEY], [MAP]: [SITE_KEY] },
    imports: { [CART]: [SITE_KEY], [MAP]: [SITE_KEY] },
    storyCounts: { [CART]: 1, [MAP]: 1 },
    sceneIds: ['cart--full', 'map--own'],
  });
  expect(first.scenes.map((scene) => scene.file)).toEqual([CART, MAP]);
});

it('changes the scenes file whose scenes changed, by a file it imports too', async () => {
  expect(await changedBy(() => write('src/price.ts', 'export const price = 6;'))).toEqual([CART]);
  expect(await changedBy(() => write(MAP, mapOf('<h1>Map 2</h1>')))).toEqual([MAP]);
  expect(await changedBy(() => write(CART, `${cartOf()} // a word`))).toEqual([]);
});

it('leaves a scene with a page of its own alone when one is added before it', async () => {
  const added = `Empty: { open: { html: 'none' }, ready: { text: 'none' } }`;
  expect(await changedBy(() => write(CART, cartOf(added)))).toEqual([CART]);
  expect((await pack()).scenes.at(-1)!.open).toBe('/__sherlo/1.html');
});

it('changes the one key of the site for a file changed, added or taken away', async () => {
  expect(await changedBy(() => write('out/assets/app.js', '2'))).toEqual([SITE_KEY]);
  expect(await changedBy(() => write('out/new.css', ''))).toEqual([SITE_KEY]);
  expect(await changedBy(() => rm(join(cwd, 'out/new.css')))).toEqual([SITE_KEY]);
});

it('changes the scenes file whose command tells the agent another thing', async () => {
  const commandOf = (told: string) =>
    scenesFile(`Run: {
      open: { terminal: (reader) => (reader === 'agent' ? '${told}' : 'ran') },
      ready: { requestsIdle: true },
    }`);
  await write(MAP, commandOf('ran'));
  expect(await changedBy(() => write(MAP, commandOf('ran well')))).toEqual([MAP]);
});

it('has no key of a site when none is packed', async () => {
  await rm(join(cwd, CART));
  const { manifest } = await pack();
  expect(Object.keys(manifest.moduleHashes)).toEqual([MAP]);
  expect(manifest.storyClosures).toEqual({ [MAP]: [] });
});

it('packs without it when it cannot be told', async () => {
  // A path of the pages Sherlo keeps, with no page there.
  await write(CART, cartOf(`Lost: { open: '/__sherlo/9.html', ready: { text: 'x' } }`));
  const packed = await packScenes({ cwd });
  expect(packed.sceneNames).toEqual(['Cart/Full', 'Cart/Lost', 'Map/Own']);
  expect(packed).not.toHaveProperty('moduleManifest');
});

it('changes the scenes file whose mocked body has its keys in another order', async () => {
  const stockOf = (body: string) =>
    scenesFile(`Stock: {
      open: '/',
      given: [mockRequest({ url: '/api/stock' }, { body: ${body} })],
      ready: { text: 'Cart' },
    }`);
  await write(CART, stockOf('{ apples: 1, bananas: 2 }'));
  expect(await changedBy(() => write(CART, stockOf('{ bananas: 2, apples: 1 }')))).toEqual([CART]);
});
