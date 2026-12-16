/**
 * The ONE call that asks the service who a login belongs to: the account's name and email.
 *
 * SAME ADDRESS AS ../../teamList/listTeamsRequest, sent through the CLI's shared `postGraphql`, and
 * the same auth error for a refused login - so setup reads a refused `whoAmI` as a dead login, as it
 * reads a refused team list.
 *
 * `whoAmI` takes NO ARGUMENTS: it is answered from the login alone.
 *
 * LOAD-BEARING: the lambda authorizer reads the operation name off the FIRST field of the
 * whitespace-stripped query document, so `whoAmI` is a ROUTING KEY, not a label.
 */
import {
  AuthError,
  CodedRequestError,
  joinGraphqlErrorMessages,
  postGraphql,
} from '../../../helpers/graphqlRequest';
import type { PersonOfToken } from '../../../seams/serverCalls';
import {
  ListTeamsAuthError,
  REAL_LIST_TEAMS_EFFECTS,
  type ListTeamsEffects,
} from '../../teamList/listTeamsRequest';
import { SETUP_REQUEST_TIMEOUT_MS } from '../../../constants';

/** How `postGraphql` begins the message of a failed GraphQL answer. */
const GRAPHQL_ERRORS_PREFIX = 'GraphQL errors: ';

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
 * Takes the address as an injected effect, so a contract test needs no real service.
 */
async function whoAmIRequest(
  { personalToken }: { personalToken: string },
  effects: Pick<ListTeamsEffects, 'endpointUrl'> = REAL_LIST_TEAMS_EFFECTS
): Promise<PersonOfToken> {
  let data: { whoAmI?: PersonOfToken | null } | undefined;

  try {
    data = await postGraphql<{ whoAmI?: PersonOfToken | null }>({
      endpointUrl: effects.endpointUrl(),
      apiToken: personalToken,
      query: WHO_AM_I_QUERY,
      variables: {},
      timeoutMs: SETUP_REQUEST_TIMEOUT_MS,
    });
  } catch (error) {
    if (error instanceof AuthError) throw new ListTeamsAuthError(error.message);

    // postGraphql words a GraphQL failure as raw JSON; the screen shows the service's own messages.
    if (error instanceof CodedRequestError && error.message.startsWith(GRAPHQL_ERRORS_PREFIX)) {
      const errors = JSON.parse(error.message.slice(GRAPHQL_ERRORS_PREFIX.length)) as {
        message?: string;
      }[];

      throw new Error(joinGraphqlErrorMessages(errors));
    }

    throw error;
  }

  const account = data?.whoAmI;

  if (!account) throw new Error('whoAmI: the service named no account.');

  return { name: account.name, email: account.email || null };
}

export default whoAmIRequest;
