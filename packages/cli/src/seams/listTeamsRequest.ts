/**
 * The ONE call `sherlo team list` makes, and the exact bytes it sends.
 *
 * SAME HOUSE PATTERN AS ./createProjectRequest: raw fetch, not
 * `@sherlo/sdk-client`.
 *
 * `listTeams: [TeamSummary!]!` is served with `@aws_lambda` and a `team:read`
 * scope. It takes NO ARGUMENTS (it is account-scoped,
 * answered from the caller's own memberships - there is no team to check a
 * role against, so `_personalTokenAuthorizer.ts`'s usual `teamId`-variable
 * requirement does not apply to it), and `TeamSummary.role` is the CALLER's
 * OWN role, answered directly and never null.
 *
 * LOAD-BEARING: the lambda authorizer reads the operation name off the FIRST
 * field of the whitespace-stripped query document - `listTeams` is a ROUTING
 * KEY, not a label. Renaming it, or putting another field before it, silently
 * routes the request to deny-by-default.
 */
import fetch from 'node-fetch';
import { postSetupGraphql } from '../helpers';
import type { TeamList } from '../render';

/** `query listTeams`. Has to stay the first (and only) selection - see the header above. */
const LIST_TEAMS_QUERY = `
  query listTeams {
    listTeams {
      id
      name
      role
      projectsCount
      featureFlags {
        scenes
        agentSkills
      }
    }
  }
`;

export class ListTeamsAuthError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ListTeamsAuthError';
  }
}

/**
 * The web apps flag, asked apart from the query above: a service without the field refuses the
 * whole query it is in. `listTeams` stays the first field, as above.
 */
const LIST_TEAMS_WEB_APPS_QUERY = `
  query listTeams {
    listTeams {
      id
      featureFlags {
        webApps
      }
    }
  }
`;

/** Each team of the caller with its web apps flag. */
export type TeamsWebApps = { teams: { id: string; featureFlags?: { webApps?: boolean } }[] };

/**
 * The effects this request is made of, injected so a contract test can assert
 * the exact payload without a network. The default is the real thing.
 */
export type ListTeamsEffects = {
  fetch: typeof fetch;
  endpointUrl: () => string;
};

export const REAL_LIST_TEAMS_EFFECTS: ListTeamsEffects = {
  fetch,
  endpointUrl: () => {
    const sdkEnv = require('@sherlo/sdk-client/dist/env.json');
    return process.env.SHERLO_API_URL ?? sdkEnv.endpoints.url;
  },
};

/** The api's own shape for one team summary, before it is narrowed to what is printed. */
type ApiTeamSummary = {
  id: string;
  name: string;
  role: string;
  projectsCount: number;
  featureFlags?: { scenes?: boolean; agentSkills?: boolean } | null;
};

/**
 * List the caller's teams, in the exact shape `render/teamList` prints.
 *
 * `personalToken` is used and discarded: it goes into the Authorization header
 * and nowhere else.
 */
async function listTeamsRequest(
  { personalToken }: { personalToken: string },
  effects: ListTeamsEffects = REAL_LIST_TEAMS_EFFECTS
): Promise<TeamList> {
  const data = await postSetupGraphql<{ listTeams?: ApiTeamSummary[] | null }>({
    effects,
    personalToken,
    query: LIST_TEAMS_QUERY,
    authError: (message) => new ListTeamsAuthError(message),
  });

  const teams = data?.listTeams ?? [];

  return {
    teams: teams.map((team) => ({
      id: team.id,
      name: team.name,
      projectCount: team.projectsCount,
      role: team.role,
      ...(team.featureFlags && {
        featureFlags: {
          scenes: team.featureFlags.scenes === true,
          agentSkills: team.featureFlags.agentSkills === true,
        },
      }),
    })),
  };
}

export async function listTeamsWebAppsRequest(
  { personalToken }: { personalToken: string },
  effects: ListTeamsEffects = REAL_LIST_TEAMS_EFFECTS
): Promise<TeamsWebApps> {
  const data = await postSetupGraphql<{ listTeams?: TeamsWebApps['teams'] | null }>({
    effects,
    personalToken,
    query: LIST_TEAMS_WEB_APPS_QUERY,
    authError: (message) => new ListTeamsAuthError(message),
  });

  return { teams: data?.listTeams ?? [] };
}

export default listTeamsRequest;
