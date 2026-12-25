/** The terminal the tool runs in: what it prints, how it ends, and what a person types. */
import { PassThrough } from 'stream';
import { format, stripVTControlCharacters } from 'util';
import { vi } from 'vitest';

export type Run<Value> = {
  /** The code the program ends with. */
  exitCode: number;
  /** Everything it printed, in order, without colours. */
  output: string;
  /** What the function gave back, when it ended by itself. */
  value?: Value;
  /** What it threw, when it failed. */
  error?: Error;
};

class ProgramExit extends Error {
  constructor(readonly exitCode: number) {
    super(`the program ended with code ${exitCode}`);
  }
}

export function fakeTerminal() {
  const undo: (() => void)[] = [];
  const setProperty = (target: object, name: string, value: unknown) => {
    const before = Object.getOwnPropertyDescriptor(target, name);
    Object.defineProperty(target, name, { value, configurable: true, writable: true });
    undo.push(() => {
      if (before) Object.defineProperty(target, name, before);
      else delete (target as Record<string, unknown>)[name];
    });
  };

  // A keyboard of the test's own: the test process's input belongs to whoever started it.
  const keyboard = Object.assign(new PassThrough(), {
    isTTY: false,
    setRawMode: () => keyboard,
    ref: () => keyboard,
    unref: () => keyboard,
  });
  setProperty(process, 'stdin', keyboard);

  const set = ({ isTTY, columns }: { isTTY: boolean; columns?: number }) => {
    keyboard.isTTY = isTTY;
    for (const stream of [process.stdout, process.stderr]) {
      setProperty(stream, 'isTTY', isTTY);
      if (columns !== undefined) setProperty(stream, 'columns', columns);
      // Only a real terminal's stream has these; a drawn screen is read off what is written.
      for (const move of ['cursorTo', 'moveCursor', 'clearLine', 'clearScreenDown']) {
        setProperty(stream, move, () => true);
      }
    }
  };
  set({ isTTY: false });

  return {
    /** Whether a person sits at the terminal, and how wide it is. */
    set,

    /** Types into the terminal; end a line with `\n`. */
    type(text: string) {
      keyboard.write(text);
    },

    /** Runs a piece of the tool as a program: gathers what it prints and how it ends. */
    async run<Value>(program: () => Value | Promise<Value>): Promise<Run<Value>> {
      let printed = '';
      let exitCode: number | undefined;
      const exitCodeBefore = process.exitCode;
      const spies = [
        ...(['log', 'info', 'warn', 'error'] as const).map((method) =>
          vi.spyOn(console, method).mockImplementation((...args) => {
            printed += `${format(...args)}\n`;
          })
        ),
        ...[process.stdout, process.stderr].map((stream) =>
          vi.spyOn(stream, 'write').mockImplementation((chunk: any, ...rest: any[]) => {
            printed += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
            rest.find((argument) => typeof argument === 'function')?.();
            return true;
          })
        ),
        vi.spyOn(process, 'exit').mockImplementation((code) => {
          // The first exit is the one that counts: a real one never comes back to the caller.
          exitCode ??= Number(code ?? process.exitCode ?? 0);
          throw new ProgramExit(exitCode);
        }),
      ];

      const ended: Pick<Run<Value>, 'value' | 'error'> = {};
      try {
        process.exitCode = undefined;
        ended.value = await program();
      } catch (error) {
        if (!(error instanceof ProgramExit)) ended.error = error as Error;
      } finally {
        exitCode ??= ended.error ? 1 : Number(process.exitCode ?? 0);
        process.exitCode = exitCodeBefore;
        for (const spy of spies) spy.mockRestore();
      }
      return { exitCode, output: stripVTControlCharacters(printed), ...ended };
    },

    restore() {
      for (const undoOne of undo.splice(0).reverse()) undoOne();
    },
  };
}
