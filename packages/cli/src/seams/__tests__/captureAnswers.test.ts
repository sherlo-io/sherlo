/**
 * What `sherlo capture` tells about the app's answer: which package sent a refused request, which
 * story file declared a fake that refused it, and the error a story threw.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openOutsideWorld } from '../../__tests__/outsideWorld';
import type { UnansweredRequest } from '../../render/capturedScene';
import { explainRefusals } from '../../render/refusalExplanation';
import { senderOf, senderWords } from '../../render/requestSender';
import { readCaptureAnswer } from '../captureSocket';
import { nameSendersByCode } from '../senderByCode';
import { symbolicateStacks } from '../symbolicateStack';

let world: Awaited<ReturnType<typeof openOutsideWorld>>;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(async () => {
  await world.close();
});

const bundle = () => `http://localhost:${world.service.port}/index.bundle?platform=ios&dev=true`;

/** The bundler maps every bundle frame it is asked about to this file and line. */
function bundlerMapsTo(file: string, lineNumber: number): void {
  world.service.route('POST', '/symbolicate', () => ({
    body: { stack: [{ methodName: 'track', file, lineNumber, column: 3 }] },
  }));
}

describe("the app's answer", () => {
  it('a request is named by the package that sent it', async () => {
    bundlerMapsTo('/app/node_modules/@amplitude/analytics-react-native/lib/track.js', 3);
    const project = world.project({
      'package.json': JSON.stringify({
        dependencies: { 'react-native': '1.0.0', 'react-native-purchases': '1.0.0' },
      }),
      // React Native only carries requests, so its naming the host does not make it the sender.
      'node_modules/react-native/Libraries/Net.js': 'const doc = "https://api.revenuecat.com/v1"',
      'node_modules/react-native-purchases/android/src/main/java/com/revenuecat/purchases/Api.kt':
        'val base = "https://api.revenuecat.com/v1"',
      'node_modules/unlisted-sdk/index.js': 'fetch("https://api.stray.invalid/x")',
    });
    const unanswered: UnansweredRequest[] = [
      { method: 'POST', url: 'https://api.adapty.io/x', stack: `at t (${bundle()}:10:20)` },
      { method: 'POST', url: 'https://api.revenuecat.com/v1/events' },
      { method: 'GET', url: 'https://api.stray.invalid/x' },
      { method: 'POST', url: 'https://api.adapty.io/y' },
    ];

    const symbolicated = await symbolicateStacks({ unanswered }, world.service.port);
    const named = nameSendersByCode(symbolicated, project).unanswered!;

    // The call stack wins; then a dependency whose code names the host; then a table of hosts.
    expect(senderOf(named[0])).toEqual({
      library: '@amplitude/analytics-react-native',
      how: 'stack',
    });
    expect(senderOf(named[1])).toEqual({ library: 'react-native-purchases', how: 'code' });
    expect(senderOf(named[2])).toBeUndefined();
    expect(senderOf(named[3])).toEqual({ library: 'react-native-adapty', how: 'host' });
    expect(senderWords({ library: 'react-native-purchases', how: 'code' })).toBe(
      'react-native-purchases (its code names the host)'
    );

    // Sherlo's and React Native's own frames are passed over.
    const stack = [
      'at marks (/app/node_modules/@sherlo/react-native-storybook/src/mocking/rules.ts:1:1)',
      'at fetch (/app/node_modules/react-native/Libraries/Network/fetch.js:2:2)',
      'at track (/app/node_modules/@amplitude/analytics-react-native/lib/track.js:3:3)',
    ].join('\n');
    expect(senderOf({ url: 'https://api.adapty.io/x', stack })?.library).toBe(
      '@amplitude/analytics-react-native'
    );
  });

  it('a refused fake names the story file and line', async () => {
    bundlerMapsTo('/app/src/Feed.stories.tsx', 12);
    const refused: UnansweredRequest = {
      method: 'WS',
      url: 'wss://live.app.example/feed',
      rule: 'fake-refused',
      fakeAt: `at stories (${bundle()}:900:5)`,
    };

    const mapped = await symbolicateStacks({ unanswered: [refused] }, world.service.port);
    expect(explainRefusals(mapped.unanswered)?.causes[0].rules).toEqual([
      'a fake of yours refused it (declared at /app/src/Feed.stories.tsx:12)',
    ]);

    // A bundler that cannot map the line leaves it as the app sent it.
    world.service.route('POST', '/symbolicate', () => ({ status: 500 }));
    const unmapped = await symbolicateStacks({ unanswered: [refused] }, world.service.port);
    expect(unmapped.unanswered![0].fakeAt).toBe(refused.fakeAt);
  });

  it('the component stack is carried into --json', () => {
    const story = 'components-button--primary';
    const stack = [
      'TypeError: x is undefined',
      ...[1, 2, 3, 4, 5, 6].map((n) => `    at fn${n} (app.js:${n}:1)`),
    ].join('\n');
    const componentStack = '\n    at Button\n    at Screen';

    const captured = readCaptureAnswer(
      {
        kind: 'captured',
        storyId: story,
        settled: { ms: 10, frames: 3 },
        threw: { name: 'TypeError', message: 'x is undefined', stack, componentStack },
        tree: { tag: 'View', children: [] },
      },
      story
    );
    expect(captured).toMatchObject({
      threw: {
        name: 'TypeError',
        message: 'x is undefined',
        componentStack,
        topFrames: [1, 2, 3, 4, 5].map((n) => `at fn${n} (app.js:${n}:1)`),
      },
    });

    const crashed = { kind: 'crashed', error: { name: 'E', message: 'm', componentStack: 'at A' } };
    expect(readCaptureAnswer(crashed, story)).toEqual({ ...crashed, storyId: story });

    const plain = { kind: 'crashed', error: { name: 'E', message: 'm' } };
    expect(readCaptureAnswer(plain, story)).toEqual({ ...plain, storyId: story });
  });
});
