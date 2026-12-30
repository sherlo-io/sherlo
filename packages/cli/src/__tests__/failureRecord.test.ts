/**
 * WHAT IS LEFT BEHIND WHEN SOMETHING FAILS: the record of the last command, the error report, the
 * error a command throws and what a child program printed. None of them may carry a secret.
 */
import { build } from 'esbuild';
import fs from 'fs';
import { createRequire } from 'module';
import os from 'os';
import path from 'path';
import { stripVTControlCharacters } from 'util';
import { compileFunction } from 'vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { version } from '../../package.json';
import { readLastCommand } from '../commands/shared';
import { recordLastCommand } from '../commands';
import { GITHUB_SESSION_PREFIX } from '../constants';
import {
  AccountDisabledError,
  blankReportAndErrorLines,
  blankSecrets,
  BLANKED,
  reporting,
  spinner,
  throwError,
} from '../helpers';
import runShellCommand from '../helpers/runShellCommand';
import { INTRO_HEADER, INTRO_TAGLINE } from '../render';
import { openOutsideWorld, type OutsideWorld } from './outsideWorld';

const PROJECT_KEY = `${'a'.repeat(32)}k3j9x2ab4`;

/** A secret of every shape the tool knows, each built here so none is written in the source. */
const SECRETS = [
  PROJECT_KEY,
  `sht_${'a'.repeat(24)}`,
  `Bearer ${'b'.repeat(16)}`,
  `sk-${'a'.repeat(22)}`,
  `ghp_${'a'.repeat(22)}`,
  `xoxb-${'1'.repeat(16)}`,
  `AKIA${'A'.repeat(16)}`,
  `${GITHUB_SESSION_PREFIX}eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJhYmNkZWZnaCJ9.c2lnbmF0dXJlMTIz`,
];

let world: OutsideWorld | undefined;

afterEach(async () => {
  await world?.close();
  world = undefined;
});

