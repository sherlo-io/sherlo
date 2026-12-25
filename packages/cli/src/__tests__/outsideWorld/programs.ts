/**
 * The programs the tool starts, each replaced by a small script placed first on `PATH`. A test says
 * what one answers with `on`, and reads what was asked of it with `calls`. The script reads the
 * rules from a file and never talks to the test's process, so a blocking start works too.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterAll } from 'vitest';

const RULES_FILE = 'program-rules.json';
const CALLS_FILE = 'program-calls.jsonl';

const ON_PATH = [
  'adb',
  'xcrun',
  'plutil',
  'sqlite3',
  'xcodebuild',
  'pod',
  'bundle',
  'eas',
  'npx',
  'npm',
  'yarn',
  'pnpm',
  // The program `BROWSER` names.
  'browser',
];

export type ProgramAnswer = {
  /** The rule answers only a call whose arguments, joined by spaces, hold each of these. */
  argsInclude?: string | string[];
  stdout?: string;
  stderr?: string;
  /** The exit code; 0 when left out. */
  code?: number;
  /** The files the program leaves behind. */
  writes?: WrittenFile[];
};

type WrittenFile = {
  content: string;
  /** Set when `content` is base64 of the bytes to write. */
  base64?: boolean;
} & (
  | {
      /** Where to write, from the folder the program runs in. */
      path: string;
    }
  | {
      /** Writes to the path that follows this argument: `--flag <path>` or `--flag=<path>`. */
      afterFlag: string;
      /** The file to write inside that path, when it is a folder. */
      path?: string;
    }
);

export type ProgramCall = {
  program: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
};

export function fakePrograms(root: string) {
  const folder = path.join(root, 'programs');
  const androidHome = path.join(root, 'android-sdk');
  const rulesFile = path.join(root, RULES_FILE);
  const callsFile = path.join(root, CALLS_FILE);
  const rules: ({ program: string } & ProgramAnswer)[] = [];

  /** Puts the fake of a program in a folder, for one the tool starts by its path. */
  const placeIn = (programFolder: string, program: string) => {
    fs.mkdirSync(programFolder, { recursive: true });
    fs.symlinkSync(scriptFile, path.join(programFolder, program));
  };

  fs.writeFileSync(rulesFile, '[]');
  fs.writeFileSync(callsFile, '');
  for (const program of ON_PATH) placeIn(folder, program);
  placeIn(path.join(androidHome, 'platform-tools'), 'adb');

  return {
    folder,
    androidHome,
    placeIn,

    /** From now on the program answers this way; of the rules that match a call, the last wins. */
    on(program: string, answer: ProgramAnswer = {}) {
      rules.push({ program, ...answer });
      fs.writeFileSync(rulesFile, JSON.stringify(rules));
    },

    /** Every start so far, in order: of one program, or of all of them. */
    calls(program?: string): ProgramCall[] {
      return fs
        .readFileSync(callsFile, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line) as ProgramCall)
        .filter((call) => !program || call.program === program);
    },
  };
}

/**
 * Every fake program is a link to this one script, which takes its name from the link. macOS checks
 * each new program file the first time it starts, which takes longer than the start itself, so a
 * test file writes one file and not one for each program.
 */
const scriptFolder = fs.mkdtempSync(path.join(os.tmpdir(), 'outside-world-program-'));
const scriptFile = path.join(scriptFolder, 'program.js');
fs.writeFileSync(scriptFile, programSource(), { mode: 0o755 });
afterAll(() => fs.rmSync(scriptFolder, { recursive: true, force: true }));

function programSource() {
  return `#!${process.execPath}
const fs = require('fs');
const path = require('path');

const program = path.basename(process.argv[1]);
let root = path.dirname(process.argv[1]);
while (!fs.existsSync(path.join(root, '${RULES_FILE}'))) {
  if (root === path.dirname(root)) throw new Error('outside world: no rules for ' + program);
  root = path.dirname(root);
}

const args = process.argv.slice(2);
const commandLine = args.join(' ');
const call = { program, args, cwd: process.cwd(), env: process.env };
fs.appendFileSync(path.join(root, '${CALLS_FILE}'), JSON.stringify(call) + '\\n');

const rule = JSON.parse(fs.readFileSync(path.join(root, '${RULES_FILE}'), 'utf8'))
  .reverse()
  .find(
    (each) =>
      each.program === program &&
      [each.argsInclude || []].flat().every((part) => commandLine.includes(part))
  );

if (rule) {
  for (const { path: file = '', afterFlag, content, base64 } of rule.writes || []) {
    const target = path.resolve(afterFlag ? valueOf(afterFlag) : '', file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, Buffer.from(content, base64 ? 'base64' : 'utf8'));
  }
  process.stdout.write(rule.stdout || '');
  process.stderr.write(rule.stderr || '');
  process.exitCode = rule.code || 0;
} else {
  process.stderr.write(\`outside world: no answer for \${program} \${commandLine}\\n\`);
  process.exitCode = 127;
}

function valueOf(flag) {
  const joined = args.find((arg) => arg.startsWith(flag + '='));
  return joined ? joined.slice(flag.length + 1) : args[args.indexOf(flag) + 1];
}
`;
}
