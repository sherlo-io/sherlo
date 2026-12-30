/**
 * The service's refusals of a review, each as one sentence with what to do next.
 */
import { CodedRequestError, throwError, AuthError } from '../../helpers';
import { refuseRejectedLogin } from '../shared';

export const COMMENT_REQUIRED = 'A rejection needs a comment: add `--comment "what is wrong"`.';

export function refuseBuildNotFound(buildIndex: number): never {
  throwError({ message: refusalSentences(buildIndex).buildNotFound });
}

export function refuseBuildNotFinished(buildIndex: number): never {
  throwError({ message: refusalSentences(buildIndex).buildNotFinished });
}

export function refuseBuildNotReviewable(buildIndex: number): never {
  throwError({ message: refusalSentences(buildIndex).buildNotReviewable });
}

// How a service that does not have all of the review yet refuses the whole query over it.
const UNKNOWN_TO_SERVICE = /Validation error of type (FieldUndefined|UnknownArgument|UnknownType)/;

/**
 * A failed read or write of the review. `reviewedBefore` counts the pictures earlier writes already
 * reviewed: a refusal in a later group leaves those reviewed, so it says so.
 */
export function refuseReviewError(error: Error, buildIndex: number, reviewedBefore: number): never {
  if (error instanceof AuthError && reviewedBefore === 0) refuseRejectedLogin();

  // The last part of the service's `resolvers:mutations:reviewScreens:<code>`.
  const errorType = error instanceof CodedRequestError ? error.code : error.message;
  const code = errorType.split(':').pop() as string;
  const sentences: Record<string, string> = refusalSentences(buildIndex);
  const isUnknownToService = UNKNOWN_TO_SERVICE.test(error.message);
  const sentence = isUnknownToService ? sentences.notAvailable : sentences[code];

  if (reviewedBefore > 0) {
    throwError({
      message:
        `${sentence ?? `The review stopped: ${error.message}`}\n` +
        `  Pictures reviewed before this stay reviewed: ${reviewedBefore}.`,
    });
  }

  if (sentence) throwError({ message: sentence });

  throw error;
}

/* ========================================================================== */

function refusalSentences(buildIndex: number) {
  return {
    notAvailable: 'This team cannot review from the command line yet.',
    agentReviewsOff:
      'Agents cannot review this project: a member turns on "Allow agent reviews" in the project\'s settings.',
    buildNotFound: `Test ${buildIndex} is not in this project: check the number and the \`projectId\` in sherlo.config.json.`,
    buildNotFinished: `Test ${buildIndex} has not finished: wait with \`npx sherlo view ${buildIndex} --wait\`, then review it.`,
    buildNotReviewable: `Test ${buildIndex} can no longer be reviewed: review a newer test of this project.`,
    screensNotWaiting: `Some of these screens no longer wait for a review: \`npx sherlo review ${buildIndex}\` lists those that do.`,
    commentRequired: COMMENT_REQUIRED,
    commentTooLong: 'The comment is too long: shorten it to 2048 characters and run again.',
  };
}
