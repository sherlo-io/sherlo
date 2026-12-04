/**
 * The recorder (metro/polyfill.js) installs on the phone alone. The quick check replays the same
 * bundle, the polyfill in it, and its Sherlo module says `isReplay` in its constants, which a phone
 * never sets: there the recorder installs nothing, so it never walks the replay's own globals and
 * stand-ins, whose reads the replay would then have to answer. A launch that asks for no recorder
 * (`noRecorder`: an app the recorder breaks must still run) is left out the same way.
 */
import { startStoryRecording, storyRecordingOf } from '../nativeRecording';

import {
  FABRIC_RENDERER,
  registrySource,
  rendererSource,
  TURBO_MODULE_REGISTRY,
} from './nativeRoadFiles';
import { forgetTheRecorder, nativeFunction, runFile, startAppIn } from './recordingApp';

afterEach(forgetTheRecorder);

// A phone-like load in testing mode: a native global, a native module the bundle looks up and
// calls, and Sherlo's module saying `sdkConstants` beside the mode. What the story then holds.
function loadAndCall(sdkConstants?: Record<string, unknown>) {
  const logger = nativeFunction((text: string) => `logged ${text}`);
  const clipboard = { getString: () => 'copied' };
  const app = startAppIn(
    'testing',
    'new',
    { nativeLogger: logger, nativeModulesOfTheTest: { Clipboard: clipboard } },
    { sdkConstants }
  );
  runFile(app, FABRIC_RENDERER, rendererSource);
  const looked = runFile(app, TURBO_MODULE_REGISTRY, registrySource).get('Clipboard');
  startStoryRecording('notes--copied');
  expect(looked.getString()).toBe('copied');
  expect(app.fakeGlobal.nativeLogger('hi')).toBe('logged hi');
  return { app, logger, looked, clipboard, recording: storyRecordingOf('notes--copied') };
}

// The recorder as it installs on a phone: it stands in for the native global and the module and
// writes down the call.
function expectRecordedAsOnAPhone(loaded: ReturnType<typeof loadAndCall>) {
  expect(loaded.app.fakeGlobal.__sherloNativeRecorder).toBeDefined();
  expect(loaded.app.fakeGlobal.nativeLogger).not.toBe(loaded.logger);
  expect(loaded.looked).not.toBe(loaded.clipboard);
  expect(loaded.recording?.nativeCalls).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ module: 'Clipboard', method: 'getString', answer: 'copied' }),
      expect.objectContaining({ module: 'nativeLogger', method: 'apply', answer: 'logged hi' }),
    ])
  );
}

// No recorder: nothing installed, nothing wrapped, nothing recorded. The bundle holds the very
// values native gave, never a stand-in.
function expectLeftAlone(loaded: ReturnType<typeof loadAndCall>) {
  expect(loaded.app.fakeGlobal.__sherloNativeRecorder).toBeUndefined();
  expect(loaded.app.fakeGlobal.__sherloNativeRoad).toBeUndefined();
  expect(loaded.app.fakeGlobal.nativeLogger).toBe(loaded.logger);
  expect(loaded.looked).toBe(loaded.clipboard);
  expect(loaded.recording).toBeUndefined();
}

describe('the recorder in the quick check replay', () => {
  it('a recorder whose Sherlo module says it replays installs nothing, wraps nothing and records nothing', () => {
    expectLeftAlone(loadAndCall({ isReplay: true }));
  });

  it('a recorder whose Sherlo module says nothing of a replay installs and records as on a phone', () => {
    expectRecordedAsOnAPhone(loadAndCall());
  });

  it('a recorder whose Sherlo module says it does not replay installs and records as on a phone', () => {
    expectRecordedAsOnAPhone(loadAndCall({ isReplay: false }));
  });

  it('a launch that asks for no recorder installs nothing, wraps nothing and records nothing', () => {
    expectLeftAlone(loadAndCall({ noRecorder: true }));
  });

  it('a launch that does not ask records as before', () => {
    expectRecordedAsOnAPhone(loadAndCall({ noRecorder: false }));
  });

  it('a launch that asked for no recorder still has none after the app loads its code again', () => {
    loadAndCall({ noRecorder: true });
    forgetTheRecorder();
    // Native says the same at every start of the JavaScript, as the process keeps the argument.
    expectLeftAlone(loadAndCall({ noRecorder: true }));
  });

  it('a story shown with no recorder sends its picture with no recording', () => {
    const loaded = loadAndCall({ noRecorder: true });

    startStoryRecording('notes--second');
    // The picture moment reads the story's recording: with no recorder there is none to send.
    expect(() => storyRecordingOf('notes--second')).not.toThrow();
    expect(storyRecordingOf('notes--second')).toBeUndefined();
    expect(loaded.app.fakeGlobal.nativeLogger('again')).toBe('logged again');
  });
});
