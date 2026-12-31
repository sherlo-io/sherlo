/**
 * What a web test captures, read off the open answer's Diff Scope numbers. They count scenes, and
 * web has no quick check, so the open answer is the final one.
 */
import { hasDiffScopeNumbers, type PlatformCapture } from '../../render';
import type { OpenBuildAnswer } from '../../seams';
import { nothingToCaptureLines } from './waitForQuickCheck';

/** One entry, or none for a phone test and for a service that sends web no numbers. */
export function captureOnWeb({ build }: OpenBuildAnswer): PlatformCapture[] {
  const diffScope = build.diffScopeInfo?.platforms?.web;
  if (!hasDiffScopeNumbers(diffScope)) return [];

  const full = diffScope.isFullCapture === true;
  const capturedFiles = full ? [] : (diffScope.capturedStoryFilePaths ?? []);
  return [
    {
      platform: 'web',
      full,
      capturedStories: 0,
      capturedScenes: diffScope.storiesCaptured,
      storiesInBundle: 0,
      scenesInBundle: diffScope.storiesChecked,
      reason: diffScope.reason,
      diffScope,
      storyFiles: capturedFiles,
      changedStoryFiles: capturedFiles,
    },
  ];
}

/** The words of a web test the service closed with nothing to capture. */
export function nothingToCaptureOnWeb(openBuildReturn: OpenBuildAnswer): string | undefined {
  return nothingToCaptureLines(captureOnWeb(openBuildReturn));
}
