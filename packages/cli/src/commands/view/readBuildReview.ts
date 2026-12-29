import { serverCalls } from '../../seams';
import type { BuildReview, BuildReviewVariables } from '../../helpers';
import causeCodeOf from './causeCodeOf';

/** The review of a test, or the code of why it could not be read. */
export type BuildReviewRead = { review: BuildReview } | { reviewIncomplete: string };

/**
 * Read what people said about a test, once. A failed read, or a test the service does not know,
 * answers with its code: it never reads as a test nobody commented on.
 */
export async function readBuildReview(
  test: BuildReviewVariables & { token: string }
): Promise<BuildReviewRead> {
  try {
    const review = await serverCalls().getBuildReview(test);
    return review ? { review } : { reviewIncomplete: 'requestFailed' };
  } catch (error) {
    return { reviewIncomplete: causeCodeOf(error) };
  }
}
