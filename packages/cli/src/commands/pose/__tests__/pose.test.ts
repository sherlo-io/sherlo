/**
 * THE SCREEN A POSE PRINTS IS THE SCREEN A TERMINAL SHOWS. `sherlo pose` runs the routing in this
 * process, with the seams replaced; this runs the SAME scenario in a real process attached to a
 * real pty, against a scratch project laid out from the same pose, and compares the bytes. A
 * comparison of a renderer against its own output could not tell the two apart.
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { buildSync } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { applyMasks, resolvedConfigPath } from '../pose';
import type { CommandPose } from '../../../seams/commandPose';
import { readPoseDocument } from '../readPose';
import { installProjectFiles, posedProjectFiles } from '../../../seams/projectFiles';
import { POSES_ROOT } from '../catalogue';

/** The one scenario the pty ratchet drives - a refusal that reaches no seam but the project folder. */
const PTY_SCENARIO = path.join(POSES_ROOT, 'test', 'refusal-token-malformed.pose.json');

function poseFrom(posePath: string): CommandPose {
  return readPoseDocument(fs.readFileSync(posePath, 'utf8'));
}

describe('sherlo pose against a real terminal', () => {
  it('the bytes sherlo pose prints for a scenario equal the bytes a real terminal records for the same scenario', () => {
    const pose = poseFrom(PTY_SCENARIO);

    // The SAME pose, laid out as a real project on disk, with a real process run inside it.
    const scratch = posedProjectFiles(pose.files);
    const restoreFiles = installProjectFiles(scratch);
    const configPath = resolvedConfigPath(pose.argv);
    restoreFiles();

    try {
      const recorded = recordThroughAPty(pose.argv, scratch.root(), pose.env);

      const fromTheTerminal = applyMasks(recorded, pose, { root: scratch.root(), configPath });
      const fromThePose = fs.readFileSync(PTY_SCENARIO.replace(/\.pose\.json$/, '.txt'), 'utf8');

      // The committed screen carries the exit code on a line of its own; a terminal recording
      // carries only the bytes, so it is compared against the bytes.
      expect(fromTheTerminal).toBe(fromThePose.replace(/\n\[exit \d+\]\n$/, ''));
    } finally {
      scratch.remove();
    }
  });
});

/* ========================================================================== */

/**
 * Run the CLI in a real process attached to a real pty, in `projectRoot`, and return every byte it
 * wrote to that terminal.
 *
 * `script` is the pty: it is on macOS and on the ubuntu runner, it needs nothing installed, and it
 * gives the child a terminal rather than a pipe - which is the whole point, since the tool asks
 * whether it is talking to one. The two platforms spell the command differently and that is the
 * only thing this function branches on.
 *
 * THE TYPESCRIPT FILE IS `/dev/null` AND THE BYTES ARE TAKEN OFF `script`'s OWN STDOUT, and that
 * is load-bearing rather than a style choice. util-linux's `script` writes framing of its own into
 * the file it is given - `Script started on <date>` as the first line and `Script done on <date>`
 * as the last - and `-q` silences the TERMINAL, not the FILE. Stripping those back out means
 * pattern-matching the recorder's prose, and the header's trailing blank line is indistinguishable
 * from the blank line the sherlo intro itself opens with: a strip that guessed wrong would eat a
 * line of the product's screen and the ratchet would go green having compared the wrong thing.
 * Sending the framing to `/dev/null` and reading the terminal copy leaves nothing to guess.
 *
 * If `script` is not there, this FAILS - loudly, saying so. A ratchet that skipped itself on a
 * machine without a pty would be green on exactly the machine that could not prove anything.
 */
