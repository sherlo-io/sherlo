/**
 * The module map the bundler writes beside a bundle: what the CLI reads from it, what it counts,
 * and that a broken one never stops a test.
 */
import { stripVTControlCharacters } from 'util';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import { renderTestStarted } from '../../../render/runRows';
import { buildBundles, capturePerPlatform } from '..';

const MAP_PATH = 'node_modules/.cache/sherlo/module-manifest.json';
const CARD = 'src/ProductCard.stories.tsx';
const CHECKOUT = 'src/Checkout.stories.tsx';
const CHAT = 'src/Chat.scenes.tsx';

const EMPTY_MAP = { version: 1, header: {}, moduleHashes: {}, storyClosures: {} };

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(() => world.close());

it('a valid map is read as written', async () => {
  const written = JSON.stringify({
    ...EMPTY_MAP,
    moduleHashes: { './src/Button.tsx': 'a'.repeat(64) },
    storyClosures: { [`./${CARD}`]: ['./src/Button.tsx'], [`./${CHECKOUT}`]: [] },
    imports: { [`./${CARD}`]: ['./src/Button.tsx'] },
    storyTitles: {
      [`./${CARD}`]: 'Storefront/ProductCard',
      [`./${CHECKOUT}`]: 'Storefront/Checkout',
    },
    storyCounts: { [`./${CARD}`]: 3, [`./${CHECKOUT}`]: 2 },
    sceneIds: ['chat--empty', 'chat--full'],
  });

  const { manifest, output } = await bundleWithMap(written);

  // The bytes the bundler wrote are the ones kept for the upload.
  expect(manifest!.raw.toString()).toBe(written);
  expect(manifest!.parsed.imports).toEqual({ [`./${CARD}`]: ['./src/Button.tsx'] });
  expect(manifest!.parsed.sceneIds).toEqual(['chat--empty', 'chat--full']);
  expect(output).not.toContain('continuing without it');

  // The bundler keys a story file as ./src/..., a run lists it as src/...
  const capture = captureOf(manifest!, { full: true });
  expect(capture.storyFiles).toEqual([CARD, CHECKOUT]);
  expect(capture.storiesInBundle).toBe(5);
  expect(capture.scenesInBundle).toBe(2);
  expect(capture.storyTitles).toEqual([
    { storyFile: CARD, title: 'Storefront/ProductCard', stories: 3 },
    { storyFile: CHECKOUT, title: 'Storefront/Checkout', stories: 2 },
  ]);
});

it('scenes are never counted as stories', async () => {
  const { manifest } = await bundleWithMap(
    JSON.stringify({
      ...EMPTY_MAP,
      storyClosures: { [CARD]: [], [CHECKOUT]: [], [CHAT]: [] },
      storyCounts: { [CHAT]: 1 },
      sceneIds: ['chat--empty'],
    })
  );

  const everything = captureOf(manifest!, { full: true });
  expect(everything.storiesInBundle).toBe(2);
  expect(everything.scenesInBundle).toBe(1);
  expect(everything.storyFiles).toEqual([CARD, CHECKOUT]);
  expect(everything.storyTitles!.map(({ storyFile }) => storyFile)).not.toContain(CHAT);

  const changed = captureOf(manifest!, { full: false, storyFilePaths: [CARD, CHAT] });
  expect(changed.capturedStories).toBe(1);
  expect(changed.capturedScenes).toBe(1);

  const scenesOnly = await bundleWithMap(
    JSON.stringify({
      ...EMPTY_MAP,
      storyClosures: { [CHAT]: [] },
      storyCounts: { [CHAT]: 1 },
      sceneIds: ['chat--empty'],
    })
  );

  const onlyScenes = captureOf(scenesOnly.manifest!, { full: true });
  expect(onlyScenes.storiesInBundle).toBe(0);
  expect(onlyScenes.scenesInBundle).toBe(1);
});

