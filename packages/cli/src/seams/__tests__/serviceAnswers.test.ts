/**
 * What the CLI makes of the service's answers: a disabled account, a refused token, the day limit,
 * and the trade of a GitHub job's ID token.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openOutsideWorld } from '../../__tests__/outsideWorld';
import { AccountDisabledError } from '../../helpers/accountDisabled';
import { serviceRefusedTheDayLimit } from '../dayLimitRefusal';
import { liveServerCalls } from '../serverCalls';
import { ServiceRefusedTokenError } from '../serviceRefusedToken';

let world: Awaited<ReturnType<typeof openOutsideWorld>>;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(async () => {
  await world.close();
});

const PERSONAL_TOKEN = `sht_${'a'.repeat(32)}`;
const PROJECT_TOKEN = `${'b'.repeat(32)}k3j9x2ab4`;

const sendFeedback = () =>
  liveServerCalls.sendFeedback({
    personalToken: PERSONAL_TOKEN,
    kind: 'bug',
    report: 'the text',
    context: {},
  } as never);
const logOut = () => liveServerCalls.logOutCli({ personalToken: PERSONAL_TOKEN });
const joinBuild = () => liveServerCalls.joinBuild({ token: PROJECT_TOKEN } as never);

/** From now on the service answers every GraphQL request with this status and these errors. */
function serviceAnswersWith(status: number, errors: object[]): void {
  world.service.route('POST', new URL(world.service.url).pathname, () => ({
    status,
    body: { data: null, errors },
  }));
}

describe("the service's refusals", () => {
  it('a disabled account is recognised before a 401', async () => {
    const disabled = { errorType: 'AccountDisabled', message: 'disabled' };
    const unauthorized = { errorType: 'UnauthorizedException', message: 'Unauthorized' };
    const calls = [joinBuild, logOut, sendFeedback, liveServerCalls.startCliLogin];

    serviceAnswersWith(200, [disabled]);
    for (const call of calls) {
      await expect(call()).rejects.toBeInstanceOf(AccountDisabledError);
    }

    // An account request reads every error, so a disabled account wins over a refused token.
    serviceAnswersWith(200, [unauthorized, disabled]);
    await expect(
      liveServerCalls.listTeams({ apiToken: PERSONAL_TOKEN } as never)
    ).rejects.toBeInstanceOf(AccountDisabledError);

    // The body of an HTTP 401 is not read, so there the token counts as refused.
    serviceAnswersWith(401, [disabled]);
    await expect(logOut()).rejects.toBeInstanceOf(ServiceRefusedTokenError);
  });

  it('a 401 is a refused token', async () => {
    serviceAnswersWith(401, [{ message: 'Unauthorized' }]);
    await expect(logOut()).rejects.toBeInstanceOf(ServiceRefusedTokenError);
    await expect(sendFeedback()).rejects.toThrow('Sherlo refused the token.');

    serviceAnswersWith(200, [{ errorType: 'UnauthorizedException', message: 'Unauthorized' }]);
    await expect(logOut()).rejects.toBeInstanceOf(ServiceRefusedTokenError);
    await expect(sendFeedback()).rejects.toBeInstanceOf(ServiceRefusedTokenError);

    serviceAnswersWith(200, [{ errorType: 'Other', message: 'something else broke' }]);
    for (const call of [logOut, sendFeedback]) {
      const error = await call().then(
        () => undefined,
        (thrown) => thrown
      );
      expect(error).not.toBeInstanceOf(ServiceRefusedTokenError);
      expect(error.message).toContain('something else broke');
    }
  });

  it('login calls send a placeholder credential', async () => {
    world.service.answer('startCliLogin', {
      loginId: 'login-1',
      pollSecret: 'secret-1',
      authorizeUrl: 'https://app.sherlo.io/cli-login/login-1',
      expiresAt: '2030-01-01T00:00:00.000Z',
    });
    world.service.answer('pollCliLogin', { status: 'pending' });

    await liveServerCalls.startCliLogin();
    await liveServerCalls.pollCliLogin({ loginId: 'login-1', pollSecret: 'secret-1' });

    const sent = world.service.requests().map((request) => String(request.headers.authorization));
    expect(sent).toHaveLength(2);
    for (const authorization of sent) {
      // The service drops an empty Authorization before it reads the request.
      expect(authorization).not.toBe('');
      expect(authorization).not.toContain('sht_');
      expect(authorization.length).toBeLessThan(32);
    }
  });

  it('the day limit is told apart from other refusals', async () => {
    const refusalOf = () =>
      sendFeedback().then(
        () => undefined,
        (thrown) => thrown
      );

    world.service.refuse('sendFeedback', {
      errorType: 'FeedbackDayLimitReached',
      message: 'At most 20 feedback reports a day',
    });
    expect(serviceRefusedTheDayLimit(await refusalOf())).toBe(true);

    world.service.refuse('sendFeedback', {
      errorType: 'BadFeedbackKind',
      message: 'At most 20 feedback reports a day',
    });
    expect(serviceRefusedTheDayLimit(await refusalOf())).toBe(false);

    expect(serviceRefusedTheDayLimit({ errorType: 'FeedbackDayLimitReached' })).toBe(true);
    expect(serviceRefusedTheDayLimit(new Error('fetch failed'))).toBe(false);
    expect(serviceRefusedTheDayLimit(undefined)).toBe(false);
  });

  it('a GitHub token trade answers a session or why not', async () => {
    const asked: URL[] = [];
    world.service.route('GET', '/job', ({ url }) => {
      asked.push(url);
      return { body: { value: 'the-id-token' } };
    });
    vi.stubEnv('ACTIONS_ID_TOKEN_REQUEST_URL', `${new URL(world.service.url).origin}/job?v=2`);
    vi.stubEnv('ACTIONS_ID_TOKEN_REQUEST_TOKEN', 'job-request-token');
    const request = { repository: 'acme-mobile/shop-app', teamId: 'k3j9x2ab' };
    const trade = () => liveServerCalls.tradeGitHubIdToken(request);

    world.service.answer('tradeGithubIdToken', { status: 'SIGNED_IN', token: 'the-session' });
    await expect(trade()).resolves.toEqual({ status: 'signed-in', token: 'the-session' });
    expect(world.service.requests('tradeGithubIdToken')[0].variables).toEqual({
      idToken: 'the-id-token',
      ...request,
    });
    expect(asked[0].searchParams.get('v')).toBe('2');
    expect(asked[0].searchParams.get('audience')).toBeTruthy();

    world.service.answer('tradeGithubIdToken', { status: 'NOT_CONNECTED', teamName: 'Acme' });
    await expect(trade()).resolves.toEqual({ status: 'not-connected', teamName: 'Acme' });

    world.service.answer('tradeGithubIdToken', { status: 'SIGNED_IN' });
    await expect(trade()).rejects.toThrow('neither a session nor a team');
  });
});
