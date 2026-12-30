/**
 * WHAT AN APP LOADS WHEN IT IMPORTS THE SDK: every file and package reached from an entry by the
 * imports the compiled code keeps. A module added to an app's start shows here as a changed list.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { importedModules } from './importedModules';

const SRC = path.join(__dirname, '..');
const EXTENSIONS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx', '.js', '.json'];

describe('what an app loads', () => {
  it("the SDK's entry reaches exactly these files and packages", () => {
    expect(reachedFrom('index.ts')).toEqual({
      files: [
        'SherloModule.ts',
        'appMetadata/index.ts',
        'bundledScenes.ts',
        'bundlerOrigin/index.ts',
        'captureLaunch.ts',
        'checkSdkCompatibility/index.ts',
        'componentNames/index.ts',
        'connection/appLine.ts',
        'connection/index.ts',
        'constants/index.ts',
        'coreLoading/index.ts',
        'coreLoading/loadSealedCore.ts',
        'coreLoading/sceneCalls.ts',
        'developmentTraffic/index.ts',
        'fatalErrorWatch/index.ts',
        'focusedField/index.ts',
        'helpers/RunnerBridge/actions/index.ts',
        'helpers/RunnerBridge/actions/log.ts',
        'helpers/RunnerBridge/captureLogSink.ts',
        'helpers/RunnerBridge/index.ts',
        'helpers/RunnerBridge/runnerBridge.ts',
        'helpers/RunnerBridge/types.ts',
        'helpers/announceAppShowsWhatItTests.ts',
        'helpers/hideErrorOverlay.ts',
        'helpers/index.ts',
        'helpers/reportStorybookLoaded.ts',
        'index.ts',
        'isExpoGo/index.ts',
        'isRunningVisualTests.ts',
        'isStorybookMode/index.ts',
        'loggedErrors/index.ts',
        'mocking/activateStoryMocks.ts',
        'mocking/clock.ts',
        'mocking/createMockable.ts',
        'mocking/declaredImports.ts',
        'mocking/denyList.ts',
        'mocking/graphqlAnswerCheck.ts',
        'mocking/graphqlQueryText.ts',
        'mocking/index.ts',
        'mocking/mergeDefinitions.ts',
        'mocking/mergeMocks.ts',
        'mocking/mockDeclaration.ts',
        'mocking/network.ts',
        'mocking/networkDeclaration.ts',
        'mocking/networkFetch.ts',
        'mocking/networkNative.ts',
        'mocking/networkRequestText.ts',
        'mocking/networkRules.ts',
        'mocking/networkSocket.ts',
        'mocking/networkXhr.ts',
        'mocking/overlay.ts',
        'mocking/refusedRequest.ts',
        'mocking/registry.ts',
        'mocking/requestsInFlight.ts',
        'mocking/startState.ts',
        'mocking/stillReal.ts',
        'mocking/storyMocksOf.ts',
        'mocking/types.ts',
        'mocking/unusedFakeLine.ts',
        'nativeRecording/index.ts',
        'nativeTouch/index.ts',
        'neverSettled/index.ts',
        'openStorybook.ts',
        'playSteps/index.ts',
        'playSteps/touch.ts',
        'publicCalls.ts',
        'reachedScreen/index.ts',
        'runnerWalk/index.ts',
        'sceneBootSlot.ts',
        'sdk-compatibility.json',
        'sealedCore/index.ts',
        'sealedCore/seam.ts',
        'settleClock/index.ts',
        'specs/NativeSherloModule.ts',
        'specs/index.ts',
        'storyErrors/index.ts',
        'storyMocks/index.ts',
        'storyReady/index.ts',
        'storybook/index.ts',
        'storybook/storybookFacts.ts',
        'storybook/storybookReads.ts',
        'tapReach/index.ts',
        'textInputCommands/index.ts',
        'typeInto.ts',
        'types/index.ts',
        'types/types.ts',
        'visibleViews/index.ts',
      ],
      packages: [
        'base-64',
        'expo-constants',
        'react-native',
        'react-native-safe-area-context',
        'react-native/Libraries/Components/TextInput/AndroidTextInputNativeComponent',
        'react-native/Libraries/Components/TextInput/RCTMultilineTextInputNativeComponent',
        'react-native/Libraries/Components/TextInput/RCTSingelineTextInputNativeComponent',
        'utf8',
      ],
    });
  });

  it("Storybook's entry reaches exactly these files and packages", () => {
    expect(reachedFrom('getStorybook/index.ts')).toEqual({
      files: [
        'SherloModule.ts',
        'appMetadata/index.ts',
        'bundledScenes.ts',
        'bundlerOrigin/index.ts',
        'captureLaunch.ts',
        'captureTransport/index.ts',
        'checkSdkCompatibility/index.ts',
        'componentNames/index.ts',
        'connection/appLine.ts',
        'connection/index.ts',
        'constants/index.ts',
        'coreLoading/index.ts',
        'coreLoading/loadSealedCore.ts',
        'coreLoading/sceneCalls.ts',
        'developmentTraffic/index.ts',
        'fatalErrorWatch/index.ts',
        'focusedField/index.ts',
        'getStorybook/components/SherloStoryErrorBoundary.tsx',
        'getStorybook/components/TestingMode/Storybook.tsx',
        'getStorybook/components/TestingMode/TestingMode.tsx',
        'getStorybook/components/TestingMode/index.ts',
        'getStorybook/components/TestingMode/setupErrorSilencing.ts',
        'getStorybook/components/TestingMode/useTestAllStories/index.ts',
        'getStorybook/components/TestingMode/useTestAllStories/useSetInitialTestingData.ts',
        'getStorybook/components/TestingMode/useTestAllStories/useTestAllStories.tsx',
        'getStorybook/components/TestingMode/useTestAllStories/useTestStory.tsx',
        'getStorybook/components/index.ts',
        'getStorybook/getStorybook.tsx',
        'getStorybook/helpers/getStorybookComponent.ts',
        'getStorybook/helpers/index.ts',
        'getStorybook/hooks/index.ts',
        'getStorybook/hooks/useHideSplashScreen.ts',
        'getStorybook/index.ts',
        'getStorybook/sherloAnnotation.tsx',
        'helpers/RunnerBridge/actions/index.ts',
        'helpers/RunnerBridge/actions/log.ts',
        'helpers/RunnerBridge/captureLogSink.ts',
        'helpers/RunnerBridge/index.ts',
        'helpers/RunnerBridge/runnerBridge.ts',
        'helpers/RunnerBridge/types.ts',
        'helpers/announceAppShowsWhatItTests.ts',
        'helpers/hideErrorOverlay.ts',
        'helpers/index.ts',
        'helpers/reportStorybookLoaded.ts',
        'isExpoGo/index.ts',
        'localScroll/index.ts',
        'loggedErrors/index.ts',
        'metadata/index.tsx',
        'mocking/activateStoryMocks.ts',
        'mocking/clock.ts',
        'mocking/createMockable.ts',
        'mocking/declaredImports.ts',
        'mocking/denyList.ts',
        'mocking/graphqlAnswerCheck.ts',
        'mocking/graphqlQueryText.ts',
        'mocking/index.ts',
        'mocking/mergeDefinitions.ts',
        'mocking/mergeMocks.ts',
        'mocking/mockDeclaration.ts',
        'mocking/network.ts',
        'mocking/networkDeclaration.ts',
        'mocking/networkFetch.ts',
        'mocking/networkNative.ts',
        'mocking/networkRequestText.ts',
        'mocking/networkRules.ts',
        'mocking/networkSocket.ts',
        'mocking/networkXhr.ts',
        'mocking/overlay.ts',
        'mocking/refusedRequest.ts',
        'mocking/registry.ts',
        'mocking/requestsInFlight.ts',
        'mocking/startState.ts',
        'mocking/stillReal.ts',
        'mocking/storyMocksOf.ts',
        'mocking/types.ts',
        'mocking/unusedFakeLine.ts',
        'nativeRecording/index.ts',
        'nativeTouch/index.ts',
        'neverSettled/index.ts',
        'normalizeStack/index.ts',
        'openStoryChannel.ts',
        'playSteps/index.ts',
        'playSteps/touch.ts',
        'reachedScreen/index.ts',
        'reloadAfterEdit/index.ts',
        'runnerWalk/index.ts',
        'sdk-compatibility.json',
        'sealedCore/index.ts',
        'sealedCore/seam.ts',
        'settleClock/index.ts',
        'specs/NativeSherloModule.ts',
        'specs/index.ts',
        'storyErrors/index.ts',
        'storyMocks/index.ts',
        'storyOfTheApp.tsx',
        'storyReady/index.ts',
        'storybook/index.ts',
        'storybook/storybookFacts.ts',
        'storybook/storybookReads.ts',
        'tapReach/index.ts',
        'textInputCommands/index.ts',
        'typeInto.ts',
        'types/index.ts',
        'types/types.ts',
        'visibleViews/index.ts',
      ],
      packages: [
        '@storybook/react-native-theming',
        'base-64',
        'deepmerge',
        'expo-constants',
        'expo-splash-screen',
        'its-fine',
        'react',
        'react-native',
        'react-native-bootsplash',
        'react-native-safe-area-context',
        'react-native-splash-screen',
        'react-native/Libraries/Components/TextInput/AndroidTextInputNativeComponent',
        'react-native/Libraries/Components/TextInput/RCTMultilineTextInputNativeComponent',
        'react-native/Libraries/Components/TextInput/RCTSingelineTextInputNativeComponent',
        'utf8',
      ],
    });
  });

  it("the SDK's entry reaches nothing of the Storybook screens", () => {
    const screens = reachedFrom('index.ts').files.filter((file) =>
      file.startsWith('getStorybook/')
    );

    expect(screens).toEqual([]);
  });
});

function reachedFrom(entry: string): { files: string[]; packages: string[] } {
  const files = new Set([path.join(SRC, entry)]);
  const packages = new Set<string>();

  // A Set's iteration also visits what is added to it on the way.
  for (const file of files) {
    if (!/\.tsx?$/.test(file)) {
      continue;
    }

    for (const specifier of importedModules(file, { skipTypeOnly: true })) {
      if (specifier.startsWith('.')) {
        files.add(resolved(file, specifier));
      } else {
        packages.add(specifier);
      }
    }
  }

  return {
    files: [...files].map((file) => path.relative(SRC, file)).sort(),
    packages: [...packages].sort(),
  };
}

function resolved(from: string, specifier: string): string {
  const base = path.resolve(path.dirname(from), specifier);
  const found = EXTENSIONS.map((extension) => base + extension).find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()
  );
  if (!found) {
    throw new Error(`${path.relative(SRC, from)} imports ${specifier}, which is no file`);
  }
  return found;
}
