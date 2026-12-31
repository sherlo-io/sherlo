/**
 * THE RECORD EVERY COMMAND KEEPS OF HOW IT ENDED, WHICH `sherlo feedback` ATTACHES.
 *
 * `<project>/.sherlo/last-command.json` holds the last command's name, its flags with tokens
 * and the person's words hidden, its exit code and, when it failed, the last lines it printed with
 * tokens blanked. Each command overwrites the last. A record that cannot be written or read is left
 * out, and never changes how a command ends.
 */
import fs from 'fs';
import path from 'path';
import { COMMENT_OPTION, MESSAGE_OPTION, SHERLO_TEMP_DIRECTORY } from '../../constants';
import { INTRO_HEADER, INTRO_TAGLINE, WEB_INTRO_TAGLINE } from '../../render';
import { HIDDEN_FOLDER_GITIGNORE, makeProjectSherloFolder, projectFiles } from '../../seams';
import type { FeedbackContext } from '../../types';
import { blankSecrets, stripAnsi } from '../../helpers';

const RECORD_FILENAME = 'last-command.json';
const HIDDEN = '[hidden]';
const MAX_ERROR_LINES = 20;

type CommandRecord = {
  command: string;
  flags: { [name: string]: unknown };
  exitCode: number;
  errorLines: string[];
};

/** The options that take a person's own words, on any command. */
const WORDS_OPTIONS = [MESSAGE_OPTION, COMMENT_OPTION];

/**
 * The options as they may be recorded and reported: a hidden one says only that it was given.
 * EVERY option whose name ends in `token` is hidden, not just `--token`: the next credential flag is covered on the day it is added.
 */
export function hidePrivateOptions(options: unknown): { [name: string]: unknown } {
  const isPrivate = (name: string) => /token$/i.test(name) || WORDS_OPTIONS.includes(name);

  return Object.fromEntries(
    Object.entries(options ?? {}).map(([name, value]) =>
      isPrivate(name) && value ? [name, HIDDEN] : [name, value]
    )
  );
}

let lastPrintedLines: string[] = [];
let isInFooter = false;

const BANNER_LINES = new Set(
  [...INTRO_HEADER.split('\n'), INTRO_TAGLINE, WEB_INTRO_TAGLINE]
    .map((line) => line.trim())
    .filter(Boolean)
);
const FOOTER_START = /^(─{10}|AI agents:)/;

/** The banner, the tagline and the footer are the screen's frame; what is left says what failed. */
function keepsErrorLine(line: string): boolean {
  if (FOOTER_START.test(line.trim())) isInFooter = true;

  return !isInFooter && !BANNER_LINES.has(line.trim());
}

/** Keeps the last lines a command prints, on either stream, without changing what it prints. */
function keepLastPrintedLines() {
  for (const stream of [process.stdout, process.stderr]) {
    const write = stream.write.bind(stream) as (...args: unknown[]) => boolean;

    stream.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
      const lines = stripAnsi(String(chunk))
        .split('\n')
        .filter((line) => line.trim() && keepsErrorLine(line));
      lastPrintedLines = [...lastPrintedLines, ...lines].slice(-MAX_ERROR_LINES);

      return write(chunk, ...rest);
    }) as typeof stream.write;
  }
}

/** Starts the record, written when this process ends - by a return, by an error or by any `process.exit` in the command. */
export function recordLastCommand(command: string, options: unknown) {
  const flags = hidePrivateOptions(options);
  // Fixed now, while this command's project is the one in force: the process ends later.
  const file = recordPath();
  lastPrintedLines = [];
  isInFooter = false;
  keepLastPrintedLines();

  process.once('exit', (exitCode) => {
    // A command that ended well has no error to hand over.
    const errorLines = exitCode === 0 ? [] : lastPrintedLines.map(blankSecrets);
    writeRecord(file, { command, flags, exitCode, errorLines });
  });
}

/** The last command this project ran, as `sherlo feedback` sends it; absent when none is recorded. */
export function readLastCommand(): FeedbackContext['lastCommand'] {
  try {
    const record: CommandRecord = JSON.parse(fs.readFileSync(recordPath(), 'utf8'));

    if (typeof record.command !== 'string' || typeof record.exitCode !== 'number') return undefined;

    return {
      command: record.command,
      exitCode: record.exitCode,
      errorLines: Array.isArray(record.errorLines) ? record.errorLines.map(String) : [],
    };
  } catch {
    return undefined; // No record yet, or one that is not readable: nothing to attach.
  }
}

function recordPath(): string {
  return path.join(projectFiles().root(), SHERLO_TEMP_DIRECTORY, RECORD_FILENAME);
}

function writeRecord(file: string, record: CommandRecord) {
  try {
    const projectRoot = path.dirname(path.dirname(file));
    // A project folder gone by the time the process ends (a posed run's, removed after it) gets no record.
    if (!fs.existsSync(projectRoot)) return;
    // So the record never marks the next run's `git status` dirty.
    makeProjectSherloFolder(projectRoot, HIDDEN_FOLDER_GITIGNORE);

    fs.writeFileSync(file, JSON.stringify(record, null, 2));
  } catch {
    // A folder that cannot be written (read-only, no project) must not change how a command ends.
  }
}
