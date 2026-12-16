/**
 * WHAT `sherlo project create` PRINTS, and - much more importantly - WHAT IT
 * DOES NOT.
 *
 * Pure, like everything under ./: state in, print-call argument lists out.
 *
 * THE RULE THIS FILE EXISTS TO ENFORCE: the CLI never prints a whole API
 * response. This renderer takes TWO named values (name, index) and can
 * physically not print a third: an api field added tomorrow does not appear in
 * a log tomorrow.
 *
 * THE PERSONAL TOKEN IS NOT AMONG THEM, and never will be. It is the caller's
 * own long-lived credential; it was on the command line, it does not need to be
 * on the screen, and there is no version of "helpfully echoing it" that is
 * worth a leak.
 *
 * The project's name and index are safe to republish, so they are emitted as
 * key=value lines (../render/pushSpine's renderOutputKeys) for CI to scrape.
 */
import chalk from 'chalk';
import { renderOutputKeys } from './pushSpine';

/** What the service answers when a project is made. */
export type ProjectCreated = {
  name: string;
  index: number;
};

/**
 * NO TOKEN COMES WITH A NEW PROJECT ANY MORE: a person works from their own computer on their
 * login, CI on GitHub signs in once GitHub is connected, and only CI elsewhere needs a token. Both
 * are set up on the project's page, so the command names that page.
 */
export type ProjectCreatedLines = ProjectCreated & {
  /** The project's page in the web app, where GitHub is connected and a CI token is made. */
  projectPageUrl: string;
};

/** Every line the command prints on success, in order. */
export function renderProjectCreated({
  name,
  index,
  projectPageUrl,
}: ProjectCreatedLines): string[] {
  return [
    `${chalk.green('✔')}  Created project ${chalk.bold(name)}`,
    '',
    ...renderOutputKeys({ projectIndex: index, projectName: name }),
    '',
    `For pull request tests, connect GitHub on the project's page, or make a CI token there for CI not on GitHub:`,
    `  ${chalk.cyan(projectPageUrl)}`,
    '',
  ];
}
