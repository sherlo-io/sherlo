/**
 * THE LIVE SERVER CALLS that go through the sdk client - the request is handed to the client whole,
 * and the client's answer is handed back whole.
 */
import { describe, expect, it, vi } from 'vitest';

const startedRun = {
  devices: [
    { id: 'pixel7', osVersion: '14', theme: 'light', locale: 'en_US', fontScale: 'default' },
  ],
  capture: [{ platform: 'android', full: true, capturedStories: 24, storiesInBundle: 24 }],
};

const sdkClientMock = vi.hoisted(() => ({
  joinBuild: vi.fn(),
  factory: vi.fn(),
}));

vi.mock('@sherlo/sdk-client', () => ({
  default: sdkClientMock.factory.mockImplementation(() => ({ joinBuild: sdkClientMock.joinBuild })),
}));

import {
  liveServerCalls,
  posedServerCalls,
  type ScriptedCall,
  type ServerCalls,
} from '../serverCalls';
import {
  CreateProjectAuthError,
  CreateProjectNameTooLongError,
} from '../../commands/projectCreate/createProjectRequest';
import {
  ListProjectsAuthError,
  TeamNotFoundError,
} from '../../commands/projectList/listProjectsRequest';
import { CreateTeamAuthError } from '../../commands/teamCreate/createTeamRequest';
import { ListTeamsAuthError } from '../../commands/teamList/listTeamsRequest';

describe('the server a pose declares', () => {
  const asks: Record<string, (calls: ServerCalls) => Promise<unknown>> = {
    listProjects: (calls) => calls.listProjects({ teamId: 't1', personalToken: 'sht_x' }),
    listTeams: (calls) => calls.listTeams({ personalToken: 'sht_x' }),
    createTeam: (calls) => calls.createTeam({ name: 'Acme', personalToken: 'sht_x' }),
    createProject: (calls) =>
      calls.createProject({ name: 'App', teamId: 't1', personalToken: 'sht_x' }),
  };

  async function raisedBy(call: string, errorName: string) {
    const scripted = { call, with: {}, answer: { error: 'said so', errorName } };
    const calls = posedServerCalls([scripted as unknown as ScriptedCall]);
    return asks[call](calls).catch((error: unknown) => error);
  }

  it('raises each named server error as its own class', async () => {
    const named = [
      ['listProjects', 'TeamNotFoundError', TeamNotFoundError],
      ['listTeams', 'ListTeamsAuthError', ListTeamsAuthError],
      ['createTeam', 'CreateTeamAuthError', CreateTeamAuthError],
      ['listProjects', 'ListProjectsAuthError', ListProjectsAuthError],
      ['createProject', 'CreateProjectAuthError', CreateProjectAuthError],
    ] as const;

    for (const [call, errorName, ErrorClass] of named) {
      const raised = await raisedBy(call, errorName);

      expect(raised, errorName).toBeInstanceOf(ErrorClass);
      expect((raised as Error).message).toBe('said so');
    }
  });

  it('raises a project name over the limit with the asked name and team, and any other name as a plain error', async () => {
    const tooLong = await raisedBy('createProject', 'CreateProjectNameTooLongError');

    expect(tooLong).toBeInstanceOf(CreateProjectNameTooLongError);
    expect((tooLong as CreateProjectNameTooLongError).asked).toEqual({ name: 'App', teamId: 't1' });

    for (const name of ['NotAKnownName', 'toString', 'constructor']) {
      const unnamed = await raisedBy('listTeams', name);

      expect(unnamed, name).toBeInstanceOf(Error);
      expect((unnamed as Error).message, name).toBe('said so');
    }
  });
});

describe('liveServerCalls', () => {
  it('joinBuild sends the request through the sdk client and answers the run, the platforms it waits for and the started run', async () => {
    const answer = { build: { index: 7 }, waitingFor: [], startedRun };
    sdkClientMock.joinBuild.mockResolvedValue(answer);
    const request = { joinKey: 'github-123', platform: 'ios', projectIndex: 1, teamId: 'team' };

    const joined = await liveServerCalls.joinBuild({
      token: 'sht_personal',
      ...request,
    } as unknown as Parameters<typeof liveServerCalls.joinBuild>[0]);

    expect(sdkClientMock.joinBuild).toHaveBeenCalledWith(request);
    expect(joined).toBe(answer);
  });
});
