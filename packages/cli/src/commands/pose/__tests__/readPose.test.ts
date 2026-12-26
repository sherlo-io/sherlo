/**
 * THE POSE READER. A pose is written by hand, so the reader refuses a bad one once, naming
 * everything wrong with it, and accepts every shape the service can send.
 */
import { describe, expect, it } from 'vitest';
import { PoseRefusal, readPose, readPoseDocument } from '..';
import {
  posedServerCalls,
  type CheckStagedGateAnswer,
  type StagedGateAnswer,
  type StoredAppBuildFacts,
} from '../../../seams/serverCalls';
import { validPose } from './support/validPose';

/** The problems a document is refused with, or a failure saying it was accepted. */
function problemsOf(document: unknown): string[] {
  try {
    readPose(document);
  } catch (error) {
    if (error instanceof PoseRefusal) return error.problems;
    throw error;
  }

  throw new Error('the reader ACCEPTED this document');
}

/** A valid pose with these fields put over it. */
const pose = (fields: Record<string, unknown>) => ({ ...validPose(), ...fields });

const scripted = (call: string, asked: unknown, answer: unknown) =>
  pose({ api: [{ call, with: asked, answer }] });

const BUNDLES = {
  android: {
    bundlePath: 'bundle.android.js',
    bundleSizeMb: 4.29,
    bundleFormat: 'plain-js',
    bundler: 'expo',
    assets: [],
    storyClosureKeys: [],
  },
};

const ANDROID_BINARY = {
  hash: '3f7c1a9e',
  sizeMb: '48.12',
  sdkVersion: '2.0.2',
  hasEmbeddedBundle: true,
  bundleFormat: 'plain-js',
  expoUpdatesEnabled: false,
  hasExpoDevClient: false,
  androidAbis: ['arm64-v8a'],
};

/** What a push of one Android build read off the machine. */
const PUSH = {
  now: '2026-09-15T12:00:00.000Z',
  binaries: { android: ANDROID_BINARY },
  fingerprint: { hash: 'b4c9e2f7' },
};

const PUSH_COMMAND = ['test', '--android', 'builds/app.apk'];
const CAPTURE_COMMAND = ['capture', '--story', 'controls-button--primary'];
const CAPTURED = { stories: ['controls-button--primary'], settled: { ms: 1400, frames: 6 } };

const captured = (answer: Record<string, unknown>) =>
  pose({ argv: CAPTURE_COMMAND, capture: { ...CAPTURED, ...answer } });

const openBuild = (captureDecision: unknown) =>
  pose({
    argv: ['test', '--wait'],
    api: [
      {
        call: 'openBuild',
        with: { platforms: ['android'] },
        answer: { buildIndex: 2, url: 'https://app.sherlo.io/build?b=2', captureDecision },
      },
    ],
  });

const newProject = (extra: Record<string, unknown>) =>
  pose({
    argv: ['project', 'create'],
    api: [
      {
        call: 'createProject',
        with: { teamId: 'tm000001', name: 'Shop' },
        answer: { name: 'Shop', index: 1, ...extra },
      },
    ],
  });

