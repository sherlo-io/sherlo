import { afterEach, describe, expect, it, vi } from 'vitest';
import { installServerCalls, type ServerCalls } from '../../seams/serverCalls';
import { AuthError } from '../buildStatusRequest';
import { CodedRequestError, GRAPHQL_ERRORS_PREFIX } from '../graphqlRequest';
import {
  isAnyListIncomplete,
  QUERY_NOT_AVAILABLE_CODE,
  readStoriesDiffScope,
  STORIES_NOT_AVAILABLE_CODE,
} from '../readStoriesDiffScope';
import {
  CAPTURED_STORY,
  FINISHED_TEST_ON_IOS,
  REUSED_STORY,
  TEST_UNDER_READ,
  WHOLE_PAGE,
} from './support/storiesDiffScopeFixture';

let uninstall: (() => void) | undefined;

afterEach(() => uninstall?.());

function serverAnswering(getStoriesDiffScope: ReturnType<typeof vi.fn>): void {
  uninstall = installServerCalls({ getStoriesDiffScope } as unknown as ServerCalls);
}

describe('the read of every story of a test (readStoriesDiffScope)', () => {
  it('reads every page of a cut list and joins them in order', async () => {
    const getStoriesDiffScope = vi
      .fn()
      .mockResolvedValueOnce({ isCut: true, nextAfter: 'ios#2', stories: [CAPTURED_STORY] })
      .mockResolvedValueOnce({ isCut: false, stories: [REUSED_STORY] });
    serverAnswering(getStoriesDiffScope);

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios?.diffScopeStories).toEqual([CAPTURED_STORY, REUSED_STORY]);
    expect(isAnyListIncomplete(lists)).toBe(false);
    expect(getStoriesDiffScope).toHaveBeenLastCalledWith(
      expect.objectContaining({ platform: 'ios', after: 'ios#2' })
    );
  });

  it('says the list is not available, with no list, when the team has no viewer', async () => {
    serverAnswering(vi.fn().mockResolvedValue(null));

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios).toEqual({ diffScopeStoriesNotAvailable: STORIES_NOT_AVAILABLE_CODE });
    expect(STORIES_NOT_AVAILABLE_CODE).toBe('noDiffScopeViewer');
    expect(isAnyListIncomplete(lists)).toBe(false);
  });

  it.each([
    ['GraphQL', 'Cannot query field "getStoriesDiffScope" on type "Query".'],
    [
      'AppSync',
      "Validation error of type FieldUndefined: Field 'getStoriesDiffScope' in type 'Query' is undefined",
    ],
  ])(
    'says the list is not available, with no error, when the service has no query (%s)',
    async (_service, message) => {
      serverAnswering(
        vi
          .fn()
          .mockRejectedValue(
            new CodedRequestError(
              `${GRAPHQL_ERRORS_PREFIX}${JSON.stringify([{ message }])}`,
              'graphqlError'
            )
          )
      );

      const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

      expect(lists.ios).toEqual({ diffScopeStoriesNotAvailable: QUERY_NOT_AVAILABLE_CODE });
      expect(QUERY_NOT_AVAILABLE_CODE).toBe('noDiffScopeQuery');
      expect(isAnyListIncomplete(lists)).toBe(false);
    }
  );

  it('still says the list is incomplete for another GraphQL error of the query', async () => {
    serverAnswering(
      vi
        .fn()
        .mockRejectedValue(
          new CodedRequestError(`${GRAPHQL_ERRORS_PREFIX}[{"message":"boom"}]`, 'graphqlError')
        )
    );

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios?.diffScopeStoriesIncomplete).toBe('graphqlError');
  });

  it('says the list is incomplete when a failure with the same words is no coded request error', async () => {
    serverAnswering(
      vi.fn().mockRejectedValue(new Error('Cannot query field "getStoriesDiffScope" on type'))
    );

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios?.diffScopeStoriesIncomplete).toBe('requestFailed');
  });

  it('says the list is incomplete when the query is named but its field is not unknown', async () => {
    serverAnswering(
      vi
        .fn()
        .mockRejectedValue(
          new CodedRequestError(
            `${GRAPHQL_ERRORS_PREFIX}[{"message":"getStoriesDiffScope failed"}]`,
            'graphqlError'
          )
        )
    );

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios?.diffScopeStoriesIncomplete).toBe('graphqlError');
  });

  it('says the list is incomplete when the unknown field is another query than the story list', async () => {
    serverAnswering(
      vi
        .fn()
        .mockRejectedValue(
          new CodedRequestError(
            `${GRAPHQL_ERRORS_PREFIX}[{"message":"Cannot query field \"other\" on type"}]`,
            'graphqlError'
          )
        )
    );

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios?.diffScopeStoriesIncomplete).toBe('graphqlError');
  });

  it('says the list is incomplete when a later page fails, and keeps what was read', async () => {
    serverAnswering(
      vi
        .fn()
        .mockResolvedValueOnce({ isCut: true, nextAfter: 'ios#2', stories: [CAPTURED_STORY] })
        .mockRejectedValueOnce(new CodedRequestError('HTTP 500: Internal Server Error', 'http500'))
    );

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios?.diffScopeStoriesIncomplete).toBe('http500');
    expect(lists.ios?.diffScopeStories).toEqual([CAPTURED_STORY]);
    expect(isAnyListIncomplete(lists)).toBe(true);
  });

  it('says the list is incomplete when the service cuts it and names no next page', async () => {
    serverAnswering(vi.fn().mockResolvedValue({ ...WHOLE_PAGE, isCut: true }));

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios?.diffScopeStoriesIncomplete).toBe('noNextPage');
    expect(isAnyListIncomplete(lists)).toBe(true);
  });

  it('names a refused token as authRefused', async () => {
    serverAnswering(vi.fn().mockRejectedValue(new AuthError('Authentication failed - check it')));

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios?.diffScopeStoriesIncomplete).toBe('authRefused');
  });

  it('names a page failure the service gave no code for as a failed request', async () => {
    serverAnswering(vi.fn().mockRejectedValue(new Error('socket hang up')));

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, FINISHED_TEST_ON_IOS);

    expect(lists.ios?.diffScopeStoriesIncomplete).toBe('requestFailed');
  });

  it('asks nothing for a platform the test did not run on', async () => {
    const getStoriesDiffScope = vi.fn();
    serverAnswering(getStoriesDiffScope);

    const lists = await readStoriesDiffScope(TEST_UNDER_READ, { runStatus: 'finished' });

    expect(lists).toEqual({});
    expect(getStoriesDiffScope).not.toHaveBeenCalled();
  });
});
