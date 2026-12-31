/**
 * Diff Scope of a web `sherlo test`: the module map `@sherlo/web` packed goes up gzipped beside the
 * scenes and its key is sent, a run goes on without it, and the test's row says what is captured.
 */
import { gunzipSync } from 'zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../../__tests__/outsideWorld';
import {
  forgetScenesFlag,
  installServerCalls,
  serverCalls,
  type OpenBuildAnswer,
} from '../../../seams';
import test from '..';

const MAP = JSON.stringify({
  version: 1,
  header: {},
  moduleHashes: { 'src/Map.tsx': 'a1' },
  storyClosures: { 'src/Map.scenes.tsx': ['src/Map.tsx'] },
});
const REASON = 'src/Map.tsx changed';

let world: OutsideWorld;
let putBackServerCalls: (() => void) | undefined;

beforeEach(async () => {
  world = await openOutsideWorld();
  world.savedLogins({ [world.service.url]: { token: 'sherlo_user_web', email: 'a@acme.example' } });
  world.service.answer('listTeams', [{ id: 'k3j9x2ab', featureFlags: { webApps: true } }]);
  world.service.answer('openBuild', {
    build: { index: 7, runStatus: 'in-progress' },
    buildRun: { config: {} },
  });
  forgetScenesFlag();
});

afterEach(async () => {
  putBackServerCalls?.();
  putBackServerCalls = undefined;
  forgetScenesFlag();
  await world.close();
});

/** Run the test on a web project whose package packs `map`, against a service with a slot for it. */
async function runWithMap(map: string | undefined, { hasSlot = true } = {}) {
  world.project(
    {
      'package.json': { dependencies: { '@sherlo/web': '1.0.0' } },
      'sherlo.config.json': { projectId: 'k3j9x2ab/4', web: { site: 'out' } },
      'node_modules/@sherlo/web/package.json': {
        name: '@sherlo/web',
        version: '1.0.0',
        type: 'module',
        exports: { '.': './index.js' },
      },
      'node_modules/@sherlo/web/index.js': `export async function packScenes() {
  return {
    scenesJson: '{"version":2,"scenes":[]}',
    siteTarGz: Buffer.from('site'),
    sceneNames: ['Map/OnePackage'],
    moduleManifest: ${JSON.stringify(map)},
  };
}
export async function closeBrowser() {}
`,
    },
    { git: true }
  );
  const slot = (name: string) => ({
    s3Key: `staged/${name}`,
    url: world.service.uploadUrl(name),
  });
  world.service.answer('getStagedUploadUrls', {
    stagedPresignedUploadUrls: {
      web: {
        site: slot('site'),
        scenes: slot('scenes'),
        manifest: hasSlot ? slot('manifest') : null,
      },
    },
  });

  const run = await world.run(() => test({}));
  const sent = world.service.requests('openBuild')[0]?.variables as any;
  return { run, web: sent?.buildRunConfig.web };
}

describe('the module map', () => {
  it('goes up gzipped, and its key is sent', async () => {
    const { run, web } = await runWithMap(MAP);

    expect(run.error).toBeUndefined();
    expect(web.manifestS3Key).toBe('staged/manifest');
    const uploaded = world.service.uploads.find(({ name }) => name === 'manifest');
    expect(gunzipSync(uploaded!.body).toString('utf8')).toBe(MAP);
  });

  it.each([
    ['an older package that packs none', undefined, true, undefined],
    ['a service with no slot for it', MAP, false, undefined],
    [
      'one of a wrong shape',
      '{"version":1}',
      true,
      'The web module manifest is not valid JSON, or has an unexpected shape; continuing without it.',
    ],
  ])('is left out with %s, and the run goes on', async (_case, map, hasSlot, warning) => {
    const { run, web } = await runWithMap(map, { hasSlot });

    expect(run.error).toBeUndefined();
    expect(web).not.toHaveProperty('manifestS3Key');
    expect(world.service.uploads.map(({ name }) => name)).toEqual(['site', 'scenes']);
    if (warning) expect(run.output).toContain(warning);
    else expect(run.output).not.toContain('module manifest');
  });

  it('is left out with a warning when its upload fails', async () => {
    world.service.failUpload('manifest', 500);
    world.clock.freeze('2026-01-01T12:00:00Z');
    const { run, web } = await world.clock.passUntil(runWithMap(MAP));

    expect(run.error).toBeUndefined();
    expect(web).not.toHaveProperty('manifestS3Key');
    expect(run.output).toContain('Failed to upload the web module manifest');
  });
});

describe('the lines under the test', () => {
  /** What the run prints when the service answers these numbers for web. */
  async function outputFor(
    web: Record<string, unknown>,
    counts: { capturedSnapshotCount: number; inheritedSnapshotCount: number }
  ) {
    const real = serverCalls();
    putBackServerCalls = installServerCalls({
      ...real,
      openBuild: async (request) => {
        const answer = await real.openBuild(request);
        const diffScopeInfo = {
          ...counts,
          platforms: { web: { quickCheck: 'NOT_NEEDED', ...web } },
        };
        return {
          ...answer,
          build: { ...answer.build, diffScopeInfo },
        } as unknown as OpenBuildAnswer;
      },
    });
    const { run } = await runWithMap(MAP);
    expect(run.error).toBeUndefined();
    expect(run.output).not.toMatch(/quick check|look different|could not be checked|stor(y|ies)/i);
    return run.output;
  }

  it('say how many scenes a change can reach', async () => {
    const output = await outputFor(
      {
        isFullCapture: false,
        reason: REASON,
        capturedStoryFilePaths: ['src/Map.scenes.tsx'],
        storiesChecked: 10,
        storiesCaptured: 3,
        storiesReused: 7,
      },
      { capturedSnapshotCount: 6, inheritedSnapshotCount: 14 }
    );

    expect(output).toContain(`10 checked, after ${REASON}`);
    expect(output).toContain('3 captured: every scene the change can reach');
    expect(output).toContain('7 reuse their last picture');
  });

  it('say that every scene is captured, and why', async () => {
    const output = await outputFor(
      {
        isFullCapture: true,
        reason: 'package.json changed',
        capturedStoryFilePaths: null,
        storiesChecked: 10,
        storiesCaptured: 10,
        storiesReused: 0,
      },
      { capturedSnapshotCount: 20, inheritedSnapshotCount: 0 }
    );

    expect(output).toContain('10 checked, after package.json changed');
    expect(output).toContain('10 captured: every scene');
    expect(output).not.toContain('the change can reach');
    expect(output).toContain('0 reuse their last picture');
  });

  it('say that a change reaches no scene', async () => {
    const output = await outputFor(
      {
        isFullCapture: false,
        reason: 'no scene is affected',
        capturedStoryFilePaths: [],
        storiesChecked: 10,
        storiesCaptured: 0,
        storiesReused: 10,
      },
      { capturedSnapshotCount: 0, inheritedSnapshotCount: 20 }
    );

    expect(output).toContain('nothing to capture');
    expect(output).toContain('0 captured: the change reaches no scene');
    expect(output).toContain('10 reuse their last picture, no devices started');
  });

  it('count in scenes when the run checks none', async () => {
    // outputFor itself refuses a word about stories.
    await outputFor(
      {
        isFullCapture: false,
        reason: 'no scene is affected',
        capturedStoryFilePaths: [],
        storiesChecked: 0,
        storiesCaptured: 0,
        storiesReused: 0,
      },
      { capturedSnapshotCount: 0, inheritedSnapshotCount: 0 }
    );
  });
});
