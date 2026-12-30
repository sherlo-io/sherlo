/**
 * The two things a test of the mocks does with the SDK's mocking (src/mocking): put a stand-in over
 * a module, as a shim file the bundler makes does, and switch a story's mocks on.
 */
import type { StoryMocks } from '../../interface';
import type * as SdkMocking from '../../mocking';

type ModuleExports = Record<PropertyKey, any>;

let storiesShown = 0;

/** Both calls, for `sdk`: the copy of the mocking the test loaded. */
export function storyRunsOf(
  sdk: Pick<typeof SdkMocking, 'createLazyMockable' | 'declarationsOf' | 'startStoryRun'>
) {
  return {
    standIn: <T extends object>(moduleKey: string, real: T): T =>
      sdk.createLazyMockable<ModuleExports>(moduleKey, () => real) as T,

    /**
     * Switches `mocks` on, all of them declared by the story. Each call is another story unless it
     * names one, as a story shown again keeps what its one render read.
     */
    activate(
      mocks: StoryMocks | Record<string, any>,
      {
        storyId = `story--${++storiesShown}`,
        recordError = () => {},
      }: { storyId?: string; recordError?: (error: unknown) => void } = {}
    ): Promise<void> | null {
      const declarations = sdk.declarationsOf(mocks as StoryMocks);
      return sdk.startStoryRun({
        storyId,
        declarations,
        own: declarations,
        filePath: undefined,
        recordError,
      });
    },
  };
}
