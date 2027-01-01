/** One thing in `.sherlo/scenes` that does not follow the structure. */
export type StructureProblem = {
  /** From the project folder, as `.sherlo/scenes/Inbox/Inbox.scenes.ts`. */
  file: string;
  line: number;
  what: string;
  fix: string;
};

export type StructureFindings = {
  problems: StructureProblem[];
  /** Printed only: the command goes on. */
  notes: string[];
};

/** Adds one problem of the file being checked. */
export type Report = (line: number, what: string, fix: string) => void;
