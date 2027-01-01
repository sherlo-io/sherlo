/**
 * What `sherlo capture` decides to tell about a scene: the rules to paste, the refused requests,
 * the screen it stopped on, what was saved, and what to fix. Colour is off.
 */
import chalk from 'chalk';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  renderAllScenesSummary,
  renderCapturedScene,
  type CapturedScene,
  renderCapturedStory,
  outcomeOf,
  renderSceneRunLine,
} from '..';

beforeAll(() => {
  (chalk as unknown as { level: number }).level = 0;
});

type NeverReached = Partial<Extract<CapturedScene, { kind: 'never-reached' }>>;

function scene(state: CapturedScene): string {
  return renderCapturedScene(state).join('\n');
}

function neverReached(more: NeverReached = {}): string {
  return scene({
    kind: 'never-reached',
    sceneId: 'inbox--full',
    ready: 'inbox.header',
    stayedOn: ['SignIn'],
    ...more,
  });
}

const CAPTURED: Extract<CapturedScene, { kind: 'scene' }> = {
  kind: 'scene',
  sceneId: 'inbox--full',
  bootMs: 1000,
  reached: { route: ['Inbox'], ms: 500 },
  play: [],
  settled: { ms: 400, frames: 3 },
  tree: { primitive: 'View', components: [], children: [] },
};

const OFFLINE_CHECK = { method: 'GET', url: 'https://clients3.google.com/generate_204' };

