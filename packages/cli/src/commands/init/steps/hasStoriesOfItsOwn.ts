/**
 * DOES THE APP HAVE STORIES OF ITS OWN? A story file anywhere in the project except the app's
 * Storybook folder (../../../seams/storybookFolder), where Storybook keeps its example stories, and the folders
 * no one writes in, that the app's Storybook loads: its main config's `stories` list it, read by
 * Storybook's own loader. A story file the list leaves out never shows in Storybook, so it is not
 * a story the first test can capture. Decides whether setup can start the first test (the app's
 * stories) or must first send the person to write them (only Storybook's examples exist).
 *
 * NO CASE COUNTS EVERY STORY FILE: a list setup cannot read is named, never guessed past, as
 * counting every story file would start the first test on stories Storybook may never show. The
 * folder always exists here: setup stops before any change when the app's Storybook has none
 * (../requirements, storybook-no-folder), and every supported Storybook (9.0 and later) has its
 * `storybook` package and a main config.
 */
import path from 'path';
import getCwd from '../../../seams/getCwd';
import toPosixPath from '../../../helpers/toPosixPath';
import { workstation } from '../../../seams/workstation';
import type { StoryListUnreadable } from '../../../render/initNextSteps';
import { importPath } from '../../../render/initLines';
import { CODE_FILE_EXTENSION } from '../constants';
import someAppFile from './someAppFile';

const STORY_FILE = new RegExp(`\\.stories\\.${CODE_FILE_EXTENSION}$`);

/** The app's first story file, from the app's folder (`src/Button.stories.tsx`); null with none. */
export function firstStoryFile(): string | null {
  let firstStory: string | null = null;
  someAppFile((filePath) => {
    if (!STORY_FILE.test(filePath)) return false;
    firstStory = toPosixPath(path.relative(getCwd(), filePath));
    return true;
  });
  return firstStory;
}

/**
 * The app's stories, or why its main config could not be read. With none Storybook loads,
 * `leftOut` is the first story file of the app the list leaves out (from the app's folder,
 * `src/Button.stories.tsx`), so the next step names it and the line that loads it.
 */
export type OwnStories =
  | { found: true }
  | { found: false; leftOut: string | null }
  | { unreadable: StoryListUnreadable; leftOut: string | null };

async function hasStoriesOfItsOwn(folder: string): Promise<OwnStories> {
  const storybookLoads = await storyFilesStorybookLoads(folder);
  // NO MAIN FILE LISTS NOTHING, so every story file of the app is left out: the first one is named,
  // so the main file the next step shows lists a folder the app has stories in, never a guessed one.
  if (storybookLoads === 'main-file-missing') {
    return { unreadable: storybookLoads, leftOut: firstStoryFile() };
  }
  if (typeof storybookLoads !== 'function') return { unreadable: storybookLoads, leftOut: null };
  // The walk stops at the first story Storybook loads; with none it has seen every story file,
  // so the first one left out is known whenever it is needed.
  let leftOut: string | null = null;
  const found = someAppFile((filePath) => {
    if (!STORY_FILE.test(filePath)) return false;
    if (storybookLoads(filePath)) return true;
    leftOut ??= toPosixPath(path.relative(getCwd(), filePath));
    return false;
  });
  return found ? { found: true } : { found: false, leftOut };
}

/**
 * Whether the app's Storybook loads a file: its main config is loaded and its `stories` turned
 * into matchers by `storybook/internal/common`, the code Storybook itself runs, and a file's path
 * from the app folder (`./src/Button.stories.tsx`) is tested against them. Or why the list could
 * not be read.
 */
async function storyFilesStorybookLoads(
  folder: string
): Promise<((filePath: string) => boolean) | StoryListUnreadable> {
  const appFolder = getCwd();
  const configDir = path.resolve(appFolder, folder);
  try {
    const storybook = workstation().storybookLoader(appFolder);
    const main = await storybook.loadMainConfig({ configDir, cwd: appFolder });
    const entries = storybook.normalizeStories(main.stories ?? [], {
      configDir,
      workingDir: appFolder,
    });
    return (filePath) => {
      const storyImport = importPath(toPosixPath(appFolder), toPosixPath(filePath));
      return entries.some((entry) => entry.importPathMatcher.test(storyImport));
    };
  } catch (error) {
    // A folder with no main config: Storybook names that as its own error code.
    if (isMainConfigMissing(error)) return 'main-file-missing';
    // Storybook wraps the main config's own error (`data.error`), and its first line names it.
    const cause = (error as { data?: { error?: unknown } }).data?.error ?? error;
    return { loadError: String(cause).split('\n')[0] };
  }
}

/** Storybook's MainFileMissingError, by its public code (its class name is not exported stably). */
function isMainConfigMissing(error: unknown): boolean {
  return (error as { fullErrorCode?: string }).fullErrorCode === 'SB_CORE-SERVER_0006';
}

export default hasStoriesOfItsOwn;
