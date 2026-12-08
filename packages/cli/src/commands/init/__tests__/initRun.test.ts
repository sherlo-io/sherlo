import fs from 'fs';
import path from 'path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import type { CommandPose } from '../../../seams/commandPose';
import { POSES_ROOT } from '../../pose/catalogue';
import { runPose } from '../../pose/pose';
import { readPoseDocument } from '../../pose/readPose';

/**
 * HOW A WHOLE SETUP RUN BEHAVES: no question, one line per step, the feedback line at the end, and
 * our own message for every error. Each case runs the committed init poses through the shipped
 * command, the way the catalogue does, and reads what the run did and printed.
 */

/** Whether the run put a real terminal into raw mode - what reading a real keyboard begins with. */
let rawModeSet = false;
const stdinDescriptor = Object.getOwnPropertyDescriptor(process.stdin, 'setRawMode');

Object.defineProperty(process.stdin, 'setRawMode', {
  value: () => {
    rawModeSet = true;
    return process.stdin;
  },
  configurable: true,
  writable: true,
});

afterEach(() => {
  rawModeSet = false;
});

afterAll(() => {
  if (stdinDescriptor) Object.defineProperty(process.stdin, 'setRawMode', stdinDescriptor);
  else delete (process.stdin as unknown as Record<string, unknown>).setRawMode;
});

