/**
 * THE SERVICE SAYS THE ACCOUNT IS DISABLED.
 *
 * The API refuses every request of a person we disabled with a GraphQL error typed
 * `AccountDisabled`, for a web token and a personal token alike. It is not a dead login: logging in
 * again would be refused the same way. So every way the tool calls the service throws
 * {@link AccountDisabledError} when it sees the type, before it reads the error as a refused
 * token. A command lets it through untouched ({@link letAccountDisabledThrough}) and the one
 * top-level catch prints its message like any error's, so a new command needs no check.
 */
import throwError from './throwError';

export const ACCOUNT_DISABLED_ERROR_TYPE = 'AccountDisabled';

/** The words for a disabled account, shared by the error, the top-level catch and the `--wait` loop. */
export const ACCOUNT_DISABLED_MESSAGE =
  'Your Sherlo account is disabled. Contact us at contact@sherlo.io.';

/**
 * The refusal itself: its message is the one signed line, worded as every refusal is, and it is
 * never reported, so the top-level catch prints it as it prints any error, with exit code 1.
 */
export class AccountDisabledError extends Error {
  skipReporting = true;

  constructor() {
    super(signedLine());
    this.name = 'AccountDisabledError';
  }
}

/** The line as `throwError` words it, taken from the error it throws. */
function signedLine(): string {
  try {
    throwError({ message: ACCOUNT_DISABLED_MESSAGE });
  } catch (refusal) {
    return (refusal as Error).message;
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

/** A disabled account cannot be fixed by logging in again, so the words never suggest it. */
export function refuseDisabledAccount(): never {
  throw new AccountDisabledError();
}

/**
 * Where a command turns a failed call into words of its own: a disabled account is let through
 * untouched, for the top-level catch to print.
 */
export function letAccountDisabledThrough(error: unknown): void {
  if (error instanceof AccountDisabledError) throw error;
}

/** Setup draws the refusal inside its own screen, under the red step line, so it ends there. */
export function refuseIfAccountDisabled(error: unknown): void {
  if (error instanceof AccountDisabledError) refuseDisabledAccount();
}
