import ansiEscapes from 'ansi-escapes';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { captureTranscript } from '../../../../seams/transcriptSink';
import { renderLoginLink } from '../../../../render/login';
import { installBrowser, posedBrowser } from '../../../../seams/browser';
import {
  installSavedLogins,
  posedSavedLogins,
  type PosedLogins,
} from '../../../../seams/savedLogins';
import {
  installServerCalls,
  posedServerCalls,
  type ScriptedCall,
} from '../../../../seams/serverCalls';
import { installSurroundings, posedSurroundings } from '../../../../seams/surroundings';
import logIn, { type Person } from '../logIn';

const terminal = vi.hoisted(() => ({ isOne: false }));

// The one check every spinner and erase asks: the test says whether this run is a person's terminal.
vi.mock('../../../../seams/terminal', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../seams/terminal')>()),
  printsToATerminal: () => terminal.isOne,
}));

const SERVICE_ADDRESS = 'https://api.sherlo.io/graphql';
const ENV = { SKIP_INTRO: 'true', SHERLO_API_URL: SERVICE_ADDRESS };

const LOGIN_ID = 'lg7Qm2Xa';
const SAVED_TOKEN = 'sht_savedlogintoken0000000000000000';
const BROWSER_TOKEN = 'sht_browserlogintoken00000000000000';
const ENVIRONMENT_TOKEN = 'sht_environmenttoken00000000000000';
const EMAIL = 'anna@example.com';

const BROWSER_LOGIN: ScriptedCall[] = [
  {
    call: 'startCliLogin',
    with: {},
    answer: {
      loginId: LOGIN_ID,
      authorizeUrl: `https://app.sherlo.io/cli-login/${LOGIN_ID}`,
      expiresAt: '2026-10-01T12:10:00.000Z',
    },
  },
  {
    call: 'pollCliLogin',
    with: { loginId: LOGIN_ID },
    answer: { status: 'approved', email: EMAIL, token: BROWSER_TOKEN },
  },
];

const SAVED_LOGINS: PosedLogins = { [SERVICE_ADDRESS]: { email: EMAIL, token: SAVED_TOKEN } };

beforeEach(() => {
  terminal.isOne = false;
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('how setup logs in', () => {
  it('setup spends the saved login, and runs the browser login only when there is none', async () => {
    // Nothing is scripted for the service: a login started anyway would be an unscripted call.
    const withSaved = await runLogIn({ api: [], logins: SAVED_LOGINS });

    expect(withSaved.refusal).toBeUndefined();
    expect(withSaved.person).toEqual({
      login: { email: EMAIL, token: SAVED_TOKEN },
      isSaved: true,
    });

    const withNone = await runLogIn({ api: BROWSER_LOGIN });

    expect(withNone.refusal).toBeUndefined();
    expect(withNone.person).toEqual({
      login: { email: EMAIL, token: BROWSER_TOKEN },
      isSaved: false,
    });
    expect(withNone.printed).toContain('Waiting for you to click Authorize');
  });

  it('setup takes no token from its flags or the environment', async () => {
    vi.stubEnv('SHERLO_TOKEN', ENVIRONMENT_TOKEN);
    vi.stubEnv('SHERLO_PERSONAL_TOKEN', ENVIRONMENT_TOKEN);

    const withNone = await runLogIn({ api: BROWSER_LOGIN });
    const withSaved = await runLogIn({ api: [], logins: SAVED_LOGINS });

    // With no saved login the browser login ran, and with one the saved login was spent: never the
    // token the environment holds.
    expect(withNone.person?.login.token).toBe(BROWSER_TOKEN);
    expect(withSaved.person?.login.token).toBe(SAVED_TOKEN);
  });

  it('in a real terminal, the login link and the wait are erased once the login is answered', async () => {
    const eraseWholeBlock = ansiEscapes.eraseLines(1 + renderLoginLink('').length + 1);

    terminal.isOne = true;
    const inTerminal = await runLogIn({ api: BROWSER_LOGIN });

    expect(inTerminal.written).toContain(eraseWholeBlock);

    // Anywhere else nothing can be erased, so the link block stays.
    terminal.isOne = false;
    const inLog = await runLogIn({ api: BROWSER_LOGIN });

    expect(inLog.written).not.toContain(eraseWholeBlock);
  });
});

/** Run `logIn()` on posed seams: what it answered, what it printed and what it wrote to stdout. */
async function runLogIn(world: { api: ScriptedCall[]; logins?: PosedLogins }): Promise<{
  person: Person | undefined;
  printed: string;
  written: string;
  refusal: string | undefined;
}> {
  const surroundings = posedSurroundings({
    env: ENV,
    git: 'none',
    clock: ['2026-10-01T12:00:05.000Z'],
  });
  const uninstall = [
    installServerCalls(posedServerCalls(world.api)),
    installBrowser(posedBrowser({ opened: true })),
    installSavedLogins(posedSavedLogins(world.logins)),
    installSurroundings(surroundings),
    surroundings.installSettings(),
  ];

  vi.spyOn(console, 'log').mockImplementation(() => {});

  let written = '';
  vi.spyOn(process.stdout, 'write').mockImplementation(((chunk: string | Uint8Array) => {
    written += String(chunk);
    return true;
  }) as typeof process.stdout.write);

  let person: Person | undefined;
  let refusal: string | undefined;
  try {
    const transcript = await captureTranscript(async () => {
      person = await logIn().catch((error: Error) => {
        refusal = error.message;
        return undefined;
      });
    });

    return { person, printed: `${transcript.stdout}${transcript.stderr}`, written, refusal };
  } finally {
    vi.mocked(process.stdout.write).mockRestore();
    for (const undo of uninstall.reverse()) undo();
  }
}
