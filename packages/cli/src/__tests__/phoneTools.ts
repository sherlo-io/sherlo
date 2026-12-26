/**
 * The phone tools answered inside the test's own process, for a test whose subject is what the tool
 * does with a phone: a clean device takes a few dozen calls, and a program started for each one is
 * most of such a test's time. It stands in for `liveDeviceState.run` and keeps what that does with
 * the output, the files and a failure. `vi.restoreAllMocks` (`world.close`) undoes it.
 */
import fs from 'fs';
import { vi } from 'vitest';
import { liveDeviceState } from '../seams';

/** What one call prints, or with a code how it fails. */
export type ToolSays = string | { stdout?: string; stderr?: string; code: number };

/** One call: `line` is the tool and its arguments, `stdinFrom` the file fed to it. */
export type ToolCall = { line: string; args: string[]; stdinFrom?: string };

/** From now on every phone tool call is noted in `told` and answered by `answer`. */
export function fakePhoneTools(told: string[], answer: (call: ToolCall) => ToolSays): void {
  vi.spyOn(liveDeviceState, 'run').mockImplementation(async (tool, args, options = {}) => {
    const line = [tool, ...args].join(' ');
    told.push(line);
    const said = answer({ line, args, stdinFrom: options.stdinFrom });
    const {
      stdout = '',
      stderr = '',
      code,
    } = typeof said === 'string' ? { stdout: said, code: 0 } : said;
    if (options.stdoutTo) fs.writeFileSync(options.stdoutTo, stdout);
    if (code !== 0) throw new Error(`${line} failed: ${stderr || `exit ${code}`}`);
    return options.stdoutTo ? '' : stdout;
  });
}
