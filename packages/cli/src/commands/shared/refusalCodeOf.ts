import { CodedRequestError } from '../../helpers';

/**
 * The service's own code of a refusal. It comes as the last part of the first line of the
 * message, `resolvers:mutations:<field>:<code>`, or as the error's type where that one has a name.
 */
export function refusalCodeOf(error: Error): string {
  if (!(error instanceof CodedRequestError)) return error.message;

  const { errorType, message } = error.graphqlErrors[0] ?? {};
  if (errorType && errorType !== 'Error') return errorType;

  const firstLine = (message ?? error.code).split('\n')[0];
  return firstLine.split(':').pop() as string;
}
