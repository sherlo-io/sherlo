/**
 * The values of the SDK's public entry, each typed by its call's type in ./interface.
 *
 * They are declared here and re-exported by ./index, never declared there: the bundler's transform
 * puts every import above a module's own statements, so a value the entry declared itself would
 * still be missing when the scene boot, which the entry imports last, imports the entry back.
 */
import runningVisualTestsAtStart from './isRunningVisualTests';
import storybookModeAtStart from './isStorybookMode';
import openStorybookOnDevice from './openStorybook';
import { mock as declareModuleMock } from './mocking/mockDeclaration';
import { mockRequest as declareNetworkMock } from './mocking/networkDeclaration';
import { mockClock as declareClockMock } from './mocking/clock';
import { startState as declareStartState } from './mocking/startState';
import type {
  MockCall,
  MockClockCall,
  MockRequestCall,
  ModeFlags,
  OpenStorybookCall,
  StartStateCall,
} from './interface';

/**
 * `true` while Sherlo is testing the app, so that the app can turn off what would differ between two runs.
 *
 * ```ts
 * // index.ts
 * import { isRunningVisualTests } from '@sherlo/react-native-storybook';
 * import { startAnalytics } from './analytics';
 *
 * if (!isRunningVisualTests) startAnalytics();
 * ```
 *
 * No options. Read once, when the app starts.
 */
export const isRunningVisualTests: ModeFlags['isRunningVisualTests'] = runningVisualTestsAtStart;

/**
 * `true` while the app shows Storybook, so that the app can render it instead of itself. `false` in a normal start and while a scene is shown.
 *
 * ```tsx
 * // App.tsx
 * import { isStorybookMode } from '@sherlo/react-native-storybook';
 * import Storybook from './.rnstorybook';
 * import { Shop } from './Shop';
 *
 * export default function App() {
 *   return isStorybookMode ? <Storybook /> : <Shop />;
 * }
 * ```
 *
 * No options. Read once, when the app starts.
 */
export const isStorybookMode: ModeFlags['isStorybookMode'] = storybookModeAtStart;

export const openStorybook: OpenStorybookCall = openStorybookOnDevice;

export const mock: MockCall = declareModuleMock;

export const mockRequest: MockRequestCall = declareNetworkMock;

export const mockClock: MockClockCall = declareClockMock;

export const startState: StartStateCall = declareStartState;
