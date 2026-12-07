/**
 * The ONE call that asks the service who a login belongs to: the account's name and email.
 *
 * SAME HOUSE PATTERN AS ../../teamList/listTeamsRequest: raw fetch, the same address, the login in
 * the same Authorization header, and the same auth error for a refused login - so setup reads a
 * refused `whoAmI` as a dead login, as it reads a refused team list.
 *
 * `whoAmI` takes NO ARGUMENTS: it is answered from the login alone.
 *
 * LOAD-BEARING: the lambda authorizer reads the operation name off the FIRST field of the
 * whitespace-stripped query document, so `whoAmI` is a ROUTING KEY, not a label.
 */
import fetch from 'node-fetch';
import { isRefusalErrorType } from '../../../seams/serviceRefusedToken';
import type { PersonOfToken } from '../../../seams/serverCalls';
import {
  ListTeamsAuthError,
  REAL_LIST_TEAMS_EFFECTS,
  type ListTeamsEffects,
} from '../../teamList/listTeamsRequest';

/** Bounded so a hung endpoint cannot leave setup waiting forever. */
const REQUEST_TIMEOUT_MS = 30_000;

/** `query whoAmI`. Has to stay the first (and only) selection - see the header above. */
const WHO_AM_I_QUERY = `
  query whoAmI {
    whoAmI {
      name
      email
    }
  }
`;

/**
 * Ask who `personalToken` belongs to. The login goes into the Authorization header and nowhere else.
 * Takes the same injected effects as the team list, so a contract test needs no network.
 */
async function whoAmIRequest(
  { personalToken }: { personalToken: string },
  effects: Pick<ListTeamsEffects, 'fetch' | 'endpointUrl'> = REAL_LIST_TEAMS_EFFECTS
): Promise<PersonOfToken> {
  const response = await effects.fetch(effects.endpointUrl(), {
    method: 'POST',
    timeout: REQUEST_TIMEOUT_MS,
    headers: {
      'Content-Type': 'application/json',
      Authorization: JSON.stringify({ authToken: personalToken }),
    },
    body: JSON.stringify({ query: WHO_AM_I_QUERY }),
  } as Parameters<typeof fetch>[1]);

  if (response.status === 401 || response.status === 403) {
    throw new ListTeamsAuthError(`HTTP ${response.status}`);
  }

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}: ${response.statusText}`);
  }

  const json = (await response.json()) as {
    data?: { whoAmI?: PersonOfToken | null };
    errors?: { errorType?: string; message?: string }[];
  };

  if (json.errors?.length) {
    const isAuthError = json.errors.some((error) => isRefusalErrorType(error.errorType));

    if (isAuthError) throw new ListTeamsAuthError('GraphQL authorization error');

    throw new Error(json.errors.map((error) => error.message ?? 'unknown error').join('; '));
  }

  const account = json.data?.whoAmI;

  if (!account) throw new Error('whoAmI: the service named no account.');

  return { name: account.name, email: account.email };
}

export default whoAmIRequest;
