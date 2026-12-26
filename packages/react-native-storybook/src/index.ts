import checkSdkCompatibility from './checkSdkCompatibility';
import { send, startTheLine } from './connection/appLine';
import { JS_MODULE_VERSION } from './sdk-compatibility.json';
import SherloModule from './SherloModule';
import { loadSealedCore } from './coreLoading/loadSealedCore';

export {
  isRunningVisualTests,
  isStorybookMode,
  openStorybook,
  mock,
  mockRequest,
  mockClock,
  startState,
} from './publicCalls';
export type {
  DeepPartial,
  HttpMethod,
  MockDeclaration,
  ModuleMockDeclaration,
  NetworkMockDeclaration,
  NetworkRule,
  RequestAnswer,
  RequestMatcher,
  SherloParameters,
  SocketAnswer,
  SocketMatcher,
  SocketRule,
  StartState,
  StorybookViewMode,
} from './interface';

// The sealed core loads first, in every mode, so everything after it finds it installed. It never
// throws: with no core, Sherlo's features are off and the rest of the SDK still works.
loadSealedCore();

try {
  installSherloIntegration();
} catch (_) {}

function installSherloIntegration(): void {
  const isTesting = SherloModule.getMode() === 'testing';

  // The line starts in every mode: a bundler's `sherlo open` and `sherlo capture` reach an app that
  // is not in testing mode over it. Starting it sends this JavaScript's `hello`, and nothing else.
  startTheLine();

  if (isTesting) {
    send({ action: 'JS_EVAL_COMPLETE', jsVersion: JS_MODULE_VERSION });

    // Run SDK compatibility check BEFORE sending WITHSTORYBOOK_APPLIED.
    // checkSdkCompatibility() is idempotent: a second call from getStorybook.tsx returns
    // the cached result without calling sendNativeError again.
    let isSdkCompatible: boolean | null = null;
    try {
      isSdkCompatible = checkSdkCompatibility();
    } catch (_) {}

    // Only send WITHSTORYBOOK_APPLIED when SDK is compatible, so the runner reads the
    // compatibility error (NATIVE_ERROR) in place of a setup that looks in place.
    if ((global as any).__sherloWithStorybookApplied === true && isSdkCompatible !== false) {
      try {
        send({ action: 'WITHSTORYBOOK_APPLIED' });
      } catch (_) {}
    }
    if ((global as any).__sherloStorybookDisabledFlag === true) {
      try {
        send({ action: 'WITHSTORYBOOK_DISABLED' });
      } catch (_) {}
    }
  }
}

// The slot of the early-boot module: empty here, and answered with the early-boot module
// (./sceneBoot) only by Sherlo's bundler config on a project with scenes, which also has Metro run
// it before the app's entry. So a bundle with scenes off holds no scene code. Imported last, so a
// scene file the early-boot module requires, which imports this module back, finds every export
// above already in place. It switches the scene on once, however many copies of the SDK the app
// imports.
import './sceneBootSlot';