function recordThroughAPty(
  argv: string[],
  projectRoot: string,
  scenarioEnv: Record<string, string>
): string {
  const bundleFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-cli-bundle-'));
  const command = [process.execPath, bundleCliEntry(bundleFolder), ...argv];

  const [scriptCommand, scriptArgs] =
    process.platform === 'darwin'
      ? ['script', ['-q', '/dev/null', ...command]]
      : ['script', ['-q', '-c', command.map(shellQuote).join(' '), '/dev/null']];

  let recorded: string;
  try {
    recorded = execFileSync(scriptCommand, scriptArgs, {
      cwd: projectRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
      env: {
        // The settings the scenario states, such as its SHERLO_TOKEN - the same ones the pose run reads.
        ...scenarioEnv,
        PATH: process.env.PATH,
        // `script -c` runs the command through `/bin/sh` on Linux, and node resolves a few
        // defaults against a home. Neither reaches the screen.
        HOME: process.env.HOME,
        // A terminal of the width the posed screen is drawn at, and colour at the one level the
        // posed screen forces. Everything else this run reads, it reads from the project folder.
        TERM: 'xterm',
        COLUMNS: '80',
        LINES: '24',
        FORCE_COLOR: '1',
        // The packages the bundle leaves out (see bundleCliEntry) are found here.
        NODE_PATH: CLI_NODE_MODULES,
      },
    });
  } catch (error) {
    // The scenario is a REFUSAL, so the child exits non-zero and `execFileSync` throws - that is
    // the expected ending, and the output it captured before throwing is the recording.
    //
    // Anything that stopped `script` ITSELF - not installed, or it does not take these options -
    // carries no exit status, and is re-thrown saying so: a ratchet that quietly recorded nothing
    // would compare two empty strings and look exactly as green as a real proof.
    const failure = error as { status?: number; stdout?: string; message: string };

    if (failure.status === undefined) {
      throw new Error(
        `\`${scriptCommand} ${scriptArgs.join(' ')}\` could not be run, so no terminal ` +
          `recording was made: ${failure.message}`
      );
    }

    recorded = failure.stdout ?? '';
  } finally {
    fs.rmSync(bundleFolder, { recursive: true, force: true });
  }

  if (recorded.trim() === '') {
    throw new Error(
      `the terminal recording is empty - \`${scriptCommand} ${scriptArgs.join(' ')}\` produced ` +
        'no output at all, so the CLI it was asked to start never printed. Run that command by ' +
        'hand in the scratch project to see why.'
    );
  }

  return stripRecorderKeystrokes(recorded);
}

const CLI_ROOT = path.resolve(__dirname, '..', '..', '..', '..');
const CLI_NODE_MODULES = [
  path.join(CLI_ROOT, 'node_modules'),
  path.join(CLI_ROOT, '..', '..', 'node_modules'),
].join(path.delimiter);

/**
 * The CLI's own source, bundled into `folder` with every package left out, and the path of the
 * file. Starting the child through a TypeScript loader instead compiled every file of the CLI
 * inside the child, which took seconds on an idle machine and far longer on a busy one; the bundle
 * is one file of plain JavaScript that node reads straight.
 */
function bundleCliEntry(folder: string): string {
  const outfile = path.join(folder, 'cli.js');

  buildSync({
    entryPoints: [path.join(__dirname, 'support', 'cliEntry.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node18',
    packages: 'external',
    logLevel: 'silent',
    outfile,
  });

  return outfile;
}

/**
 * Undo the two things the RECORDER put on the screen, and nothing else.
 *
 * A pty turns every newline into a carriage return and a newline; the screen a person reads is the
 * same either way, and the transcript this is compared against is written with newlines.
 *
 * And `script` gives the child a terminal with no keyboard behind it, so the terminal ECHOES the
 * end-of-input it is handed - the two characters `^D`, then two backspaces to rub them out again -
 * before the child has printed anything at all. That is the recorder typing, not the tool
 * printing.
 */
function stripRecorderKeystrokes(recorded: string): string {
  // eslint-disable-next-line no-control-regex
  const endOfInputEcho = /^\^D\x08\x08/;

  return recorded.replace(endOfInputEcho, '').replace(/\r\n/g, '\n');
}

/** One word of a shell command line, quoted so a path with a space in it survives. */
function shellQuote(word: string): string {
  return `'${word.replace(/'/g, `'\\''`)}'`;
}
