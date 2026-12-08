/**
 * WHAT `sherlo init` PRINTS WHEN IT STOPS BECAUSE OF THE ACCOUNT OR THE SERVICE: the login, the team, the project and the service.
 *
 * Pure, like everything under ./: state in, the `message` and `below` that `throwError` prints.
 * What every refusal ends on, and how it is built, is ./initRefusal.
 */
import chalk from 'chalk';
import typedInitCommand from '../commands/init/typedInitCommand';
import { LOGIN_COMMAND } from '../commands/login/constants';
import { FULL_INIT_COMMAND, MAX_PROJECT_NAME_LENGTH, TEAM_OPTION } from '../constants';
import type { InitRefusal } from './initRefusal';
import { commandLine, plainWords, choiceName, rerunLines, makeRefusal } from './initRefusal';

/**
 * The person is signed in but cannot reach the project the config or `--project` names: a teammate
 * cloned a repo whose team has not invited them, or they signed in with another account. Starting a
 * project of their own is not offered: dropping the config's project could cut off a project that
 * works for the rest of the team.
 */
export function renderNoAccessToProject({
  project,
  email,
}: {
  /** `teamId/projectIndex`. */
  project: string;
  /** The account this computer is signed in with. */
  email: string;
}): InitRefusal {
  return makeRefusal(`${email} has no access to project ${project}`, [
    choiceName('a) Ask your team for access'),
    plainWords('   They copy an invitation link in the web app (Users, "Copy invitation link").'),
    plainWords(`   Open it signed in as ${email}.`),
    '',
    choiceName('b) Use another account'),
    plainWords('   Log out, and log in with it when setup asks:'),
    commandLine('   npx sherlo logout'),
    ...rerunLines(),
  ]);
}

/**
 * The service refused the new project while the login works: the person's role in the team they
 * are in does not let them create projects (sherlo-api personalTokenPolicy, `project:write` asks a
 * member). Someone who can makes it, and setup is run again naming it.
 *
 * EACH WAY OUT ENDS ON ITS OWN SETUP LINE: the project a teammate makes is reached only through
 * `--project`, so a shared closing line without it would start another try at creating one.
 */
export function renderNoAccessToCreateProject({
  team,
  teamId,
  email,
}: {
  /** The team's name, as the Using team line printed it. */
  team: string;
  /** The team's id, the first half of the `--project` the new project takes. */
  teamId: string;
  /** The account this computer is signed in with. */
  email: string;
}): InitRefusal {
  return makeRefusal(`${email} can't create projects in ${team}`, [
    choiceName('a) Ask your team to create the project'),
    plainWords('   Someone who can creates it in the web app.'),
    plainWords('   Then run setup with its projectIndex. It picks up where it stopped:'),
    commandLine(`   ${typedInitCommand()} --project ${teamId}/<projectIndex>`),
    '',
    choiceName('b) Use another account'),
    plainWords('   Log out, then run setup again and log in with it when setup asks:'),
    commandLine('   npx sherlo logout'),
    commandLine(`   ${typedInitCommand()}`),
  ]);
}

/**
 * The service refused the person's first team while the login works, and they are in no team to use
 * instead. A teammate's invitation brings them into one, and setup is run again to pick it up.
 */
export function renderNoAccessToCreateTeam({ email }: { email: string }): InitRefusal {
  return makeRefusal(`${email} can't create a team`, [
    choiceName('a) Ask a team for an invitation'),
    plainWords('   They copy an invitation link in the web app (Users, "Copy invitation link").'),
    plainWords(`   Open it signed in as ${email}, then run setup again:`),
    commandLine(`   ${typedInitCommand()}`),
    '',
    choiceName('b) Use another account'),
    plainWords('   Log out, then run setup again and log in with it when setup asks:'),
    commandLine('   npx sherlo logout'),
    commandLine(`   ${typedInitCommand()}`),
  ]);
}

/**
 * `--team` names a team, but the person is in none. A team id can't be right then: there is no list
 * to pick from, and setup without `--team` makes the person's first team itself.
 */
export function renderNotInAnyTeam(): InitRefusal {
  return makeRefusal("You're not in any team yet", [
    plainWords('Run setup without a team, and it creates your first one:'),
    commandLine(FULL_INIT_COMMAND),
  ]);
}