describe('sherlo init, end to end', () => {
  it('init asks no question, even at a terminal', async () => {
    // A run at a terminal, as a person's is: setup still reads nothing from the keyboard.
    for (const name of ['first-setup', 'second-setup']) {
      const { screen, exitCode, refusals } = await runPose(poseNamed(name), { terminal: true });

      // A question the pose could not answer would be a refusal of the pose.
      expect(refusals, `${name}: setup asked something`).toEqual([]);
      expect(rawModeSet, `${name}: setup read a keyboard`).toBe(false);
      expect(plain(screen)).not.toMatch(/Press Enter|\? .*›|\(y\/n\)/i);
      expect(exitCode).toBe(0);
    }
  });

  it('prints one line per step, and marks a finished step (already done) on a rerun', async () => {
    const first = plain((await runPose(poseNamed('first-setup'))).screen);
    const second = plain((await runPose(poseNamed('second-setup'))).screen);

    // Each finished step is one line of its own, a tick and its name, and the first run says none of
    // them was already done.
    const stepsOf = (screen: string) =>
      screen
        .split('\n')
        .filter((line) => line.startsWith('✔ '))
        .map((line) => line.slice(2).replace(/\s{2,}.*$/, ''));
    const firstSteps = stepsOf(first);

    expect(firstSteps).toEqual([
      'Checked the app',
      'Logged in',
      'Created team',
      'Created project',
      'Created config',
      'Installed Storybook',
      'Installed Sherlo',
      'Updated Metro config',
      'Added GitHub workflow',
    ]);
    expect(new Set(firstSteps).size).toBe(firstSteps.length);
    // The versions are the app's own, each cut to the numbers a person reads.
    expect(first).toContain('Checked the app        Expo 58, React Native 0.88\n');
    expect(second).toContain('Checked the app        Expo 58, React Native 0.88, Storybook 11.0\n');
    expect(first).not.toContain('(already done)');

    // A rerun finds the config, the SDK, the Metro config and the workflow in place: its line for
    // each says so, and is still one line.
    const done = second.split('\n').filter((line) => line.includes('(already done)'));

    expect(done.map((line) => line.slice(2).replace(/\s{2,}.*$/, ''))).toEqual([
      'Created config',
      'Installed Sherlo',
      'Updated Metro config',
      'Added GitHub workflow',
    ]);
  });

  it('shows a spinner only in a real terminal, and a plain line otherwise', async () => {
    const atTerminal = plain((await runPose(poseNamed('first-setup'), { terminal: true })).screen);
    const onPipe = plain((await runPose(poseNamed('first-setup'), { terminal: false })).screen);

    // At a terminal the two installs show a spinner, which is erased once the step's line is
    // printed; with no terminal the same wait is one plain line, which stays on the screen.
    expect(atTerminal).not.toContain('Installing');
    expect(onPipe).toContain('- Installing Storybook...');
    expect(onPipe).toContain('- Installing Sherlo...');
    expect(onPipe).toContain('Waiting for you to click Authorize...');
    expect(atTerminal).not.toContain('Waiting for you to click Authorize...');
  });

  it("an agent's run ends with the feedback line, and a person's finished run does not", async () => {
    const person = poseNamed('first-setup');
    const agent = { ...person, env: { ...person.env, CLAUDECODE: '1' } };

    const agentScreen = plain((await runPose(agent, { terminal: false })).screen);
    const personScreen = plain((await runPose(person, { terminal: false })).screen);

    expect(agentScreen.trimEnd().split('\n').pop()).toContain('AI agents: if anything was unclear');
    expect(personScreen).not.toContain('AI agents:');
  });

  it('every error init can meet is caught and given our own message', () => {
    const failed = fs
      .readdirSync(path.join(POSES_ROOT, 'init'))
      .filter((file) => file.endsWith('.txt') && !file.endsWith('.log.txt'))
      .map((file) => ({ file, screen: plain(committedScreen(file)) }))
      .filter(({ screen }) => screen.trimEnd().endsWith('[exit 1]'));

    expect(failed.length).toBeGreaterThan(10);
    for (const { file, screen } of failed) {
      // Our message names what stopped: the red cross of its step, then our ERROR line - never the
      // unexpected-error block with a stack.
      expect(screen, file).not.toContain('UNEXPECTED ERROR');
      expect(screen, file).toContain('✖ ');
      expect(screen, file).toMatch(/^ERROR: /m);
    }
  });

  it('a team the service refuses to create for lack of access, while it lists the teams, gets our own message', async () => {
    const pose = poseNamed('creating-team-failed');
    // The pose's own calls up to the team, then the team refused (401) and the teams listed once
    // more: the answer that tells a login the service no longer takes from a person who may not
    // make a team.
    const { screen, exitCode, refusals } = await runPose({
      ...pose,
      api: [
        ...pose.api!.slice(0, -1),
        {
          call: 'createTeam',
          with: { name: "Anna's team" },
          answer: { error: 'HTTP 401: Unauthorized', errorName: 'CreateTeamAuthError' },
        },
        { call: 'listTeams', with: {}, answer: { teams: [] } },
      ],
    });

    expect(refusals).toEqual([]);
    // The screen folds the account's email to its placeholder (maskScreen.ts).
    expect(plain(screen)).toContain(
      [
        "ERROR: <USER_EMAIL> can't create a team",
        '',
        'a) Ask a team for an invitation',
        '   They copy an invitation link in the web app (Users, "Copy invitation link").',
        '   Open it signed in as <USER_EMAIL>, then run setup again:',
        '     npx sherlo init',
        '',
        'b) Use another account',
        '   Log out, then run setup again and log in with it when setup asks:',
        '     npx sherlo logout',
        '     npx sherlo init',
      ].join('\n')
    );
    expect(plain(screen)).not.toContain('Unauthorized');
    expect(plain(screen)).not.toContain('UNEXPECTED ERROR');
    expect(exitCode).toBe(1);
  });
});

/* ========================================================================== */

function poseNamed(name: string): CommandPose {
  return readPoseDocument(
    fs.readFileSync(path.join(POSES_ROOT, 'init', `${name}.pose.json`), 'utf8')
  );
}

function committedScreen(file: string): string {
  return fs.readFileSync(path.join(POSES_ROOT, 'init', file), 'utf8');
}

/** A screen with its colour and cursor moves taken off, for a case that is about words. */
function plain(screen: string): string {
  // eslint-disable-next-line no-control-regex
  return screen.replace(/\x1b\[[0-9;]*[A-Za-z]/g, '');
}
