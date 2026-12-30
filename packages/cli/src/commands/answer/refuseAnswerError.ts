/**
 * The service's refusals of an answer, each as one sentence with what to do next.
 */
import { CodedRequestError, throwError, AuthError } from '../../helpers';
import { refuseRejectedLogin } from '../shared';

export function refuseAnswerError(error: Error, buildIndex: number): never {
  if (error instanceof AuthError) refuseRejectedLogin();

  // The last part of the service's `resolvers:mutations:answerComment:<code>`.
  const errorType = error instanceof CodedRequestError ? error.code : error.message;
  const code = errorType.split(':').pop() as string;
  const sentences: Record<string, string> = {
    NotACliLogin: 'Only a login made by `npx sherlo login` answers: run it, then answer again.',
    notAvailable: 'This team cannot answer comments yet.',
    commentNotFound:
      `Test ${buildIndex} has no such comment on this story: take \`id\`, \`buildIndex\` and ` +
      '`viewId` from `npx sherlo view <test> --json`.',
    emptyMessage: 'The answer is empty: say what you did.',
    tooLongMessage: 'The answer is too long: shorten it to 2048 characters and run again.',
  };

  // A service that does not have `answerComment` yet refuses the whole query over it.
  const isUnknownToService = error.message.includes("FieldUndefined: Field 'answerComment'");
  const sentence = isUnknownToService ? sentences.notAvailable : sentences[code];

  if (sentence) throwError({ message: sentence });

  throw error;
}