/**
 * Setup can't tell which team to use: `--team` names one the person is not in (`teamFlag`), or no
 * `--team` was given and the person is in several. The teams they are in are listed with their ids,
 * so the rerun's `--team` is copied, never guessed.
 */
export function renderTeamNotChosen({
  teamFlag,
  teams,
}: {
  teamFlag: string | undefined;
  teams: Array<{ id: string; name: string }>;
}): InitRefusal {
  return makeRefusal(
    teamFlag
      ? `You're not in a team with the id ${teamFlag}`
      : `You're in ${teams.length} teams, so setup can't choose one for you`,
    [
      ...teams.map(({ id, name }) => `  ${name.padEnd(24)} ${chalk.dim(id)}`),
      '',
      plainWords('Run setup again with the team to use:'),
      commandLine(`${FULL_INIT_COMMAND} --${TEAM_OPTION} <id>`),
    ]
  );
}

/**
 * A browser login that ended without a token (canceled, expired, collected by another run). The
 * `sentence` is the login's own, said once; the fix is the whole setup again, which starts a new one.
 */
export function renderLoginNotFinished({ sentence }: { sentence: string }): InitRefusal {
  return makeRefusal(sentence, [plainWords('Run setup again:'), commandLine(typedInitCommand())]);
}

/**
 * The service refused a login it had accepted earlier in this same run: one just made in the
 * browser, or a saved one its first call already spent. A saved login refused at its first call
 * never comes here; setup logs in again by itself (../commands/init/steps/logIn).
 *
 * WHAT IS KNOWN, NOT WHY: a refusal names no cause, so the screen names none either. The fix is
 * to log in again, then run setup again.
 */
export function renderLoginRejected(): InitRefusal {
  return makeRefusal('Sherlo refused this login right after accepting it.', [
    plainWords('Log in again:'),
    commandLine(`npx sherlo ${LOGIN_COMMAND}`),
    ...rerunLines(),
  ]);
}

/**
 * The service refused the project's name as over its limit: the name setup took from the app is
 * too long. The way out keeps the app's own name: the project is made under a shorter name, and
 * setup is run again naming it.
 */
export function renderProjectNameTooLong({
  name,
  teamId,
}: {
  name: string;
  teamId: string;
}): InitRefusal {
  return makeRefusal(
    `The project name "${name}" is ${name.length} characters, over Sherlo's limit of ${MAX_PROJECT_NAME_LENGTH}.`,
    [
      plainWords('Create the project under a shorter name:'),
      commandLine(`npx sherlo project create --name "<shorter name>" --team ${teamId}`),
      '',
      plainWords('Then run setup with the projectIndex it prints:'),
      commandLine(`${typedInitCommand()} --project ${teamId}/<projectIndex>`),
    ]
  );
}

/**
 * Sherlo's servers could not be reached. `host` is the address that failed and `code` the network's
 * own code, both from the real error; ONE LINE says what failed where, with no brackets when there
 * is no code.
 *
 * WHAT TO CHECK, NOT AN ADDRESS TO OPEN: the API answers a browser with an error page even when it
 * is up, so opening it tells nobody whether it works.
 */
export function renderServiceUnreachable({
  host,
  code,
}: {
  host?: string;
  code?: string;
}): InitRefusal {
  const where = host ? ` at ${host}` : '';
  const why = code ? ` (${chalk.dim(code)})` : '';
  return makeRefusal(`Setup couldn't reach Sherlo${where}${why}.`, [
    plainWords('Check your internet connection, and that no VPN, proxy or firewall blocks it.'),
    ...rerunLines(),
  ]);
}

/**
 * Sherlo's service answered a team or project call with an error of its own, such as `HTTP 503`.
 * The service's words head the refusal. ONLY A PASSING FAILURE (a 5xx, a timeout) is waited out and
 * run again; any other answer would come back the same, so nothing is promised and the help block
 * under the refusal is the way out.
 */
export function renderServiceFailed({
  reason,
  passing,
}: {
  reason: string;
  passing: boolean;
}): InitRefusal {
  return makeRefusal(reason, passing ? [plainWords('Wait a few minutes.'), ...rerunLines()] : []);
}
