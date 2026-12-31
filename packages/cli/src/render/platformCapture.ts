/** ONE PLATFORM OF A TEST: how a line names it, and what the test captures on it. */
import type { Platform } from '@sherlo/api-types';
import { PLATFORM_LABEL } from '../constants';
import type { PlatformDiffScope } from '../types';

/** `🤖 Android` / `🍎 iOS` - the one way a test names a platform beside a value. */
export function platformWithEmoji(platform: Platform | 'web'): string {
  if (platform === 'web') return '🌐 Web';
  return `${PLATFORM_EMOJI[platform]} ${PLATFORM_LABEL[platform]}`;
}

const PLATFORM_EMOJI: Record<Platform, string> = { android: '🤖', ios: '🍎' };

/**
 * What one platform's test captures, as openBuild recorded it: every story (`full`), or the
 * stories a change reaches. The counts are of stories - each story file counted by the stories its
 * module map records, one where it records none - out of the bundle's own when it could count them.
 */
export type PlatformCapture = {
  platform: Platform | 'web';
  /** Every story is captured. Read FIRST: a full capture's story list is empty and means "all". */
  full: boolean;
  /** How many stories a partial capture takes. Ignored on a full capture. */
  capturedStories: number;
  /** How many scenes a partial capture takes, a changed scene file counting as its scenes. Ignored on a full capture. */
  capturedScenes?: number;
  /**
   * How many stories the bundle holds; absent when no module map could count them. The service's
   * startedRun answers an absent field with null, as GraphQL does, so a reader takes null as absent.
   */
  storiesInBundle?: number;
  /**
   * How many scenes the bundle holds; absent or 0 when it holds none. A scene is captured on a
   * full capture and is stated beside the stories.
   */
  scenesInBundle?: number;
  /** The server's own reason, printed only on a full capture. */
  reason?: string;
  /** What the service answered for this platform, as it sent it: the numbers the test line shows under its row. */
  diffScope?: PlatformDiffScope;
  /** The story files the test captures: a partial capture's as openBuild recorded them, or the bundle's. */
  storyFiles?: string[];
  /** Story files the build it diffed against did not have. */
  newStoryFiles?: string[];
  /** Story files a change reaches. */
  changedStoryFiles?: string[];
  /**
   * The story files that have a Storybook title, and how many stories each holds. `stories` is
   * absent (null in the service's startedRun) when the module map recorded no count.
   */
  storyTitles?: Array<{ storyFile: string; title?: string; stories?: number }>;
};
