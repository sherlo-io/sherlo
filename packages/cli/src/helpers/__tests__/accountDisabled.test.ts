/**
 * A DISABLED ACCOUNT, in every way the tool calls the service.
 *
 * Each way is given the GraphQL error the API answers for a disabled person and must raise
 * {@link AccountDisabledError}; each command that turns a failed call into words must then print
 * the one signed line.
 */
import chalk from 'chalk';
import fs from 'fs';
import path from 'path';
import { describe, expect, it, vi } from 'vitest';
import createProjectRequest from '../../commands/projectCreate/createProjectRequest';
import listProjectsRequest from '../../commands/projectList/listProjectsRequest';
import createTeamRequest from '../../commands/teamCreate/createTeamRequest';
import listTeamsRequest from '../../commands/teamList/listTeamsRequest';
import refuseFailedServiceCall from '../../commands/init/project/refuseFailedServiceCall';
import { throwTokenRefusal } from '../../seams/serviceRefusedToken';
import {
  AccountDisabledError,
  errorOfScriptedType,
  errorTypesOfClientError,
  isAccountDisabled,
  refuseDisabledAccount,
} from '../accountDisabled';
import handleClientError from '../handleClientError';

chalk.level = 0;

const fetchMock = vi.hoisted(() => vi.fn());
vi.mock('node-fetch', () => ({ default: fetchMock }));

const { postGraphql } = await import('../graphqlRequest');

const SIGNED_LINE = 'ERROR: Your Sherlo account is disabled. Contact us at contact@sherlo.io.';
const DISABLED_ANSWER = { errors: [{ errorType: 'AccountDisabled', message: 'disabled' }] };

/** A fetch that answers every request with the disabled-account GraphQL error. */
const disabledEffects = {
  fetch: (async () => ({
    status: 200,
    ok: true,
    statusText: 'OK',
    json: async () => DISABLED_ANSWER,
  })) as never,
  endpointUrl: () => 'https://api.example.test/graphql',
};

async function failureOf(run: () => unknown): Promise<unknown> {
  try {
    await run();
  } catch (error) {
    return error;
  }
  throw new Error('the call ended without a failure');
}

describe('a disabled account stops every command', () => {
  it('prints the account-disabled line and exits 1 for every command that calls the service', async () => {
    fetchMock.mockResolvedValue({ status: 200, ok: true, json: async () => DISABLED_ANSWER });

    const callsOfTheService = {
      'a read of a test': () =>
        postGraphql({ endpointUrl: 'x', apiToken: 't', query: 'query q { q }', variables: {} }),
      'team list': () => listTeamsRequest({ personalToken: 't' }, disabledEffects),
      'team create': () => createTeamRequest({ name: 'a', personalToken: 't' }, disabledEffects),
      'project list': () =>
        listProjectsRequest({ teamId: 'tm000001', personalToken: 't' }, disabledEffects),
      'project create': () =>
        createProjectRequest(
          { name: 'a', teamId: 'tm000001', personalToken: 't' },
          disabledEffects
        ),
      'the sdk client, bare': () => throwTokenRefusal({ errorType: 'AccountDisabled' }),
      'the sdk client, inside graphQLErrors': () =>
        throwTokenRefusal({ graphQLErrors: [{ errorType: 'AccountDisabled' }] }),
    };

    for (const [name, call] of Object.entries(callsOfTheService)) {
      const failure = await failureOf(call);

      expect(failure, name).toBeInstanceOf(AccountDisabledError);
      await expect(
        refuseFailedServiceCall(failure as Error, 'creating-a-team', null),
        name
      ).rejects.toThrow(SIGNED_LINE);
    }

    await expect(
      handleClientError({ graphQLErrors: [{ errorType: 'AccountDisabled' }] })
    ).rejects.toThrow(SIGNED_LINE);
    expect(() => refuseDisabledAccount()).toThrow(SIGNED_LINE);
  });

  it('reads a refusal of a token as a refused token, not as a disabled account', async () => {
    fetchMock.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ errors: [{ errorType: 'Unauthorized' }] }),
    });

    await expect(
      postGraphql({ endpointUrl: 'x', apiToken: 't', query: 'query q { q }', variables: {} })
    ).rejects.toThrow('Authentication failed');
  });

  it('only the one request function turns AccountDisabled into an error', () => {
    const allowedPlaces: Record<string, string> = {
      'helpers/accountDisabled.ts':
        'defines the error, and raises it for the error type a pose scripted',
      'helpers/graphqlRequest.ts': 'the one request function every server call goes through',
      'seams/serviceRefusedToken.ts':
        'the sdk client door: the client throws its own error, there is no response to read here',
    };
    const sourceFolder = path.resolve(__dirname, '../..');
    const sourceFiles = (folder: string): string[] =>
      fs.readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
        const entryPath = path.join(folder, entry.name);
        if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(entryPath);
        return /\.tsx?$/.test(entry.name) ? [entryPath] : [];
      });

    const turnsIntoAnError = sourceFiles(sourceFolder)
      .filter((file) =>
        /throwIfAccountDisabled\(|new AccountDisabledError/.test(fs.readFileSync(file, 'utf8'))
      )
      .map((file) => path.relative(sourceFolder, file))
      .sort();

    expect(turnsIntoAnError).toEqual(Object.keys(allowedPlaces).sort());
  });

  it('names the disabled-account error so a log tells it from a plain error', () => {
    expect(new AccountDisabledError().name).toBe('AccountDisabledError');
  });

  it('names the error types of an sdk client error, bare or inside graphQLErrors', () => {
    expect(
      errorTypesOfClientError({ errorType: 'A', graphQLErrors: [{ errorType: 'B' }] })
    ).toEqual(['A', 'B']);
    expect(errorTypesOfClientError(undefined)).toEqual([undefined]);
    expect(isAccountDisabled(['Other', 'AccountDisabled'])).toBe(true);
    expect(isAccountDisabled([undefined, 'Other'])).toBe(false);
  });

  it('raises a scripted error type of a pose as the real requests do', () => {
    expect(errorOfScriptedType('AccountDisabled')).toBeInstanceOf(AccountDisabledError);
    expect(errorOfScriptedType('boom').message).toBe('boom');
  });
});