/** Each bad document, and what the refusal says of it. */
const MALFORMED: Array<[what: string, document: unknown, said: string[]]> = [
  ['an unknown field', pose({ transcript: 'x' }), ['`transcript`: unknown field']],
  ['a version it does not know', pose({ pose: 2 }), ['`pose`: expected `1`']],
  ['a git word it does not know', pose({ git: 'missing' }), ['`git`']],
  ['a git without its facts', pose({ git: { branch: 'main', commit: 'abc' } }), ['`git`.dirty']],
  [
    'bundles on a command that bundles nothing',
    pose({ bundles: BUNDLES }),
    ['never reaches a bundler'],
  ],
  ['a push on a command that reads no build', pose({ push: PUSH }), ['never reads a native build']],
  [
    'a push that says a build wrong',
    pose({
      argv: PUSH_COMMAND,
      api: [],
      push: {
        now: 'yesterday afternoon',
        binaries: { android: { ...ANDROID_BINARY, bundleFormat: 'zip', abis: [] } },
        fingerprint: { hash: 'a1', unavailable: 'no' },
      },
    }),
    [
      '`push`.now: expected an ISO 8601 instant',
      'bundleFormat: expected one of',
      'abis: unknown field',
      '`push`.fingerprint.unavailable: unknown field',
    ],
  ],
  [
    'an operation that does not exist',
    scripted('deleteEverything', {}, {}),
    ['deleteEverything', '`getBuildStatus`'],
  ],
  [
    'an answer the service could not send',
    scripted('getBuildStatus', { buildIndex: 7 }, { runStatus: 'done' }),
    ['runStatus'],
  ],
  [
    'null where the service sends none',
    scripted('listTeams', {}, null),
    ['`api[0]`.answer', 'got `null`'],
  ],
  [
    'a build neither uploaded nor reused',
    scripted(
      'getNextBuildInfo',
      { platforms: ['android'] },
      { nextBuildIndex: 2, binaries: { android: {} } }
    ),
    ['expected `{ upload: true }` or `{ reuse:'],
  ],
  [
    'a bad capture decision',
    openBuild({ platforms: { windows: { full: 'yes' }, android: { full: true, extra: true } } }),
    ['`windows` is not a platform', '.full: expected true or false', 'extra: unknown field'],
  ],
  ['a project token that is not text', newProject({ projectToken: 7 }), ['projectToken']],
  [
    'a capture on a command that captures nothing',
    pose({ capture: { stories: [], settled: 'timed-out', tree: { primitive: 'View' } } }),
    ['never asks the app for a capture'],
  ],
  [
    'a capture answer the app never spells so',
    captured({ showing: 'controls-button--primary', tree: { primitive: 'View' } }),
    ['`capture`.showing: unknown field'],
  ],
  [
    'a crash that is not an object',
    pose({ argv: CAPTURE_COMMAND, capture: { stories: CAPTURED.stories, crashed: 'yes' } }),
    ['`capture`.crashed'],
  ],
  [
    'a view size missing a side',
    captured({ tree: { primitive: 'View', size: { width: 100 }, children: [] } }),
    ['`capture`.tree.size.height: expected a number'],
  ],
  [
    'a props value that is an object',
    captured({ tree: { primitive: 'View', props: { testID: { nested: true } }, children: [] } }),
    ['`capture`.tree.props["testID"]: expected a string, a number or true/false'],
  ],
];

