import { INIT_COMMAND } from '../../constants';

export const THIS_COMMAND = INIT_COMMAND;
export type THIS_COMMAND = typeof THIS_COMMAND;

/** The extensions of a source file (`ts`, `tsx`, `js`, `jsx`, `mjs`, `cts` ...), as a pattern. */
export const CODE_FILE_EXTENSION = '[cm]?[jt]sx?';
