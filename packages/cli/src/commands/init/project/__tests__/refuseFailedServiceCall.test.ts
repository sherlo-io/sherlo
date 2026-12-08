import { describe, expect, it } from 'vitest';
import { installServerCalls, posedServerCalls } from '../../../../seams/serverCalls';
import { CreateProjectAuthError } from '../../../projectCreate/createProjectRequest';
import { ListProjectsAuthError } from '../../../projectList/listProjectsRequest';
import { CreateTeamAuthError } from '../../../teamCreate/createTeamRequest';
import { ListTeamsAuthError } from '../../../teamList/listTeamsRequest';
import { whyRefused } from '../refuseFailedServiceCall';

describe('whose refusal a failed service call was', () => {
  it('a refusal of the team list or of a new team is the login, with no call asked', async () => {
    const uninstall = installServerCalls(posedServerCalls([]));

    try {
      await expect(whyRefused(new ListTeamsAuthError('HTTP 401'), 'tok')).resolves.toBe(
        'dead-login'
      );
      await expect(whyRefused(new CreateTeamAuthError('HTTP 401'), 'tok')).resolves.toBe(
        'dead-login'
      );
    } finally {
      uninstall();
    }
  });

  it('a refusal of a project call while the team list answers is no access', async () => {
    const uninstall = installServerCalls(
      posedServerCalls([
        { call: 'listTeams', with: {}, answer: { teams: [] } },
        { call: 'listTeams', with: {}, answer: { teams: [] } },
      ])
    );

    try {
      await expect(whyRefused(new ListProjectsAuthError('HTTP 401'), 'tok')).resolves.toBe(
        'no-access'
      );
      await expect(whyRefused(new CreateProjectAuthError('HTTP 401'), 'tok')).resolves.toBe(
        'no-access'
      );
    } finally {
      uninstall();
    }
  });

  it('a failure that is no refusal is none', async () => {
    await expect(whyRefused(new Error('boom'), 'tok')).resolves.toBeNull();
  });
});