describe('reading a pose', () => {
  it('a malformed pose is refused naming every problem', () => {
    for (const [what, document, said] of MALFORMED) {
      const problems = problemsOf(document).join('\n');
      for (const part of said) expect(problems, what).toContain(part);
    }

    // Several mistakes in one document are named in one refusal, each once, in its message too.
    const { git: _missing, ...broken } = pose({
      env: { SKIP_INTRO: true },
      argv: 'view 7',
      ambient: { skipIntro: true },
    });
    const problems = problemsOf(broken);

    expect(problems).toHaveLength(4);
    for (const field of ['`argv`', '`env["SKIP_INTRO"]`', '`git`', '`ambient`: unknown field']) {
      expect(problems.join('\n')).toContain(field);
    }
    for (const problem of problems) expect(() => readPose(broken)).toThrow(problem);

    // A document that is not JSON is refused the same way.
    expect(() => readPoseDocument('{ not json')).toThrow(PoseRefusal);
    expect(() => readPoseDocument('{ not json')).toThrow('not valid JSON');
  });

  it('accepts the shapes the service sends', async () => {
    const accepted: unknown[] = [
      validPose(),
      pose({ git: { branch: 'main', commit: '4f3a9c1d', dirty: false } }),
      pose({ git: 'unavailable' }),
      pose({ argv: ['test', '--dry-run'], api: [], bundles: BUNDLES }),
      pose({ argv: PUSH_COMMAND, api: [], push: PUSH }),
      scripted('getBuildStatus', { buildIndex: 7 }, { error: 'HTTP 403' }),
      scripted('getBuildStatus', { buildIndex: 99 }, null),
      // A build that errored before it had any view states its stories as null.
      scripted('getBuildStatus', { buildIndex: 7 }, { runStatus: 'error', stories: null }),
      scripted(
        'getBuildStatus',
        { buildIndex: 7 },
        {
          runStatus: 'finished',
          stories: [
            { name: 'Storefront/ProductCard', status: 'unreviewed', baseline: null },
            {
              name: 'Storefront/Checkout',
              status: 'noChanges',
              baseline: { buildIndex: 6 },
              reason: null,
              candidates: null,
            },
          ],
        }
      ),
      scripted(
        'checkStagedGate',
        { platform: 'android', baseFingerprint: 'b4c9e2f7' },
        { outcome: 'fast', diff: [], sameCodeBuildIndex: 4 }
      ),
      newProject({ projectToken: 'abc' }),
      newProject({}),
      openBuild({
        platforms: { android: { full: false, storyFilePaths: ['a.stories.tsx'], reason: 'x' } },
        fullCaptureTriggerReason: 'y',
        ancestorBuildIndex: 1,
      }),
      captured({
        parts: 3,
        hasNetworkImage: true,
        tree: { primitive: 'ScrollView', components: ['Feed'], children: [] },
      }),
      // A crash is stated with what the app said before it died, and it may have said nothing.
      pose({ argv: CAPTURE_COMMAND, capture: { stories: CAPTURED.stories, crashed: {} } }),
    ];

    for (const document of accepted) expect(() => readPose(document)).not.toThrow();

    // A posed list of platforms stands for that set in any order, and for no other set.
    const api = posedServerCalls([
      { call: 'getStagedUploadUrls', with: { platforms: ['ios', 'android'] }, answer: {} },
      {
        call: 'openBuild',
        with: { platforms: ['ios', 'android'] },
        answer: { buildIndex: 1, url: 'https://app.sherlo.io/build?t=tm000001&p=7&b=1' },
      },
    ]);
    await expect(
      api.getStagedUploadUrls({ platforms: ['android', 'ios'] } as never)
    ).resolves.toBeDefined();
    await expect(
      api.openBuild({ buildRunConfig: { android: {}, ios: {} } } as never)
    ).resolves.toBeDefined();
    expect(api.refusals()).toEqual([]);

    for (const [call, asked] of [
      ['getStagedUploadUrls', { platforms: ['android'] }],
      ['openBuild', { buildRunConfig: { android: {} } }],
    ] as const) {
      const other = posedServerCalls([
        { call, with: { platforms: ['ios', 'android'] }, answer: {} as never },
      ]);

      await expect((other[call] as (args: unknown) => Promise<unknown>)(asked)).rejects.toThrow();
      expect(other.refusals()[0].problem).toContain('`platforms`');
    }

    // The staged-gate answer a pose may script names every field the service answer has: a field
    // added on either side fails the type check.
    type SeamFields = keyof StagedGateAnswer;
    type ServiceFields = keyof CheckStagedGateAnswer | keyof StoredAppBuildFacts;
    const seamLeavesOut: [Exclude<ServiceFields, SeamFields>] extends [never] ? true : never = true;
    const serviceLacks: [Exclude<SeamFields, ServiceFields>] extends [never] ? true : never = true;
    expect([seamLeavesOut, serviceLacks]).toEqual([true, true]);
  });

  it('refuses an appBuild stated for a command that never builds an app', () => {
    const appBuild = {
      host: 'linux',
      tools: ['android-sdk'],
      java: 17,
      platforms: { android: { cached: '.sherlo/build-cache/android/app-release.apk' } },
    };

    for (const argv of [['login'], ['view', '7'], ['init'], ['eas-build-on-complete']]) {
      const problems = problemsOf(pose({ argv, api: [], appBuild }));
      expect(problems.join(), argv[0]).toContain('never builds an app');
    }

    // The two commands that build an app take the same appBuild.
    for (const argv of [['build'], ['test']]) {
      expect(readPose(pose({ argv, api: [], appBuild })).appBuild).toEqual(appBuild);
    }
  });
});
