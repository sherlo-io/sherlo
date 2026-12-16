/**
 * WHAT `sherlo init` PRINTS WHEN THE ACCOUNT STOPS IT: each way out ends on the command to run
 * next, so the reader copies it rather than guessing it.
 */
import { describe, expect, it } from 'vitest';
import stripAnsi from '../../helpers/stripAnsi';
import { renderNoAccessToCreateProject, renderNotInAnyTeam } from '../initAccountRefusals';

function lines(below: string): string[] {
  return stripAnsi(below)
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

describe('the setup stops the account causes', () => {
  it('an account that cannot create projects is told to log out and then run setup again', () => {
    const { below } = renderNoAccessToCreateProject({
      team: 'Acme',
      teamId: 'k3j9x2ab',
      account: 'ana@acme.dev',
    });

    expect(lines(below).slice(-2)).toEqual(['npx sherlo logout', 'npx sherlo init']);
  });

  it('a person in no team is told to run setup without a team', () => {
    const { below } = renderNotInAnyTeam();

    expect(lines(below)).toEqual([
      'Run setup without a team, and it creates your first one:',
      'npx sherlo init',
    ]);
  });
});
