/**
 * LOADING THE SEALED CORE: once per launch, in every mode, when the SDK is imported.
 *
 * The core is not part of the app's JavaScript bundle. Native code picks it - a core Sherlo signed,
 * from the app's storage folder, or else the one shipped inside the SDK - and hands its source over
 * through the synchronous `loadCore()`. It is evaluated here, checked for the seam this SDK speaks,
 * and installed with the host (./seam).
 *
 * Nothing here ever throws. No core - a native build with no loader, a core that throws, a core of
 * another seam - leaves Storybook rendering and mocking working, with Sherlo's own features off:
 * every feature that needs the core asks getSealedCore() first. In testing mode the missing core
 * also fails the compatibility check (../checkSdkCompatibility), so a run never goes on silently.
 */
import { NativeModules } from "react-native";
import TurboModule from "../specs/NativeSherloModule";
import SherloModule from "../SherloModule";
import RunnerBridge from "../helpers/RunnerBridge";
import { setCaptureLogSink } from "../helpers/RunnerBridge/captureLogSink";
import { bundlerOrigin } from "../bundlerOrigin";
import { clearStoryError, readStoryError } from "../getStorybook/storyErrorRegistry";
import { STORY_ERROR_FALLBACK_TEXT } from "../constants";
import { readStorybookChannel } from "../getStorybook/storybookReads";
import { readStorybookFacts } from "../getStorybook/storybookFacts";
import { activateMocksForStory } from "../getStorybook/storyMockActivation";
import { mergeStoryMocks } from "../mocking/mergeMocks";
import type { StoryMocks } from "../mocking/mockDeclaration";
import { clearMocks } from "../mocking";
import { collectAppMetadata, providerFirstRenderedAt } from "../appMetadata";
import { storyOfTheAppFiber } from "../componentNames";
import { sherloFetch } from "../mocking/network";
import { answerFindings, unansweredRequests } from "../mocking/networkRules";
import { stillRealModulesOfStory } from "../mocking/stillReal";
import { storyRecordingOf } from "../nativeRecording";
import { proveReadyAgain, stabilizeOnceReady } from "../storyReady";
import { sceneCallsForTheCore } from "./sceneCalls";
import type { CoreReport, SealedCore, SealedCoreHost } from "./seam";

/** The number of the contract (./seam) this SDK speaks. A core of any other is never installed. */
const SEAM_THIS_SDK_SPEAKS = 3;

/** What native code's `loadCore()` answers, as JSON (SherloCoreLoader on iOS and Android). */
type NativeCorePick =
  | {
      source: string;
      origin: "override" | "shipped";
      /** The version the core's header names. */
      version: string | null;
      /** Why a core in the storage folder was refused, when one was. */
      reason: string | null;
    }
  | {
      source: null;
      origin: "none";
      version: null;
      /** Why there is no core at all. */
      reason: string;
    };

type LoadedCore =
  | {
      core: SealedCore;
      origin: "override" | "shipped";
      version: string | null;
      whyThereIsNoCore: null;
    }
  | { core: null; whyThereIsNoCore: string };

let loadedCore: LoadedCore | undefined;

/** Load the core, the first time it is asked for; every later call answers the same. */
export function loadSealedCore(): LoadedCore {
  if (!loadedCore) loadedCore = loadOnce();
  return loadedCore;
}

/** The installed core, or null when there is none and Sherlo's features are off. */
export function getSealedCore(): SealedCore | null {
  return loadSealedCore().core;
}

/**
 * Which core ran in this launch, as START reports it to the runner: where the JS core came from,
 * its version and the C core's. Origin `none` when no JS core was installed. Outside testing mode
 * there is no run to tell, so nothing.
 */
export function reportWhichCoreRan(): CoreReport | undefined {
  if (SherloModule.getMode() !== "testing") return undefined;

  const loaded = loadSealedCore();
  const cVersion = SherloModule.getCompiledCoreVersion();
  if (!loaded.core) return { origin: "none", version: null, cVersion };
  return { origin: loaded.origin, version: loaded.version, cVersion };
}

