/**
 * ARE SCENES ON FOR THIS TEAM - the one place that asks, and the one that remembers.
 *
 * Scenes are a per-team feature: the service answers `featureFlags { scenes }` on each team of
 * `listTeams`. The CLI reads the row of the PROJECT's team (the team half of sherlo.config.json's
 * `projectId`) with the login saved on this computer, through the server seam. No saved login, no
 * project, no such team, a failed call or no field: scenes are OFF, and nothing is said about it.
 *
 * The answer is kept for the run and handed out through `workstation().scenesFlag()`, so a posed
 * run and a live one are asked the same way.
 */
import type { TeamFeatureFlags } from '../render';
import { savedLogins } from './savedLogins';
import { serverCalls } from './serverCalls';
import { getEndpointUrl, hasCiCredential, parseConfigProject } from '../helpers';

/** What the service answered for this run, once something has asked. */
let answered: boolean | undefined;
let answeredAgentSkills: 'on' | 'off' | undefined;
let answeredWebApps: boolean | undefined;

/** This run's answer in the words of the workstation seam; undefined while nobody has asked. */
export function rememberedScenesFlag(): 'on' | 'off' | undefined {
  if (answered === undefined) return undefined;

  return flagWord(answered);
}

/**
 * Ask the service whether the team of `configProject` (`<teamId>/<number>`) has scenes on, and
 * remember the answer for the rest of the run. Any way of not knowing is off.
 */
export async function decideScenesForProject(configProject: unknown): Promise<void> {
  try {
    // A `--token` run with no saved login reads off: no service call answers the flag for a project
    // token (only `listTeams` does, and it takes a personal token). So such a run is refused for an
    // app with no Storybook, even when the team has scenes on.
    const token = savedToken();
    if (!token) {
      answered = false;
      return;
    }

    const flags = await readTeamFlags(configProject, undefined, token);

    answered = flags.scenes === true;
  } catch {
    // A malformed project, a failed call or an error answer are all "not known": off, said nowhere.
    answered = false;
  }
}

/** Whether this run was told the team of the project has web apps on. */
export function webAppsOn(): boolean {
  return answeredWebApps === true;
}

/**
 * Whether the team of `configProject` has web apps on, asked once in a run and in its own request:
 * a service without the field refuses the whole query, which must not take another flag with it.
 * No login, no project, a refusal or a failed call are all off, and the reason is said: only a
 * project that lists the web package is asked, and it would otherwise be told about native apps.
 *
 * With a CI credential and no saved login the answer is on, unasked: no call answers the flag for
 * that credential, and the service itself refuses the push of a team without web apps.
 */
export async function decideWebAppsForProject(configProject: unknown): Promise<boolean> {
  if (answeredWebApps !== undefined) return answeredWebApps;

  let unknownBecause: string | undefined;
  try {
    const token = savedToken();
    if (!token && hasCiCredential()) answeredWebApps = true;
    else if (!token) unknownBecause = 'you are not logged in. Run `npx sherlo login`';
    else if (!configProject) unknownBecause = 'sherlo.config.json has no `projectId`';
    else await settleWebApps(configProject, token);
  } catch (error) {
    unknownBecause = (error as Error).message;
  }

  if (unknownBecause) {
    process.stderr.write(`Web scenes are off for this run: ${unknownBecause}\n`);
    answeredWebApps = false;
  }
  return answeredWebApps === true;
}

/**
 * Ask the service, with `personalToken`, whether the team of `configProject` has web apps on, and
 * remember the answer for the rest of the run. A failed call rejects.
 */
export async function settleWebApps(
  configProject: unknown,
  personalToken: string
): Promise<boolean> {
  const flags = await flagsOfProjectTeam(configProject, () =>
    serverCalls().listTeamsWebApps({ personalToken })
  );
  answeredWebApps = flags?.webApps === true;
  return answeredWebApps;
}

/** The token of the login saved on this computer, if any. */
function savedToken(): string | undefined {
  return savedLogins().read(getEndpointUrl())?.token;
}

/** The flags of the row of the project's team in what `listTeams` answers; undefined when not listed. */
async function flagsOfProjectTeam<Flags>(
  configProject: unknown,
  listTeams: () => Promise<{ teams: { id: string; featureFlags?: Flags }[] }>
): Promise<Flags | undefined> {
  const { teamId } = parseConfigProject(configProject);
  const { teams } = await listTeams();

  return teams.find((team) => team.id === teamId)?.featureFlags;
}

/**
 * The flags of the team of `configProject`: `listedFlags` when setup listed the teams, so nothing
 * is asked twice; else the service is asked with `personalToken`. A team the list does not hold has
 * none on. A FAILED CALL REJECTS: read as off, it would leave a team with scenes on set up without
 * them, and say nothing.
 */
export async function readTeamFlags(
  configProject: unknown,
  listedFlags: TeamFeatureFlags | undefined,
  personalToken: string
): Promise<TeamFeatureFlags> {
  if (listedFlags) return listedFlags;

  const flags = await flagsOfProjectTeam(configProject, () =>
    serverCalls().listTeams({ personalToken })
  );

  return flags ?? {};
}

/** A flag in the words of the workstation seam: off unless the service said `true`. */
export function flagWord(flag: boolean | undefined): 'on' | 'off' {
  return flag ? 'on' : 'off';
}

/** What the service said about agent skills for this run; undefined while nobody has settled. */
export function rememberedAgentSkillsFlag(): 'on' | 'off' | undefined {
  return answeredAgentSkills;
}

/** Settle both flags of the team of `configProject` and remember them for the rest of the run. */
export async function settleTeamFlags(
  configProject: string,
  listedFlags: TeamFeatureFlags | undefined,
  personalToken: string
): Promise<void> {
  const flags = await readTeamFlags(configProject, listedFlags, personalToken);

  answered = flags.scenes === true;
  answeredAgentSkills = flagWord(flags.agentSkills);
}

/** Forget the run's answer - for a test that starts from nobody having asked. */
export function forgetScenesFlag(): void {
  answered = undefined;
  answeredAgentSkills = undefined;
  answeredWebApps = undefined;
}
