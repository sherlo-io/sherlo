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
import { postSetupGraphql } from "../../../helpers/graphqlRequest";
import type { PersonOfToken } from "../../../seams/serverCalls";
import {
  ListTeamsAuthError,
  REAL_LIST_TEAMS_EFFECTS,
  type ListTeamsEffects,
} from "../../teamList/listTeamsRequest";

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
  effects: Pick<ListTeamsEffects, "endpointUrl"> = REAL_LIST_TEAMS_EFFECTS,
): Promise<PersonOfToken> {
  const data = await postSetupGraphql<{ whoAmI?: PersonOfToken | null }>({
    effects,
    personalToken,
    query: WHO_AM_I_QUERY,
    variables: {},
    authError: (message) => new ListTeamsAuthError(message),
  });

  const account = data?.whoAmI;

  if (!account) throw new Error("whoAmI: the service named no account.");

  return { name: account.name, email: account.email || null };
}

export default whoAmIRequest;