describe('what a capture tells about a scene', () => {
  it('discover rules are ready to paste', () => {
    const unanswered = [
      { method: 'GET', url: 'https://x.test/a' },
      {
        method: 'POST',
        url: '/graphql',
        operation: 'Me',
        contentType: 'application/json',
        bodyExcerpt: '{"query":"***"}',
      },
      { method: 'GET', url: 'https://x.test/a' },
      { method: 'GET', url: "https://x.test/it's" },
    ];

    const printed = neverReached({
      discover: true,
      unanswered,
      stillReal: ['src/a.ts'],
      readyTooEarly: { atStep: 1, of: 3 },
      likelyCause: ['unanswered-requests', 'logged-errors'],
    });

    expect(printed).toContain(
      '3 requests had no mock. Paste these rules into .sherlo/scenes/data/<thing>.mocks.ts:'
    );
    expect(printed).toContain(
      "mockRequest({ method: 'GET', url: 'https://x.test/a' }, { body: /* fill in */ })"
    );
    expect(printed).toContain(
      'mockRequest({ method: \'POST\', operationName: \'Me\' }, { body: /* fill in */ })  // application/json, body {"query":"***"}'
    );
    expect(printed).toContain("url: 'https://x.test/it\\'s'");
    expect(printed.split("url: 'https://x.test/a'")).toHaveLength(2);
    expect(printed.indexOf("url: 'https://x.test/a'")).toBeLessThan(
      printed.indexOf('operationName')
    );
    expect(printed).toContain('Paste the rules, fill in each body, then capture again without');
    expect(printed).toContain(
      'The ready view showed after step 1 of 3, before the last step of the play ran.'
    );
    expect(printed).toContain('Likely cause: requests with no mock and errors the app logged.');
    expect(printed).not.toContain('src/a.ts');
    expect(printed).not.toContain('ran as real code');

    expect(neverReached({ discover: true })).toContain('No request went without a mock.');
    expect(neverReached({ discover: true, readyTooEarly: { atStep: 0, of: 1 } })).toContain(
      'The ready view showed before the first step of the play ran.'
    );

    const plain = neverReached({ unanswered, readyTooEarly: { atStep: 1, of: 3 } });
    expect(plain).not.toContain('mockRequest');
    expect(plain).not.toContain('ready view showed');
  });

  it('repeated refusals fold into one', () => {
    const subscriptions = {
      method: 'GET',
      url: 'https://api.adapty.io/api/v1/sdk/in-apps/purchase-containers/',
      library: 'react-native-adapty',
    };
    const sentry = { method: 'POST', url: 'https://ingest.sentry.io/api/1/envelope/' };

    const printed = neverReached({
      unanswered: [
        OFFLINE_CHECK,
        ...Array.from({ length: 700 }, () => subscriptions),
        ...Array.from({ length: 10 }, () => sentry),
      ],
    });

    expect(printed).toContain('711 requests had no mock, to 3 addresses');
    expect(printed).toContain(
      '700  GET https://api.adapty.io/api/v1/sdk/in-apps/purchase-containers/ from react-native-adapty'
    );
    expect(printed).toContain('from @sentry/react-native (by its host)');
    expect(printed).toContain('The app thinks it is offline');
    expect(printed).toContain(
      "mockRequest({ url: 'https://clients3.google.com/generate_204' }, { status: 204 })"
    );

    const few = neverReached({ unanswered: [OFFLINE_CHECK] });
    expect(few).toContain('1 request had no mock:');
    expect(few).toContain('GET https://clients3.google.com/generate_204');
    expect(few).toContain('Put each mock in .sherlo/scenes/data/<thing>.mocks.ts.');
  });

  it('the sign-in hint shows only when nothing else explains', () => {
    const hint = 'Nothing faked who is logged in';

    expect(neverReached()).toContain(hint);
    expect(neverReached()).toContain("Add a logged-in user to the scene's mocks.");
    expect(
      neverReached({ lastRun: { ending: 'captured', route: ['Inbox'], refused: 0 } })
    ).toContain(hint);
    expect(
      neverReached({ threw: { name: 'TypeError', message: 'boom' }, stillReal: ['src/a.ts'] })
    ).not.toContain('logged-in');
    expect(
      neverReached({
        stop: { kind: 'on-another-screen', screen: { words: ['Hi'], views: 1 } },
      })
    ).not.toContain(hint);
    expect(
      neverReached({ stop: { kind: 'covered', early: { afterMs: 4000, stuckOn: 'sign-in' } } })
    ).toContain(hint);
  });

  it('a stopped scene says what was on the screen', () => {
    const consent = neverReached({
      stop: {
        kind: 'covered',
        screen: { words: ['Before you continue', 'Accept all'], views: 9 },
        early: { afterMs: 4000, stuckOn: 'consent', button: 'Accept all' },
      },
    });
    expect(consent).toContain('The screen said: "Before you continue", "Accept all"');
    expect(consent).toContain('Sherlo stopped after 4.0s');
    expect(consent).toContain('play: [{ tap: { label: "Accept all" } }]');

    const blank = neverReached({ stop: { kind: 'blank', screen: { words: [], views: 0 } } });
    expect(blank).toContain('The screen drew no views.');
    expect(blank).toContain('sherlo capture --scene inbox--full --logs');
  });

  it('the report says what was saved and counted', () => {
    const picture = { path: 'out.png' };
    const stopped: CapturedScene = {
      kind: 'never-reached',
      sceneId: 'inbox--full',
      ready: 'r',
      stayedOn: ['Home'],
      stop: { kind: 'blank', screen: { words: [], views: 0 } },
    };

    expect(renderCapturedScene(CAPTURED, picture)).toContain('Picture saved to out.png');
    expect(renderCapturedScene(stopped, picture)).toContain('Picture saved to out.png');
    expect(renderCapturedScene(CAPTURED, { ...picture, error: 'no space' })).toContain(
      'No picture saved: no space'
    );
    const notCaptured: CapturedScene[] = [
      { kind: 'no-such-scene', sceneId: 'a', known: [] },
      { kind: 'never-reached', sceneId: 'a', ready: 'r', stayedOn: ['SignIn'] },
      { kind: 'restarted-mid-capture', sceneId: 'a', restarts: 2 },
      { kind: 'no-bundler', port: 8081 },
      { kind: 'no-app', port: 8081 },
    ];
    for (const ending of notCaptured) {
      expect(renderCapturedScene(ending, picture)).toContain(
        'No picture saved: the scene was not captured'
      );
      expect(scene(ending)).not.toContain('No picture saved');
    }

    expect(
      neverReached({
        loggedErrors: {
          messages: [
            { message: 'TypeError: a', times: 33 },
            { message: 'b', times: 1 },
          ],
          moreLeftOut: 3,
        },
      })
    ).toContain(
      'The app logged 5 different error messages during this scene:\n  TypeError: a (logged 33 times)\n  b\n  ... and 3 more\n'
    );
    expect(neverReached()).not.toContain('The app logged');

    for (const [restarts, times] of [
      [3, '3 times'],
      [1, '1 time'],
    ] as const) {
      expect(scene({ kind: 'restarted-mid-capture', sceneId: 'a', restarts })).toContain(
        `Scene a never finished: the app started over ${times} while Sherlo captured it`
      );
    }

    const partial = neverReached({
      loggedErrors: {
        messages: ['isAnonymous', 'ageRange'].map((field) => ({
          message: `A scene read "${field}" of a partial object, and the scene does not name it. Add it to the partial.`,
          times: 1,
        })),
        moreLeftOut: 0,
      },
    });
    expect(partial).toContain(
      '2 fields were read of a partial object that the scene does not name:'
    );
    expect(partial).toContain('isAnonymous: /* fill in */,\n     ageRange: /* fill in */,');
    expect(partial).not.toContain('different error message');

    expect(
      neverReached({
        threw: { name: 'TypeError', message: 'boom' },
        stillReal: ['src/a.ts', 'src/b.ts'],
      })
    ).toContain(
      "2 of the app's own modules ran as real code. The full list is in the capture's record in .sherlo/captures."
    );
  });

  it('a mock that was never used fails the scene, in words of its own', () => {
    const unused = scene({
      ...CAPTURED,
      threw: { name: 'UnusedMockError', message: 'noTeam() was never used' },
    });
    expect(unused).toContain('✖  inbox--full failed - a mock it declares was never used');
    expect(unused).toContain('noTeam() was never used');
    expect(unused).not.toContain('captured, the way a test run records it');
  });

  it('a crash gives its fix', () => {
    const shaped = neverReached({
      threw: {
        name: 'TypeError',
        message: 'Invalid attempt to destructure non-iterable instance',
        file: 'src/hooks/useIdentity.ts',
        line: 325,
      },
      crashCause: { dataPath: 'account.profiles.0.ageRange', gave: 'object', appExpects: 'list' },
    });
    expect(shaped).toContain('TypeError: Invalid attempt to destructure non-iterable instance');
    expect(shaped).toContain('at src/hooks/useIdentity.ts:325');
    expect(shaped).toContain(
      'A fake gave account.profiles.0.ageRange as an object, and the app reads it as a list.'
    );
    expect(shaped).toContain('Fix: give account.profiles.0.ageRange as a list');

    const atBoot = scene({
      kind: 'crashed-at-boot',
      sceneId: 'inbox--full',
      error: { name: 'Error', message: 'boom', file: 'App.tsx', line: 3 },
    });
    expect(atBoot).toContain("inbox--full never booted - the app's own code threw at start");
    expect(atBoot).toContain('Error: boom (App.tsx:3)');

    const midway = scene({
      kind: 'crashed-mid-capture',
      sceneId: 'inbox--full',
      error: { name: 'TypeError', message: 'boom' },
    });
    expect(midway).toContain('inbox--full failed after it booted');
    expect(midway).toContain('TypeError: boom');
    expect(scene({ kind: 'crashed-mid-capture', sceneId: 'a' })).toContain(
      'The app said nothing before it died - a native crash, or the app was closed.'
    );
  });

  it('a bundle that does not build names its place', () => {
    const printed = scene({
      kind: 'bundle-does-not-build',
      sceneId: 'a',
      failure: {
        kind: 'unresolved-import',
        message: 'Unable to resolve "scenes/mocks/flags"',
        file: 'src/screens/Chat/Chat.scenes.tsx',
        line: 11,
        column: 23,
        frame: ["> 11 | import { flags } from 'scenes/mocks/flags';"],
        importPath: 'scenes/mocks/flags',
      },
    });

    expect(printed).toContain('src/screens/Chat/Chat.scenes.tsx:11:23');
    expect(printed).toContain("> 11 | import { flags } from 'scenes/mocks/flags';");
  });

  it('it names a fake the app did not use, and why', () => {
    const printed = neverReached({
      mockNotApplied: [{ module: 'components/chat/client', why: 'bundler-had-not-seen-it' }],
      answerFindings: [
        { kind: 'field-missing', operation: 'Me', path: 'me.name', expected: 'String' },
        { kind: 'typename-missing', operation: 'Me', path: 'me.photo', expected: 'Picture' },
        { kind: 'typename-matches-no-fragment', operation: 'Me', path: 'me', expected: 'User' },
        { kind: 'no-query-text', operation: 'Feed' },
        { kind: 'field-extra', operation: 'Me', path: 'me.age' },
        { kind: 'field-wrong-type', operation: 'Me', path: 'me.pets', expected: 'a list' },
      ],
    });

    expect(printed).toContain('1 module fake declared, did not apply:');
    expect(printed).toContain('components/chat/client');
    expect(printed).toContain('the bundler had not seen the module when it started: restart it');
    expect(printed).toContain('Mock answers the app could not use:');
    expect(printed).toContain('Me at me.name: the mock answer has no such field (expected String)');
    expect(printed).toContain(
      'Me at me.photo: the mock answer has no __typename (expected Picture)'
    );
    expect(printed).toContain("__typename: 'Picture',");
    expect(printed).toContain('its __typename matches no fragment of the query (expected User)');
    expect(printed).toContain('Feed: not checked, the request sent no query text');
    expect(printed).toContain(
      'Me at me.age: the mock answer has a field the query did not ask for'
    );
    expect(printed).toContain(
      'Me at me.pets: the mock answer has the wrong type (expected a list)'
    );
  });

  it('it says what changed since the last run', () => {
    const printed = neverReached({
      stayedOn: ['ChatStack', 'ChatList'],
      lastRun: { ending: 'never-reached', route: ['ChatStack', 'ChatList'], refused: 0 },
      unanswered: [{ method: 'GET', url: '/a' }],
    });

    expect(printed).toContain('Since the last run of this scene:');
    expect(printed).toContain('refused  was 0, now 1');
    expect(printed).not.toContain('route');
    expect(neverReached()).not.toContain('Since the last run');
  });

  it('a let-through request is warned about', () => {
    const printed = scene({
      ...CAPTURED,
      letThrough: [{ method: 'GET', url: 'https://api.kindred.example/v1/feed' }],
    });

    expect(printed).toContain('1 real request was made, so the picture may change between runs');
    expect(printed).toContain(
      "mockRequest({ method: 'GET', url: 'https://api.kindred.example/v1/feed' }"
    );
    expect(scene(CAPTURED)).not.toContain('real request');
  });

  it('a missed play step is named', () => {
    const missed = (tap: string) =>
      scene({
        kind: 'play-target-missing',
        sceneId: 'inbox--full',
        route: ['SignIn'],
        done: [
          { longPress: 'row' },
          { longPress: 'text "Ada"' },
          { type: 'search' },
          { swipe: 'row', direction: 'left' },
        ],
        missing: { tap },
        limitMs: 10_000,
      });

    const byId = missed('Inbox');
    expect(byId).toContain('tap Inbox found no view with that testID within 10s.');
    expect(byId).toContain('long-press testID "row"');
    expect(byId).toContain('long-press text "Ada"');
    expect(byId).toContain('type testID "search"');
    expect(byId).toContain('swipe left testID "row"');

    const byText = missed('text "Row"');
    expect(byText).toContain('tap Row found no view with that text within 10s.');
    expect(byText).not.toContain('tap Row found no view with that testID');
  });

  it('an unknown outcome counts as failed', () => {
    const line = (ending: string) =>
      renderSceneRunLine({ sceneId: 'a', ending, refused: 0 }).join('\n');

    expect(line('something-new')).toBe('✖  a failed (something-new)');
    expect(line('crashed-at-boot')).toBe('✖  a failed (crashed-at-boot)');
    expect(outcomeOf('something-new')).toBe('failed');
    expect(
      renderSceneRunLine({
        sceneId: 'a',
        ending: 'scene',
        launchMs: 1400,
        readyMs: 2100,
        settledMs: 600,
        refused: 0,
      })[0]
    ).toBe('✔  a captured · launched in 1.4s · ready in 2.1s · settled in 0.6s');
    expect(
      renderSceneRunLine({ sceneId: 'a', ending: 'never-reached', ready: 'x', refused: 2 })[0]
    ).toBe('✖  a never reached - no view x showed · 2 refused');

    const summary = renderAllScenesSummary({
      folder: '.sherlo/captures',
      captured: 2,
      neverSettled: 1,
      neverReached: 0,
      failed: 4,
    });
    expect(summary[1]).toBe('7 scenes: 2 captured, 1 never settled, 0 never reached, 4 failed');
    expect(summary[2]).toContain('.sherlo/captures');
  });

  it('an unknown story id lists the nearest ones', () => {
    const printed = renderCapturedStory({
      kind: 'no-such-story',
      storyId: 'a-button--primary',
      known: ['x--y', 'a-button--secondary', 'a-card--primary', 'a-button--primaryy', 'q--r'],
    });

    expect(printed.filter((line) => line.startsWith('  '))).toEqual([
      '  a-button--primaryy',
      '  a-button--secondary',
      '  a-card--primary',
      '  x--y',
      '  ... and 1 more',
    ]);
    expect(printed.join('\n')).toContain('npx sherlo capture --list');
  });
});
