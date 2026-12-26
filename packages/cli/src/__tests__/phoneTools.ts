/**
 * The phone tools answered inside the test's own process, for a test whose subject is what the tool
 * does with a phone: a clean device takes a few dozen calls, and a program started for each one is
 * most of such a test's time. It stands in for the start of the program, so what the tool does with
 * the output, the files and a failure stays the tool's own. A test file that uses it says
 *
 *     vi.mock('child_process', async (load) =>
 *       (await import('<path>/__tests__/phoneTools')).withPhoneTools(load)
 *     );
 */
import type * as ChildProcess from 'child_process';
import { EventEmitter, once } from 'events';
import type fs from 'fs';
import { PassThrough, Writable } from 'stream';
import { onTestFinished } from 'vitest';
import type { DeviceTool } from '../seams';

/** What one call prints, or with a code how it fails. */
export type ToolSays = string | { stdout?: string; stderr?: string; code: number };

/** One call: `line` is the tool and its arguments, `stdinFrom` the file fed to it. */
export type ToolCall = { line: string; args: string[]; stdinFrom?: string };

type Phone = { told: string[]; answer: (call: ToolCall) => ToolSays };

const PHONE_TOOLS: string[] = [
  'xcrun',
  'adb',
  'applesimutils',
  'plutil',
  'sqlite3',
] satisfies DeviceTool[];

let phone: Phone | undefined;

/** From now to the end of the test every phone tool call is noted in `told` and answered. */
export function fakePhoneTools(told: string[], answer: Phone['answer']): void {
  phone = { told, answer };
  onTestFinished(() => {
    phone = undefined;
  });
}

/** `child_process` whose `spawn` answers the phone tools itself while a test fakes them. */
export async function withPhoneTools(load: <Module>() => Promise<Module>) {
  const childProcess = await load<typeof ChildProcess>();
  const real = childProcess.spawn as (...args: unknown[]) => unknown;

  const spawn = (program: string, args: string[], ...rest: unknown[]) =>
    phone && PHONE_TOOLS.includes(program)
      ? answered(phone, program, args)
      : real(program, args, ...rest);

  return { ...childProcess, spawn };
}

/** A program that never starts: once its input is read it says what the phone answers, and exits. */
function answered({ told, answer }: Phone, program: string, args: string[]) {
  const call: ToolCall = { line: [program, ...args].join(' '), args };
  told.push(call.line);

  const stdin = new Writable({ write: (_chunk, _encoding, done) => done() });
  const stdout = new PassThrough();
  const stderr = new PassThrough();
  const child = Object.assign(new EventEmitter(), { stdin, stdout, stderr, kill: () => true });

  stdin.on('pipe', (source: fs.ReadStream) => {
    call.stdinFrom = String(source.path);
  });
  // The file the output is saved to, when the caller saves it.
  let saved: fs.WriteStream | undefined;
  const pipe = stdout.pipe.bind(stdout);
  stdout.pipe = ((to: fs.WriteStream) => pipe((saved = to))) as typeof stdout.pipe;

  stdin.on('finish', async () => {
    try {
      const said = answer(call);
      const reply = typeof said === 'string' ? { stdout: said, code: 0 } : said;
      const read = Promise.all([once(stdout, 'end'), once(stderr, 'end')]);
      stdout.end(reply.stdout ?? '');
      stderr.end(reply.stderr ?? '');
      // A program outlasts the opening of its file; a file that cannot open fails the call.
      if (saved?.pending) await once(saved, 'ready');
      await read;
      child.emit('close', reply.code);
    } catch (error) {
      child.emit('error', error);
    }
  });

  return child;
}
