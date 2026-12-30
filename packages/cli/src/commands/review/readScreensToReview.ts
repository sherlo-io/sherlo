/**
 * Which screens wait for a review, and which pictures a decision takes: the named screens, or every
 * screen that waits. Everything here is a read, so a refusal made here means nothing was written.
 */
import {
  MAX_STORY_NAMES_PER_READ,
  throwError,
  type BuildStatus,
  type ReviewPicture,
} from '../../helpers';
import { serverCalls } from '../../seams';
import { quotedNames, type ReviewRecord, type ReviewWaitingRecord } from '../../render';
import { refuseBuildNotFound, refuseReviewError } from './refuseReviewError';

export type TestToReview = {
  token: string;
  teamId: string;
  projectIndex: number;
  buildIndex: number;
};

export type ScreenPictures = { name: string; viewId: string; targetIds: string[] };

/** Every screen with a waiting picture, each such picture with its links. */
export async function readWaitingScreens(
  test: TestToReview,
  stories: NonNullable<BuildStatus['stories']>
): Promise<Pick<ReviewWaitingRecord, 'waiting' | 'failedScreens'>> {
  const names = namesNotFailed(stories);
  const read = await readStories(test, names, true);

  const waiting = read.flatMap(({ name, pictures }) => {
    const shown = pictures
      .filter((picture) => picture.isWaiting)
      .map((picture) => {
        // A read `withLinks` answers all of them.
        const { device, isInherited, snapshotUrl, baselineUrl, comparisonUrl, status } =
          picture as typeof picture & ReviewPicture;
        return { device, isInherited, snapshotUrl, baselineUrl, comparisonUrl, status };
      });

    return shown.length > 0 ? [{ name, pictures: shown }] : [];
  });

  return { waiting, failedScreens: stories.length - names.length };
}

/** `screenNames` names the screens to take; without it, every screen that waits is taken. */
export async function readScreensToReview(
  test: TestToReview,
  stories: NonNullable<BuildStatus['stories']>,
  screenNames: string[] | undefined
): Promise<{ screens: ScreenPictures[]; leftOut: ReviewRecord['leftOut'] }> {
  const namesOfTest = stories.map((story) => story.name);
  const wanted = screenNames ? [...new Set(screenNames)] : namesNotFailed(stories);

  const unknown = wanted.filter((name) => !namesOfTest.includes(name));
  if (unknown.length > 0) {
    throwError({
      message:
        `Nothing was reviewed. Test ${test.buildIndex} has no screen named ${quotedNames(unknown)}.\n` +
        `  \`npx sherlo view ${test.buildIndex} --json\` lists its screens.`,
    });
  }

  const read = await readStories(test, wanted, false);

  let carriedOver = 0;
  const screens = read.flatMap(({ name, viewId, pictures }) => {
    const waiting = pictures.filter((picture) => picture.isWaiting);
    // A screen asked for by name is taken whole; `--approve-all` leaves the carried-over ones.
    const taken = screenNames ? waiting : waiting.filter((picture) => !picture.isInherited);
    carriedOver += waiting.length - taken.length;

    return taken.length > 0
      ? [{ name, viewId, targetIds: taken.map((picture) => picture.targetId) }]
      : [];
  });

  if (screenNames) {
    const notWaiting = wanted.filter((name) => !screens.some((screen) => screen.name === name));
    if (notWaiting.length > 0) {
      throwError({
        message:
          `Nothing was reviewed. Not waiting for a review: ${quotedNames(notWaiting)}.\n` +
          `  \`npx sherlo review ${test.buildIndex}\` lists the screens that wait.`,
      });
    }
  }

  const failedScreens = screenNames ? 0 : namesOfTest.length - wanted.length;

  return { screens, leftOut: { carriedOver, failedScreens } };
}

/* ========================================================================== */

// A story that failed on one device can still wait on another, so the whole story is left out, by
// its own status, of the listing and of `--approve-all`.
function namesNotFailed(stories: NonNullable<BuildStatus['stories']>): string[] {
  return stories.filter(({ status }) => status !== 'error').map((story) => story.name);
}

async function readStories(test: TestToReview, names: string[], withLinks: boolean) {
  const read = [];

  for (let start = 0; start < names.length; start += MAX_STORY_NAMES_PER_READ) {
    const answer = await serverCalls()
      .getScreensToReview({
        ...test,
        storyNames: names.slice(start, start + MAX_STORY_NAMES_PER_READ),
        withLinks,
      })
      .catch((error: Error) => refuseReviewError(error, test.buildIndex, 0));
    if (!answer) refuseBuildNotFound(test.buildIndex);
    read.push(...answer.stories);
  }

  return read;
}