describe('what is left behind when something fails', () => {
  it('a failed command leaves a record with no secret', async () => {
    world = await openOutsideWorld();
    const outside = world;

    /** Runs one command in the project standing now, and ends its process with `exitCode`. */
    async function command(name: string, options: object, exitCode: number, print: () => void) {
      let endProcess: (code: number) => void = () => {};
      const catchExit = (_event: string, handler: never) => {
        endProcess = handler;
        return process;
      };
      const once = vi.spyOn(process, 'once').mockImplementation(catchExit as never);
      await outside.run(() => {
        recordLastCommand(name, options);
        print();
      });
      once.mockRestore();
      endProcess(exitCode);
    }

    const project = outside.project();
    const recordFile = () => fs.readFileSync('.sherlo/last-command.json', 'utf8');

    await command(
      'test',
      { platform: 'ios', projectToken: 'first-secret', Token: 'second-secret', emptyToken: '' },
      1,
      () => {
        process.stdout.write(`${INTRO_HEADER}\n${INTRO_TAGLINE}\n\n`);
        process.stderr.write('\u001b[31mBuilding the Android app failed\u001b[0m\n');
        process.stderr.write(`Refused: the token ${SECRETS[1]} was not accepted\n`);
        process.stdout.write('AI agents: this error can usually be fixed without the person.\n');
        process.stdout.write(`${'─'.repeat(10)}\n\nNeed help?\n`);
      }
    );

    const errorLines = [
      'Building the Android app failed',
      `Refused: the token ${BLANKED} was not accepted`,
    ];
    expect(JSON.parse(recordFile())).toEqual({
      command: 'test',
      flags: { platform: 'ios', projectToken: '[hidden]', Token: '[hidden]', emptyToken: '' },
      exitCode: 1,
      errorLines,
    });
    expect(readLastCommand()).toEqual({ command: 'test', exitCode: 1, errorLines });
    expect(fs.readFileSync(path.join(project, '.sherlo', '.gitignore'), 'utf8')).toBe('*\n');

    // The person's words are left out: the record says only that they were given.
    await command('review', { reject: ['Feed'], comment: 'Our launch slipped' }, 1, () => {});
    expect(JSON.parse(recordFile()).flags).toEqual({ reject: ['Feed'], comment: '[hidden]' });
    await command('answer', { message: 'Our launch slipped', resolve: true }, 1, () => {});
    expect(JSON.parse(recordFile()).flags).toEqual({ message: '[hidden]', resolve: true });

    // A command that refuses by ending the process itself is recorded too.
    await command('test', {}, 2, () => {
      process.stderr.write('No devices in the config\n');
      expect(() => process.exit(2)).toThrow();
    });
    expect(readLastCommand()).toEqual({
      command: 'test',
      exitCode: 2,
      errorLines: ['No devices in the config'],
    });

    fs.writeFileSync('.sherlo/.gitignore', 'my-own-rule\n');
    await command('view', {}, 0, () => process.stdout.write('Done\n'));
    expect(readLastCommand()).toEqual({ command: 'view', exitCode: 0, errorLines: [] });
    expect(fs.readFileSync('.sherlo/.gitignore', 'utf8')).toBe('my-own-rule\n');

    // Once the project keeps scenes in `.sherlo`, the file the record laid stops hiding them.
    fs.writeFileSync('.sherlo/.gitignore', '*\n');
    fs.mkdirSync('.sherlo/scenes');
    await command('view', {}, 0, () => {});
    expect(fs.readFileSync('.sherlo/.gitignore', 'utf8')).toBe(
      '*\n!.gitignore\n!data.json\n!/scenes/\n!/scenes/**\n'
    );

    // A folder that cannot be written: the command ends as it would, with no record.
    outside.project({ '.sherlo': 'a file where the folder should be' });
    await command('login', {}, 0, () => {});
    expect(readLastCommand()).toBeUndefined();
  });

  it('a report carries no secret', async () => {
    const sentry = {
      init: vi.fn(),
      setContext: vi.fn(),
      setTag: vi.fn(),
      addBreadcrumb: vi.fn(),
      setExtra: vi.fn(),
      captureException: vi.fn(),
      flush: vi.fn(),
    };

    /**
     * The error reporter as built for one stack: the real reporter and the real API client, bundled
     * as a release bundles them, with the client's stage file saying `stack` and a stand-in for the
     * Sentry library.
     */
    async function builtForStack(stack: string) {
      const bundle = await build({
        entryPoints: [path.join(__dirname, '../helpers/reporting.ts')],
        bundle: true,
        write: false,
        logLevel: 'error',
        platform: 'node',
        format: 'cjs',
        external: ['@sentry/node'],
        plugins: [
          {
            name: 'stage-file',
            setup: (bundling) =>
              bundling.onLoad({ filter: /sdk-client[\\/]dist[\\/]env\.json$/ }, (file) => ({
                contents: JSON.stringify({
                  ...JSON.parse(fs.readFileSync(file.path, 'utf8')),
                  stage: stack,
                }),
                loader: 'json',
              })),
          },
        ],
      });
      const loaded = { exports: {} as { default: typeof reporting } };
      const load = createRequire(__filename);
      compileFunction(bundle.outputFiles[0].text, ['require', 'module', 'exports'])(
        (name: string) => (name === '@sentry/node' ? sentry : load(name)),
        loaded,
        loaded.exports
      );
      const built = loaded.exports.default;
      sentry.init.mockClear();
      built.init();
      return { built, options: sentry.init.mock.calls[0][0] };
    }

    const local = await builtForStack('local');
    expect(local.options.dsn).toBeUndefined();
    expect(local.options.environment).toBe('local');

    const test = await builtForStack('test');
    expect(test.options.dsn).toContain('.ingest.us.sentry.io/4508388094574592');
    expect(test.options.environment).toBe('test');
    expect(test.options.release).toBe(`sherlo-cli@${version}`);

    const secrets = SECRETS.join(' and ');
    const error = Object.assign(new Error(`Invalid token: ${secrets}`), {
      stdout: `out ${secrets}`,
      stderr: `err ${secrets}`,
      cause: new Error(`inner ${secrets}`),
    });
    error.stack = `Error: ${secrets}\n    at x`;
    test.built.captureException(error);

    const sent = sentry.captureException.mock.calls[0][0];
    const everything = JSON.stringify([
      sent.message,
      sent.stack,
      sent.cause.message,
      sentry.setExtra.mock.calls,
    ]);
    for (const secret of SECRETS) expect(everything, secret).not.toContain(secret);
    expect(sent.message).toContain(`Invalid token: ${BLANKED}`);

    // What a person sends with `sherlo feedback`.
    const feedback = blankReportAndErrorLines(`key ${SECRETS[3]}`, {
      cliVersion: '1.0.0',
      lastCommand: { command: 'test', exitCode: 1, errorLines: [`401 ${SECRETS[2]}`, 'plain'] },
    } as never);
    expect(feedback.report).toBe(`key ${BLANKED}`);
    expect(feedback.context.lastCommand?.errorLines).toEqual([`401 ${BLANKED}`, 'plain']);
    expect(feedback.context.cliVersion).toBe('1.0.0');
  });

  it('a thrown error keeps its words and loses its keys', () => {
    function thrownBy(params: Parameters<typeof throwError>[0]): string {
      try {
        throwError(params);
      } catch (error) {
        return stripVTControlCharacters((error as Error).message);
      }
    }

    for (const secret of SECRETS) {
      expect(blankSecrets(`before ${secret} after`)).toBe(`before ${BLANKED} after`);
    }
    const ordinary = 'npx sherlo test --projectRoot ./app crashed with exit 1 at step 3';
    expect(blankSecrets(ordinary)).toBe(ordinary);

    const refusal = thrownBy({
      message: `Request failed for token ${PROJECT_KEY}: 401`,
      above: 'Before the error',
      below: 'Check your token',
    });
    expect(refusal).toContain(`Request failed for token ${BLANKED}: 401`);
    expect(refusal).toContain('Before the error');
    expect(refusal).toContain('Check your token');
    expect(refusal).not.toContain(PROJECT_KEY);

    const unexpected = thrownBy({
      type: 'unexpected',
      error: Object.assign(new Error(`Upload failed for ${PROJECT_KEY}`), {
        stderr: 'exit code 1',
      }),
    });
    expect(unexpected).toContain('UNEXPECTED ERROR');
    expect(unexpected).toContain(`Upload failed for ${BLANKED}`);
    expect(unexpected).toContain('exit code 1');
    expect(unexpected).not.toContain(PROJECT_KEY);
    expect(unexpected).not.toContain('cause:');

    const refused = {
      code: 'ECONNREFUSED',
      address: '127.0.0.1',
      port: 4000,
      message: 'connect ECONNREFUSED 127.0.0.1:4000',
    };
    const reason = 'ECONNREFUSED 127.0.0.1:4000 - connect ECONNREFUSED 127.0.0.1:4000';
    const failedFetch = Object.assign(new Error('fetch failed'), { cause: refused });
    expect(thrownBy({ type: 'unexpected', error: failedFetch })).toContain(`cause: ${reason}`);

    const apiError = Object.assign(new Error('fetch failed'), { networkError: failedFetch });
    expect(thrownBy({ type: 'unexpected', error: apiError })).toContain(
      `cause: fetch failed <- ${reason}`
    );

    // A disabled account has its final words already: it goes on as the same error.
    const disabled = new AccountDisabledError();
    for (const params of [
      { message: 'other', errorToReport: disabled },
      { type: 'unexpected' as const, error: disabled },
    ]) {
      let caught: unknown;
      try {
        throwError(params);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBe(disabled);
    }
  });

  it('starting reporting prints no warning', async () => {
    const warnings: string[] = [];
    const listen = (warning: Error) => warnings.push(`${warning.name} ${warning.message}`);
    process.on('warning', listen);

    reporting.init();
    // Node raises a warning on the next turn of the loop. A deprecation warning here would be
    // printed into the answer of a command run with `--json`.
    await new Promise((resolve) => setImmediate(resolve));
    process.off('warning', listen);

    expect(warnings.filter((warning) => warning.startsWith('DeprecationWarning'))).toEqual([]);
  });

  it('child output arrives whole and in order', async () => {
    async function failureOf(script: string, extra: object = { keepPrintedOrder: true }) {
      return (await runShellCommand({
        command: `node -e "${script}"`,
        projectRoot: os.tmpdir(),
        ...extra,
      }).catch((error: unknown) => error)) as {
        printed?: string;
        stdout?: string;
        stderr?: string;
      };
    }

    const BOTH_STREAMS = `process.stderr.write('first\\n'); setTimeout(() => { process.stdout.write('second\\n'); setTimeout(() => { process.stderr.write('third\\n'); process.exit(1); }, 50); }, 50);`;
    const inOrder = await failureOf(BOTH_STREAMS);
    expect(inOrder.printed).toBe('first\nsecond\nthird');
    expect(inOrder.stdout).toBe('second');
    expect(inOrder.stderr).toBe('first\nthird');

    // The two bytes of one letter, written apart.
    const split = await failureOf(
      `process.stdout.write(Buffer.from([0xc5])); setTimeout(() => { process.stdout.write(Buffer.from([0xbc])); setTimeout(() => process.exit(1), 50); }, 50);`,
      { keepPrintedOrder: true, encoding: 'buffer' }
    );
    expect(split.printed).toBe('ż');

    expect((await failureOf('process.exit(1)')).printed).toBeUndefined();

    // A caller that shows nothing holds no second copy of the output.
    const unasked = await failureOf(BOTH_STREAMS, {});
    expect(unasked.printed).toBeUndefined();
    expect(unasked.stderr).toBe('first\nthird');
  });

  it('a terminal with no width still redraws once', () => {
    function clearsPerFrame(columns: number): number[] {
      let clears = 0;
      const stream = {
        columns,
        isTTY: true,
        write: () => true,
        cursorTo() {},
        moveCursor() {},
        clearLine() {
          clears += 1;
        },
      };
      const spinning = spinner({
        text: 'Checking requirements',
        isEnabled: true,
        stream: stream as unknown as NodeJS.WritableStream,
      });

      return [1, 2, 3, 4, 5].map(() => {
        clears = 0;
        spinning.render();
        return clears;
      });
    }

    const unknownWidth = clearsPerFrame(0);
    expect(unknownWidth.every((clears) => clears <= 1)).toBe(true);
    expect(unknownWidth).toEqual(clearsPerFrame(80));
  });
});