it('an unreadable map gives a warning and no map', async () => {
  const missing = await bundleWithMap(null);

  expect(missing.manifest).toBeUndefined();
  expect(missing.output).not.toContain('module manifest');

  // A folder where the file should be cannot be read.
  world.programs.on('npx', { writes: [{ afterFlag: '--bundle-output', content: 'the app' }] });
  const folder = await bundle(world.project({ [`${MAP_PATH}/.gitkeep`]: '' }));

  expect(folder.value!.results.ios!.moduleManifest).toBeUndefined();
  expect(folder.output).toContain('Could not read the module manifest at ');
  expect(folder.output).toContain('continuing without it.');

  const { version, header, moduleHashes, storyClosures } = EMPTY_MAP;
  const table: [string, string][] = [
    ['invalid JSON', '{ not json'],
    ['no version', JSON.stringify({ header, moduleHashes, storyClosures })],
    ['a version that is text', JSON.stringify({ ...EMPTY_MAP, version: '1' })],
    ['no header', JSON.stringify({ version, moduleHashes, storyClosures })],
    ['a header that is a list', JSON.stringify({ ...EMPTY_MAP, header: [] })],
    ['no module hashes', JSON.stringify({ version, header, storyClosures })],
    ['module hashes that are null', JSON.stringify({ ...EMPTY_MAP, moduleHashes: null })],
    ['no story closures', JSON.stringify({ version, header, moduleHashes })],
    ['a list', '[]'],
    ['a string', '"a map"'],
  ];

  for (const [situation, content] of table) {
    const { manifest, output } = await bundleWithMap(content);

    expect(manifest, situation).toBeUndefined();
    expect(output, situation).toContain('is not valid JSON, or has an unexpected shape');
    expect(output, situation).toContain('continuing without it.');
  }

  const oddScenes = await bundleWithMap(JSON.stringify({ ...EMPTY_MAP, sceneIds: [1, 2] }));

  expect(captureOf(oddScenes.manifest!, { full: true }).scenesInBundle).toBe(0);
});

it('a story file with no title or count gets its path and one', async () => {
  const { manifest } = await bundleWithMap(
    JSON.stringify({
      ...EMPTY_MAP,
      storyClosures: { [CARD]: [], [CHECKOUT]: [] },
      storyTitles: { [CARD]: 'Storefront/ProductCard' },
      storyCounts: { [CHECKOUT]: 2 },
    })
  );

  const capture = captureOf(manifest!, { full: true });
  const printed = renderTestStarted({
    rowsAbove: { rows: [], printedAsTheyHappened: false },
    buildIndex: 1,
    capture: [capture],
  }).map((line) => stripVTControlCharacters(line).trim());

  expect(printed).toContain('Storefront/ProductCard');
  expect(printed).toContain(`${CHECKOUT} (2 stories)`);
  // The file with no count is one story.
  expect(capture.storiesInBundle).toBe(3);
});

it('a stale map is removed before bundling', async () => {
  world.programs.on('npx', { writes: [{ afterFlag: '--bundle-output', content: 'the app' }] });

  const left = await bundle(world.project({ [MAP_PATH]: EMPTY_MAP }));

  expect(left.value!.results.ios!.moduleManifest).toBeUndefined();

  const none = await bundle(world.project({}));

  expect(none.exitCode).toBe(0);
  expect(none.value!.results.ios!.moduleManifest).toBeUndefined();
});

/** Bundles a project for iOS with a bundler that writes this module map, or none. */
async function bundleWithMap(map: string | null) {
  world.programs.on('npx', {
    writes: [
      { afterFlag: '--bundle-output', content: 'the app' },
      ...(map === null ? [] : [{ path: MAP_PATH, content: map }]),
    ],
  });
  const run = await bundle(world.project({}));

  return { manifest: run.value!.results.ios!.moduleManifest, output: run.output };
}

function bundle(projectRoot: string) {
  return world.run(() =>
    buildBundles({ projectRoot, platformsToTest: ['ios'], buildSettings: {} })
  );
}

/** What the run would report for iOS, when the server asks for this scope. */
function captureOf(
  manifest: NonNullable<Awaited<ReturnType<typeof bundleWithMap>>['manifest']>,
  captureScope: { full: boolean; storyFilePaths?: string[] }
) {
  return capturePerPlatform({
    openBuildReturn: {
      build: {},
      buildRun: { config: { ios: { captureScope } } },
    } as never,
    moduleManifests: { ios: manifest },
    platformsToTest: ['ios'],
  })[0];
}
