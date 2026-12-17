/**
 * THE RAW GRAPHQL POST behind the CLI's reads of a test - raw node-fetch and not the SDK client,
 * for three things the client does not give: 401/403 mapped to a non-retryable {@link AuthError},
 * a per-request timeout for the single-shot reads, and errors surfaced rather than thrown as
 * opaque client failures. All three are load-bearing for the exit-code contract.
 */
import fetch from "node-fetch";
import { SETUP_REQUEST_TIMEOUT_MS } from "../constants";
import { throwIfAccountDisabled } from "./accountDisabled";
import { isRefusalErrorType } from "../seams/serviceRefusedToken";

export class AuthError extends Error {
  constructor(
    message: string,
    /** The short words the setup commands have always shown for this refusal. */
    readonly setupMessage: string = message,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

/** A failed read with a short stable `code` for a program, beside its message for a person. */
export class CodedRequestError extends Error {
  constructor(
    message: string,
    readonly code: string,
    /** The service's GraphQL errors, when the failure is its GraphQL answer. */
    readonly graphqlErrors: ServiceGraphqlError[] = [],
  ) {
    super(message);
    this.name = "CodedRequestError";
  }
}

/** One error of a GraphQL answer, as far as the CLI reads it. */
export type ServiceGraphqlError = { errorType?: string; message?: string };

/** How `postGraphql` begins the message of a failed GraphQL answer, before the errors as JSON. */
export const GRAPHQL_ERRORS_PREFIX = "GraphQL errors: ";

/** The service's own messages of a failed GraphQL answer, as one line for the screen. */
export function joinGraphqlErrorMessages(errors: { message?: string }[]): string {
  return errors.map((error) => error.message ?? "unknown error").join("; ");
}

/**
 * Post one query and answer its `data`. A disabled account is an {@link AccountDisabledError}; a
 * refused token is an {@link AuthError}; any other failure
 * - HTTP, GraphQL - is an `Error` that says which.
 */
export async function postGraphql<Data>({
  endpointUrl,
  apiToken,
  query,
  variables,
  timeoutMs,
  sendRequest = fetch,
}: {
  endpointUrl: string;
  apiToken: string;
  query: string;
  /** Left out by an operation that takes none. */
  variables?: Record<string, unknown>;
  /** Callers bound the request so a slow API can never hang a run. */
  timeoutMs?: number;
  /** The fetch to send with: a contract test hands in its own, every other caller the real one. */
  sendRequest?: typeof fetch;
}): Promise<Data | undefined> {
  const response = await sendRequest(endpointUrl, {
    method: "POST",
    ...(timeoutMs !== undefined ? { timeout: timeoutMs } : {}),
    headers: {
      "Content-Type": "application/json",
      Authorization: JSON.stringify({ authToken: apiToken }),
    },
    body: JSON.stringify({ query, variables }),
  });

  if (response.status === 401 || response.status === 403) {
    throw new AuthError(
      `Authentication failed (HTTP ${response.status}) - check your token`,
      `HTTP ${response.status}`,
    );
  }

  if (!response.ok) {
    throw new CodedRequestError(
      `HTTP ${response.status}: ${response.statusText}`,
      `http${response.status}`,
    );
  }

  const json = (await response.json()) as { data?: Data; errors?: unknown[] };

  if (json.errors?.length) {
    const errorTypes = json.errors.map((e: any) => e?.errorType ?? "").filter(Boolean);
    throwIfAccountDisabled(errorTypes);

    const isAuthError = errorTypes.some(isRefusalErrorType);
    if (isAuthError) {
      throw new AuthError(
        "Authentication failed - GraphQL authorization error. Check your token.",
        "GraphQL authorization error",
      );
    }
    throw new CodedRequestError(
      `${GRAPHQL_ERRORS_PREFIX}${JSON.stringify(json.errors)}`,
      errorTypes[0] ?? "graphqlError",
      json.errors as ServiceGraphqlError[],
    );
  }

  return json.data;
}

/** The service answered a setup request with GraphQL errors of its own: its messages, as one line. */
export class ServiceAnswerError extends Error {
  constructor(readonly errors: ServiceGraphqlError[]) {
    super(joinGraphqlErrorMessages(errors));
    this.name = "ServiceAnswerError";
  }
}

/**
 * Post one query of the setup commands (team, project) with their request timeout, through the one
 * request function above. A refused token becomes the caller's own auth error, the service's own
 * GraphQL errors a {@link ServiceAnswerError}; a disabled account is already an
 * AccountDisabledError by then.
 */
export async function postSetupGraphql<Data>({
  effects,
  personalToken,
  query,
  variables,
  authError,
}: {
  effects: { fetch?: typeof fetch; endpointUrl: () => string };
  personalToken: string;
  query: string;
  variables?: Record<string, unknown>;
  authError: (message: string) => Error;
}): Promise<Data | undefined> {
  try {
    return await postGraphql<Data>({
      endpointUrl: effects.endpointUrl(),
      apiToken: personalToken,
      query,
      variables,
      timeoutMs: SETUP_REQUEST_TIMEOUT_MS,
      sendRequest: effects.fetch,
    });
  } catch (error) {
    if (error instanceof AuthError) throw authError(error.setupMessage);

    if (error instanceof CodedRequestError && error.graphqlErrors.length) {
      throw new ServiceAnswerError(error.graphqlErrors);
    }

    throw error;
  }
}
