/**
 * THE SERVICE SAYS THE ACCOUNT IS DISABLED.
 *
 * The API refuses every request of a person we disabled with a GraphQL error typed
 * `AccountDisabled`, for a web token and a personal token alike. It is not a dead login: logging in
 * again would be refused the same way. So every way the tool calls the service throws
 * {@link AccountDisabledError} when it sees the type, before it reads the error as a refused
 * token, and every command ends it with {@link refuseDisabledAccount}.
 */
import throwError from './throwError';

export const ACCOUNT_DISABLED_ERROR_TYPE = 'AccountDisabled';

export class AccountDisabledError extends Error {
  constructor() {
    super('Your Sherlo account is disabled.');
    this.name = 'AccountDisabledError';
  }
}

export function isAccountDisabled(errorTypes: Array<string | undefined>): boolean {
  return errorTypes.includes(ACCOUNT_DISABLED_ERROR_TYPE);
}

/** Throw {@link AccountDisabledError} when the error types a service answered name a disabled account. */
export function throwIfAccountDisabled(errorTypes: Array<string | undefined>): void {
  if (isAccountDisabled(errorTypes)) throw new AccountDisabledError();
}

/** The error types an sdk client error carries: a bare `errorType`, or one inside `graphQLErrors`. */
export function errorTypesOfClientError(error: unknown): Array<string | undefined> {
  const clientError = error as
    | { errorType?: string; graphQLErrors?: Array<{ errorType?: string }> }
    | undefined;

  return [
    clientError?.errorType,
    ...(clientError?.graphQLErrors ?? []).map((graphQLError) => graphQLError.errorType),
  ];
}

/** The error a posed service raises for an error type the pose scripted, as the real requests do. */
export function errorOfScriptedType(errorType: string): Error {
  return isAccountDisabled([errorType]) ? new AccountDisabledError() : new Error(errorType);
}

/** The words for a disabled account, exported for the `--wait` loop, which cannot throw them. */
export const ACCOUNT_DISABLED_MESSAGE =
  'Your Sherlo account is disabled. Contact us at contact@sherlo.io.';

/** A disabled account cannot be fixed by logging in again, so the words never suggest it. */
export function refuseDisabledAccount(): never {
  throwError({ message: ACCOUNT_DISABLED_MESSAGE });
}

/** Where a command turns a failed call into words: a disabled account ends it first. */
export function refuseIfAccountDisabled(error: unknown): void {
  if (error instanceof AccountDisabledError) refuseDisabledAccount();
}
