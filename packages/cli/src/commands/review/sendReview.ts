/**
 * The review itself, written in groups when there are many pictures. A screen is never split
 * between two groups, so its comment is written once.
 */
import type { ReviewedScreen, ReviewScreensVariables } from '../../helpers';
import { serverCalls } from '../../seams';
import { PICTURES_PER_REVIEW } from './constants';
import type { ScreenPictures, TestToReview } from './readScreensToReview';
import { refuseReviewError } from './refuseReviewError';

async function sendReview(
  test: TestToReview,
  screens: ScreenPictures[],
  review: Pick<ReviewScreensVariables, 'status' | 'comment'>
): Promise<{
  reviewedCount: number;
  notReviewed: string[];
  waitingCount: number | null;
  status: string | null;
}> {
  let reviewedCount = 0;
  let waitingCount: number | null = null;
  let status: string | null = null;
  const notReviewed: ReviewedScreen[] = [];

  for (const group of groupsOfPictures(screens)) {
    const answer = await serverCalls()
      .reviewScreens({ ...test, ...review, screens: group })
      .catch((error: Error) => refuseReviewError(error, test.buildIndex, reviewedCount));

    reviewedCount += answer.reviewedCount;
    notReviewed.push(...answer.notReviewed);
    ({ waitingCount, status } = answer);
  }

  const notReviewedViews = new Set(notReviewed.map(({ viewId }) => viewId));

  return {
    reviewedCount,
    notReviewed: screens.filter(({ viewId }) => notReviewedViews.has(viewId)).map((s) => s.name),
    waitingCount,
    status,
  };
}

export default sendReview;

/* ========================================================================== */

function groupsOfPictures(screens: ScreenPictures[]): ReviewedScreen[][] {
  const groups: ReviewedScreen[][] = [];

  for (const { viewId, targetIds } of screens) {
    const pictures = targetIds.map((targetId) => ({ viewId, targetId }));
    const group = groups[groups.length - 1];

    if (group && group.length + pictures.length <= PICTURES_PER_REVIEW) group.push(...pictures);
    else groups.push(pictures);
  }

  return groups;
}