function loadOnce(): LoadedCore {
  try {
    const nativeModule = TurboModule ?? NativeModules.SherloModule;
    if (typeof nativeModule?.loadCore !== "function") {
      // Expo Go, or a native build from before the loader. Not worth a warning outside a run:
      // testing mode reports it through the compatibility check.
      return { core: null, whyThereIsNoCore: "This native build of Sherlo has no core loader." };
    }

    const pick = JSON.parse(nativeModule.loadCore()) as NativeCorePick;
    if (!pick.source) return withoutCore(`Sherlo found no core to run: ${pick.reason}`);

    // Indirect eval runs the source in global scope, where the core puts __SHERLO_CORE__. Hermes
    // runs source, so one core file fits every Hermes version.
    // eslint-disable-next-line no-eval
    (0, eval)(pick.source);

    const core = globalThis.__SHERLO_CORE__;
    if (!core) return withoutCore("Sherlo's core put nothing on __SHERLO_CORE__.");
    if (core.seam !== SEAM_THIS_SDK_SPEAKS) {
      return withoutCore(
        `Sherlo's core speaks seam ${core.seam}, and this SDK speaks seam ${SEAM_THIS_SDK_SPEAKS}.`,
      );
    }

    core.install(hostForTheCore());
    return { core, origin: pick.origin, version: pick.version, whyThereIsNoCore: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return withoutCore(`Sherlo's core failed to load: ${message}`);
  }
}

function withoutCore(why: string): LoadedCore {
  console.warn(`@sherlo/react-native-storybook: ${why} Sherlo's features are off.`);
  return { core: null, whyThereIsNoCore: why };
}

/**
 * The longest a reload waits for the JavaScript to go idle. An app that never idles (an endless
 * animation) still reloads.
 */
const RELOAD_IDLE_WAIT_MS = 1000;

/**
 * Runs `reload` once the JavaScript is idle, never at once. A reload asked mid-render - a story
 * sent within about 100 ms of START, during Storybook's first commit - tears down the JavaScript
 * while a render of it still runs, and a release app crashes on it.
 */
function onceIdle(reload: () => void): void {
  // React Native's own idle callback, read as the reload is asked: a runtime may have none.
  const { requestIdleCallback } = globalThis as {
    requestIdleCallback?: (callback: () => void, options: { timeout: number }) => void;
  };
  if (typeof requestIdleCallback === "function") {
    requestIdleCallback(() => reload(), { timeout: RELOAD_IDLE_WAIT_MS });
  } else {
    setTimeout(reload, 0);
  }
}

/** Native code as the core reaches it: its two reloads of the JavaScript wait until it is idle. */
function nativeForTheCore(): SealedCoreHost["native"] {
  return {
    ...SherloModule,
    openTesting: (storyId, config) => onceIdle(() => SherloModule.openTesting(storyId, config)),
    reloadJavaScript: () => onceIdle(() => SherloModule.reloadJavaScript()),
  };
}

/** Everything the core may reach. It imports nothing, so this is all of it. */
function hostForTheCore(): SealedCoreHost {
  return {
    // A scene that says when it is ready is stilled only once it is (../storyReady).
    native: stabilizeOnceReady(nativeForTheCore()),
    runner: {
      // START is built inside the core; the SDK adds which core ran to it on its way to the runner.
      // Outside testing mode the report is undefined, and a line written as JSON leaves it out.
      send: (message) =>
        message.action === "START"
          ? RunnerBridge.send({ ...message, core: reportWhichCoreRan() })
          : RunnerBridge.send(message),
      log: RunnerBridge.log,
    },
    bundlerOrigin,
    storyErrors: {
      read: readStoryError,
      clear: clearStoryError,
      fallbackText: STORY_ERROR_FALLBACK_TEXT,
    },
    // The scenes, and the calls that capture one: its steps, its ready rule, its route, its clock.
    ...sceneCallsForTheCore(),
    storybookFacts: readStorybookFacts,
    storybookChannel: () => readStorybookChannel().value,
    activateMocksForStory,
    stillRealModulesOfStory,
    unansweredRequestsOfStory: unansweredRequests,
    storyRecordingOf,
    answerFindings,
    // The core clears a scene's mocks when it is done with it - a capture, once its record is read -
    // and the next capture of the scene still on screen proves it ready again (../storyReady).
    clearMocks: () => {
      clearMocks();
      proveReadyAgain();
    },
    // The seam keeps a story's mocks opaque; what the core hands back here is what the story's
    // parameters handed it, so it is read as the SDK's own again.
    mergeStoryMocks: (global, meta, story) =>
      mergeStoryMocks(global as StoryMocks, meta as StoryMocks, story as StoryMocks),
    collectAppMetadata,
    providerFirstRenderedAt,
    storyOfTheAppFiber,
    setCaptureLogSink,
    warn: (message) => console.warn(message),
    // Sherlo's own fetch is the real one from before any story's mock wrapped it.
    fetch: sherloFetch,
  };
}
