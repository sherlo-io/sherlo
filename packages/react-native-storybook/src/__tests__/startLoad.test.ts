/**
 * WHAT AN APP LOADS WHEN IT IMPORTS THE SDK: every file and package reached from an entry by the
 * imports the compiled code keeps. A module added to an app's start shows here as a changed list.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { importedModules } from './importedModules';

const SRC = path.join(__dirname, '..');
const sdkPackage = JSON.parse(fs.readFileSync(path.join(SRC, '..', 'package.json'), 'utf8'));
const EXTENSIONS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx', '.js', '/index.js', '.json'];

describe('what an app loads', () => {
  it("the SDK's entry reaches exactly these files and packages", () => {
    expect(reachedFrom('index.ts')).toEqual({
      files: [
        '../mocking-engine/index.js',
        'SherloModule.ts',
        'appMetadata/index.ts',
        'builtIn/scenes/differences.ts',
        'builtIn/scenes/given.ts',
        'builtIn/scenes/ids.ts',
        'builtIn/scenes/index.ts',
        'builtIn/scenes/names.ts',
        'builtIn/scenes/platformDifferences.ts',
        'builtIn/scenes/player.ts',
        'builtIn/scenes/ready.ts',
        'builtIn/scenes/refusals.ts',
        'builtIn/scenes/typedText.ts',
        'builtIn/scenes/types.ts',
        'builtIn/scenes/words.ts',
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
        'mocking/engine.ts',
        'mocking/index.ts',
        'mocking/mergeMocks.ts',
        'mocking/storyMocksOf.ts',
        'mocking/unusedFakeLine.ts',
        'nativeRecording/index.ts',
        'nativeTouch/index.ts',
        'neverSettled/index.ts',
        'openStorybook.ts',
        'phoneScreen/index.ts',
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
        'expo-constants',
        'react-native',
        'react-native-safe-area-context',
        'react-native/Libraries/Components/TextInput/AndroidTextInputNativeComponent',
        'react-native/Libraries/Components/TextInput/RCTMultilineTextInputNativeComponent',
        'react-native/Libraries/Components/TextInput/RCTSingelineTextInputNativeComponent',
      ],
    });
  });

  it("Storybook's entry reaches exactly these files and packages", () => {
    expect(reachedFrom('getStorybook/index.ts')).toEqual({
      files: [
        '../mocking-engine/index.js',
        'SherloModule.ts',
        'appMetadata/index.ts',
        'builtIn/scenes/differences.ts',
        'builtIn/scenes/given.ts',
        'builtIn/scenes/ids.ts',
        'builtIn/scenes/index.ts',
        'builtIn/scenes/names.ts',
        'builtIn/scenes/platformDifferences.ts',
        'builtIn/scenes/player.ts',
        'builtIn/scenes/ready.ts',
        'builtIn/scenes/refusals.ts',
        'builtIn/scenes/typedText.ts',
        'builtIn/scenes/types.ts',
        'builtIn/scenes/words.ts',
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
        'mocking/engine.ts',
        'mocking/index.ts',
        'mocking/mergeMocks.ts',
        'mocking/storyMocksOf.ts',
        'mocking/unusedFakeLine.ts',
        'nativeRecording/index.ts',
        'nativeTouch/index.ts',
        'neverSettled/index.ts',
        'normalizeStack/index.ts',
        'openStoryChannel.ts',
        'phoneScreen/index.ts',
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
      ],
    });
  });

  it("the SDK's entry reaches nothing of the Storybook screens", () => {
    const screens = reachedFrom('index.ts').files.filter((file) =>
      file.startsWith('getStorybook/')
    );

    expect(screens).toEqual([]);
  });

  it("'.' and './mocking' load the same engine file", () => {
    // Two engines would keep two registries: a mock declared in one would never reach the other.
    for (const [subpath, entry] of [
      ['.', 'index.ts'],
      ['./mocking', 'mockingEntry.ts'],
    ]) {
      const compiled = `./dist/${entry.replace(/\.ts$/, '.js')}`;
      expect(sdkPackage.exports[subpath]['react-native'], subpath).toBe(compiled);

      const engines = reachedFrom(entry).files.filter((file) => file.includes('mocking-engine'));
      expect(engines, subpath).toEqual(['../mocking-engine/index.js']);
    }
  });
});

function reachedFrom(entry: string): { files: string[]; packages: string[] } {
  const files = new Set([path.join(SRC, entry)]);
  const packages = new Set<string>();

  // A Set's iteration also visits what is added to it on the way.
  for (const file of files) {
    if (!/\.(tsx?|js)$/.test(file)) {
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
  // The files laid from packages/scenes name each other as they compile: `./ids.js` is ids.ts.
  const candidates = [
    ...EXTENSIONS.map((extension) => base + extension),
    base.replace(/\.js$/, '.ts'),
  ];
  const found = candidates.find(
    (candidate) => fs.existsSync(candidate) && fs.statSync(candidate).isFile()
  );
  if (!found) {
    throw new Error(`${path.relative(SRC, from)} imports ${specifier}, which is no file`);
  }
  return found;
}
