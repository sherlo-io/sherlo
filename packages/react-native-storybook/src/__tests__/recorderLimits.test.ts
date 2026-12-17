/**
 * Where the recorder (metro/polyfill.js) grows without bound on a value an app hands native: each
 * test hands one shape of value to a fake native method and measures what the recorder keeps.
 */
import { startStoryRecording, storyRecordingOf } from '../nativeRecording';

import { forgetTheRecorder, nativeFunction, startAppIn } from './recordingApp';

afterEach(forgetTheRecorder);

// An app whose native `store.take` answers 'taken' and keeps what it was handed.
function appWithNativeStore() {
  const handed: unknown[] = [];
  const store = Object.create(null);
  store.take = nativeFunction((value: unknown) => {
    handed.push(value);
    return 'taken';
  });
  const app = startAppIn('testing', 'new', { store });
  return { native: app.fakeGlobal.store, handed };
}

// The entries of the story's recording for the calls of `store.take`: each is an `apply` on the
// method's handle, its arguments as [this, [the values handed over]].
function takeCallsOf(storyId: string) {
  return (storyRecordingOf(storyId)?.nativeCalls ?? []).filter(
    (call) => call.method === 'apply' && call.module === '#1'
  );
}

describe('where the recorder grows without bound', () => {
  it('a value nested deeper than the recorder depth limit is recorded cut at the limit, and native still gets the whole value', () => {
    const { native, handed } = appWithNativeStore();
    startStoryRecording('limits--depth');
    let value: any = { bottom: true };
    for (let level = 0; level < 30; level++) value = { inner: value };
    native.take(value);

    const [entry] = takeCallsOf('limits--depth');
    const recorded = entry.args[1][0];
    let walked: any = recorded;
    let levels = 0;
    while (walked && typeof walked === 'object' && 'inner' in walked) {
      walked = walked.inner;
      levels++;
    }
    expect(levels).toBe(12);
    expect(walked).toEqual({ $unserialisable: 'too deep' });
    expect(JSON.stringify(recorded)).not.toContain('bottom');

    let whole: any = handed[0];
    let nativeLevels = 0;
    while (whole.inner) {
      whole = whole.inner;
      nativeLevels++;
    }
    expect(nativeLevels).toBe(30);
    expect(whole.bottom).toBe(true);
  });

  it('a small value shared along many paths is written out once for every path', () => {
    const { native } = appWithNativeStore();
    startStoryRecording('limits--shared');
    const levels = 10;
    let value: any = { leaf: true };
    for (let level = 1; level < levels; level++) value = { a: value, b: value, c: value, d: value };
    const objects = levels;
    native.take(value);

    const [entry] = takeCallsOf('limits--shared');
    expect(JSON.stringify(entry).length).toBeGreaterThan(100000 * objects);
  });

  it('a value nested thousands deep stops the recorder and the app call is still answered', () => {
    const { native, handed } = appWithNativeStore();
    startStoryRecording('limits--thousands');
    let value: any = { bottom: true };
    for (let level = 0; level < 20000; level++) value = { inner: value };

    expect(native.take(value)).toBe('taken');
    expect(handed).toHaveLength(1);
    expect(storyRecordingOf('limits--thousands')?.blindRoads).toContainEqual(
      expect.objectContaining({ kind: 'jsiGlobal', name: 'recorderStopped' })
    );
  });

  it('a story with thousands of calls keeps every one of them in memory until the story is read', () => {
    const { native } = appWithNativeStore();
    startStoryRecording('limits--calls');
    for (let call = 0; call < 20000; call++) native.take(call);

    expect(takeCallsOf('limits--calls')).toHaveLength(20000);
  });
});
