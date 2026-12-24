/**
 * EVERY PIECE OF SETUP'S MESSAGE CODE IS DRAWN BY SOME POSE, CUT INTO SHARDS.
 *
 * The catalogue law (../catalogue.test.ts) proves each committed init pose prints what it committed.
 * What it cannot see is a message no pose reaches: a refusal, a next step, or one branch of one that
 * a real user can meet and nobody has ever looked at. Each reach shard runs its share of the init
 * poses, for a person and for an agent, with V8's own block coverage on, and fails naming each
 * render function of the init render files (INIT_RENDER_FILES) - or each branch inside one that holds its own
 * words - that no pose reached. V8 counts what really ran, so the answer is measured, not inferred
 * from a list of names.
 *
 * A branch holds its own words when a string or template literal in it has a word of two letters or
 * more: an empty line, a separator or a plural `s` is no screen of its own.
 *
 * WHERE THE SHARDS RUN. Reach shard n is a case of catalogue shard n (./catalogueShards.ts), so the
 * work every shard needs is paid once in that file: importing the CLI, and loading Storybook's
 * config reader on the first pose that reads a Storybook config. A reach shard adds only its own
 * poses, run again with no run kept. MEASURED on GitHub (run 49044403752, 4 cores, 3 test
 * workers): sixteen reach files of their own took 2.8 to 3.7 s each and one took 5.0 s, past the
 * limit. About 70% of a file was that shared work (on this Mac 0.8 to 1.0 s importing the CLI, much
 * of it idle while the runner hands each module over, and 0.4 s loading Storybook), so more files
 * only repeated it and the idle part grew with the runner's load.
 *
 * WHY A WITNESS FILE. "Some pose reaches it" is a fact about every pose at once, while the shards
 * run in parallel workers and never see each other. A message one shard leaves unreached is then
 * drawn only if another shard reaches it, and that is what ../initRenderReach.witnesses.json
 * records: for each such message, one pose that reaches it. Each shard proves the records of its own
 * poses (a witness that no longer reaches its message fails its shard), so the records together are
 * true, and each shard accepts an unreached message only when it is recorded or listed below.
 * ../catalogue.test.ts re-mints the file with the screens, under `MINT_POSES=1`.
 *
 * NOT YET DRAWN lists each unreached message a real user can meet that no pose draws yet, with why.
 * It only shrinks: a listed message a pose now reaches fails until it is taken off.
 *
 * COVERAGE STARTS WHEN THIS FILE IS IMPORTED, AND IT IMPORTS NOTHING FROM THE CLI BUT ITS TYPES: a
 * render file compiled before has no block counters, so a test file that measures reach imports
 * this file before anything of the CLI, and a measurement fails naming a render file compiled first.
 */
import { parse } from "@babel/parser";
import fs from "fs";
import { Session } from "inspector";
import path from "path";
import type { CataloguedPose } from "../../catalogue";

/**
 * The most init poses one reach shard may hold. MEASURED on this Mac, the whole cli suite at once
 * with 4 workers: a reach case of four or five poses took 0.5 to 1.05 s (most of it the file's first
 * Storybook load and coverage read), its catalogue shard file 1.6 to 1.9 s of tests. The GitHub
 * run above was 1.7 times this Mac (the same sixteen files took 1.65 to 2.07 s alone here), so a
 * file is about 3.2 s at most there, and a pose, 45 ms here, about 80 ms. Eight poses add 0.25 s to
 * that. A render layer that outgrows it raises the catalogue's SHARD_COUNT and adds the shard files.
 */
export const MOST_POSES_A_REACH_SHARD = 8;

/** For each message some shard leaves unreached, one pose that reaches it. */
export const WITNESSES_PATH = path.join(__dirname, "..", "initRenderReach.witnesses.json");

/**
 * The files `sherlo init` prints its steps, its refusals and its errors through: every render file
 * of setup's own, the login it shares with `sherlo login`, the install output it shows, and the
 * error screen every refusal ends on.
 */
export const INIT_RENDER_FILES = [
  "initAccountRefusals.ts",
  "initAppRefusals.ts",
  "initFeedback.ts",
  "initInstallRefusals.ts",
  "initLines.ts",
  "initNextSteps.ts",
  "initOpenStorybookSteps.ts",
  "initRefusal.ts",
  "initSteps.ts",
  "initStorybookRefusals.ts",
  "initWorkflow.ts",
  "installOutput.ts",
  "login.ts",
  "throwError.ts",
];
const isInitRenderFile = (url: string) =>
  /[/\\]src[/\\](render|helpers)[/\\][A-Za-z]+\.ts$/.test(url) &&
  INIT_RENDER_FILES.includes(path.basename(url));

/**
 * Folder-less words. Setup installs Storybook with its folder now, but an app whose package.json
 * names Storybook and has no `.rnstorybook` or `.storybook` folder still reaches them, and no pose
 * draws such an app.
 */
const NO_STORYBOOK_FOLDER =
  "an app that names Storybook in package.json but has no Storybook folder: no pose draws one";

/** The config write's failure, which needs a config setup can read but not write. */
const CONFIG_WRITE_FAILED =
  "a pose sets no file modes, and any other config setup cannot write fails the app check first, " +
  "which reads sherlo.config.json before anything is written (config-unreadable draws that)";

/** The Metro config's and the workflow's write failing at their own step. */
const LATER_WRITE_FAILED =
  "a pose sets no file modes, and a folder or file standing where metro.config.js or the workflow " +
  "goes is refused by the app check before the login (metro-config-write-failed and " +
  "workflow-write-failed draw that)";

const NOT_YET_DRAWN: Record<string, string> = {
  "initSteps.ts initStepActivity: creating-metro-config": LATER_WRITE_FAILED,
  "initSteps.ts initStepActivity: Creating Metro config": LATER_WRITE_FAILED,
  "initSteps.ts initStepActivity: adding-github-workflow": LATER_WRITE_FAILED,
  "initSteps.ts initStepActivity: Adding GitHub workflow": LATER_WRITE_FAILED,
  "initSteps.ts initStepActivity: creating-config": CONFIG_WRITE_FAILED,
  "initSteps.ts initStepActivity: Creating config": CONFIG_WRITE_FAILED,
  "initSteps.ts initStepActivity: updating-config": CONFIG_WRITE_FAILED,
  "initSteps.ts initStepActivity: Updating config": CONFIG_WRITE_FAILED,
  "initOpenStorybookSteps.ts renderOpenStorybookSteps: <your Storybook folder>":
    NO_STORYBOOK_FOLDER,
  'initNextSteps.ts renderNextSteps: Set "stories" in your Storybook folder\'s main file to the folders your stories a':
    NO_STORYBOOK_FOLDER,
  "initOpenStorybookSteps.ts defaultSetupChoice: your Storybook folder's index file":
    NO_STORYBOOK_FOLDER,
  "initWorkflow.ts versionInput: \\n with:\\n ${}: ${}":
    "setup now reads a pnpm app's own version when its package.json has no packageManager field " +
    "and passes it to the workflow, but no pose draws a pnpm app with that version that gets to the workflow",
  "initWorkflow.ts nodeVersionLine: node-version-file: ${}":
    "setup now passes the app's Node pin file to the workflow, but no pose has an app with a " +
    ".nvmrc or .node-version that gets to the workflow",
};

/**
 * Words of a file setup shares with other commands that only those commands print. Like NOT YET
 * DRAWN, a listed message a setup pose now reaches fails until it is taken off.
 */
const OTHER_COMMANDS_ONLY: Record<string, string> = {
  "login.ts renderLoggedIn is never called": "sherlo login's own line",
  "login.ts renderAlreadyLoggedIn is never called": "sherlo login's own line",
  "login.ts renderLoggedOut is never called": "sherlo logout's own line",
  "login.ts renderNotLoggedIn is never called": "sherlo logout's own line",
  "throwError.ts getErrorMessage: cause: ${}":
    "no unexpected error of setup's carries a cause; a failed request of sherlo test does",
  "throwError.ts describeCause: object":
    "no unexpected error of setup's carries a cause; a failed request of sherlo test does",
  "throwError.ts getErrorMessage: ↳ Learn more: ${}": "no refusal of setup's links to more reading",
};

/** Every message known to be unreached by every pose, with why. */
export const LISTED: Record<string, string> = { ...NOT_YET_DRAWN, ...OTHER_COMMANDS_ONLY };

/**
 * What a run of poses reached of the render files: for each message, each place in its file it is
 * written, and whether the run reached it there. A message is reached when every place is.
 */
export type Reach = Map<string, Map<string, boolean>>;

/** The init poses of a catalogue: the ones whose agent log is drawn too. */
export function initPoses(poses: CataloguedPose[]): CataloguedPose[] {
  return poses.filter(({ agentLogPath }) => agentLogPath);
}

/** The messages a reach holds, each with whether it was reached at every place it is written. */
export function messagesOf(reach: Reach): { seen: string[]; reached: Set<string> } {
  const seen = [...reach.keys()];
  return {
    seen,
    reached: new Set(seen.filter((message) => [...reach.get(message)!.values()].every(Boolean))),
  };
}

/** One reach of several runs: a place is reached when any run reached it. */
export function joinReaches(reaches: Reach[]): Reach {
  const joined: Reach = new Map();
  for (const reach of reaches) {
    for (const [message, places] of reach) {
      const into = joined.get(message) ?? new Map<string, boolean>();
      for (const [place, reached] of places) into.set(place, (into.get(place) ?? false) || reached);
      joined.set(message, into);
    }
  }
  return joined;
}

type Range = { startOffset: number; endOffset: number; count: number };
type FunctionCoverage = { functionName: string; ranges: Range[] };
type ScriptCoverage = { scriptId: string; url: string; functions: FunctionCoverage[] };
type TextLiteral = { start: number; end: number; text: string };

const session = new Session();
session.connect();

/** Asks this thread's own inspector, which answers before `post` returns. */
function post<T>(method: string, params?: object): T {
  let answer: { error: Error | null; result: unknown } | undefined;
  session.post(method, params, (error, result) => {
    answer = { error, result };
  });
  if (!answer) throw new Error(`the inspector did not answer ${method} at once`);
  if (answer.error) throw answer.error;
  return answer.result as T;
}

// Turning the debugger on names every script compiled so far: no render file may be among them.
const compiledBeforeCoverage: string[] = [];
const noteCompiled = ({ params }: { params: { url: string } }) => {
  if (isInitRenderFile(params.url)) compiledBeforeCoverage.push(path.basename(params.url));
};
session.on("Debugger.scriptParsed", noteCompiled);
post("Debugger.enable");
session.off("Debugger.scriptParsed", noteCompiled);
post("Debugger.disable");
post("Profiler.enable");
post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });

const literalsOf = new Map<string, TextLiteral[]>();

/**
 * What `run` reached of the render files, and the render files coverage saw. A take of V8's coverage
 * answers the counts since the last take, or since the import when there was none, so `run` must be
 * the first CLI work since either: a reach shard's case is the first case of its file. A take that
 * only resets the counts first is no substitute: once they are reset, a function nobody called and
 * a script nothing ran in drop out of the next take (a shard of four poses then saw 12 of the 14
 * render files, and none of the functions its poses never call).
 */
export async function reachOf(
  run: () => Promise<void>,
): Promise<{ reach: Reach; files: string[] }> {
  if (compiledBeforeCoverage.length > 0) {
    throw new Error(
      `${compiledBeforeCoverage.join(", ")} compiled before coverage started: import ` +
        "./support/initRenderReach before anything of the CLI",
    );
  }
  await run();
  const scripts = post<{ result: ScriptCoverage[] }>("Profiler.takePreciseCoverage").result.filter(
    ({ url }) => isInitRenderFile(url),
  );

  // The debugger stays on once on: turning it off drops the block counters of every compiled
  // function, and each later take then counts a called function's words as all reached.
  const unread = scripts.filter(({ scriptId }) => !literalsOf.has(scriptId));
  if (unread.length > 0) {
    post("Debugger.enable");
    for (const { scriptId } of unread) {
      const { scriptSource } = post<{ scriptSource: string }>("Debugger.getScriptSource", {
        scriptId,
      });
      literalsOf.set(scriptId, textLiterals(scriptSource));
    }
  }

  return {
    reach: joinReaches(
      scripts.map(({ url, scriptId, functions }) =>
        reachOfScript(path.basename(url), functions, literalsOf.get(scriptId)!),
      ),
    ),
    files: [...new Set(scripts.map(({ url }) => path.basename(url)))].sort(),
  };
}

/**
 * What one script's coverage reached of its words. A literal belongs to the innermost function
 * holding it: a function never called is one message (`<file> <function> is never called`), and a
 * literal of a called function is its own message (`<file> <function>: <text>`), reached when the
 * innermost range V8 counted around it ran. The module's own body runs once, on import, so its
 * words are no message.
 */
function reachOfScript(
  file: string,
  functions: FunctionCoverage[],
  literals: TextLiteral[],
): Reach {
  const reach: Reach = new Map();
  const mark = (message: string, place: number, reached: boolean) => {
    const places = reach.get(message) ?? new Map<string, boolean>();
    places.set(String(place), (places.get(String(place)) ?? false) || reached);
    reach.set(message, places);
  };
  const holds = (range: Range, literal: TextLiteral) =>
    range.startOffset <= literal.start && literal.end <= range.endOffset;
  const narrowest = <T>(items: T[], rangeOf: (item: T) => Range) =>
    items.reduce((best, item) =>
      rangeOf(item).endOffset - rangeOf(item).startOffset <
      rangeOf(best).endOffset - rangeOf(best).startOffset
        ? item
        : best,
    );

  // The module's body, and the function the test runner wraps it in, hold or are held by every
  // other function: none sits beside them.
  const within = (inner: Range, outer: Range) =>
    outer.startOffset <= inner.startOffset && inner.endOffset <= outer.endOffset;
  const isModuleBody = ({ ranges: [whole] }: FunctionCoverage) =>
    functions.every(
      ({ ranges: [other] }) => !other || within(other, whole) || within(whole, other),
    );

  // The same words written twice in one function are two messages, the second named `(#2)`: two
  // poses in different shards may each reach one, and each shard sees only its own.
  const timesWritten = new Map<string, number>();

  for (const literal of [...literals].sort((a, b) => a.start - b.start)) {
    const owners = functions.filter(({ ranges }) => ranges[0] && holds(ranges[0], literal));
    if (owners.length === 0) continue;
    const owner = narrowest(owners, ({ ranges }) => ranges[0]);
    if (isModuleBody(owner)) continue;

    const called = owner.ranges[0].count > 0;
    mark(`${file} ${owner.functionName} is never called`, owner.ranges[0].startOffset, called);
    if (!called) continue;

    const innermost = narrowest(
      owners.flatMap(({ ranges }) => ranges.filter((range) => holds(range, literal))),
      (range) => range,
    );
    const message = `${file} ${owner.functionName}: ${literal.text}`;
    const written = (timesWritten.get(`${owner.ranges[0].startOffset} ${message}`) ?? 0) + 1;
    timesWritten.set(`${owner.ranges[0].startOffset} ${message}`, written);
    mark(written === 1 ? message : `${message} (#${written})`, literal.start, innermost.count > 0);
  }
  return reach;
}

/**
 * Every string and template literal of a script that holds a word of two letters or more, with its
 * place in the script and its text as written, a template's `${...}` parts shown as `${}`.
 */
function textLiterals(source: string): TextLiteral[] {
  const found: TextLiteral[] = [];
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (!node || typeof node !== "object") return;
    const { type, start, end } = node as { type?: string; start?: number; end?: number };
    if (type === "StringLiteral" || type === "TemplateLiteral") {
      const text =
        type === "StringLiteral"
          ? (node as { value: string }).value
          : (node as { quasis: { value: { raw: string } }[] }).quasis
              .map((quasi) => quasi.value.raw)
              .join("${}");
      if (/[A-Za-z]{2}/.test(text) && start !== undefined && end !== undefined) {
        found.push({ start, end, text: text.replace(/\s+/g, " ").trim().slice(0, 80) });
      }
    }
    for (const [key, child] of Object.entries(node)) {
      if (key !== "loc" && key !== "leadingComments" && key !== "trailingComments") visit(child);
    }
  };
  visit(
    parse(source, { sourceType: "module", allowReturnOutsideFunction: true, errorRecovery: true })
      .program,
  );
  return found;
}

/**
 * What shard `shard` finds wrong with the witness file and the lists above, from its own reach:
 * a message its poses leave unreached that is neither recorded nor listed (undrawn), a listed one
 * they reach (drawnNow), and a record of one of its poses that it no longer reaches (witnessLost).
 */
export function reachFaults(
  reach: Reach,
  shardPoseNames: string[],
  witnesses: Record<string, string>,
): { undrawn: string[]; drawnNow: string[]; witnessLost: string[] } {
  const { seen, reached } = messagesOf(reach);
  const mine = new Set(shardPoseNames);
  return {
    undrawn: seen.filter(
      (message) => !reached.has(message) && !(message in witnesses) && !(message in LISTED),
    ),
    drawnNow: Object.keys(LISTED).filter((message) => reached.has(message)),
    witnessLost: Object.entries(witnesses)
      .filter(([message, pose]) => mine.has(pose) && !reached.has(message))
      .map(([message, pose]) => `${message} - ${pose}`),
  };
}

/** Runs a reach shard's `poses` with `run` and answers the render files seen and what is wrong. */
export async function reachShardFaults(
  poses: CataloguedPose[],
  run: (poses: CataloguedPose[]) => Promise<void>,
) {
  const { reach, files } = await reachOf(() => run(poses));
  return {
    files,
    ...reachFaults(
      reach,
      poses.map(({ name }) => name),
      readWitnesses(),
    ),
  };
}

/** What a failing reach shard says. */
export const REACH_MESSAGE =
  "undrawn: a message no pose of this shard reaches, that no other pose is recorded to reach " +
  "and that is not listed as NOT YET DRAWN - draw it with a pose, or list it with why. " +
  "drawnNow: a listed message a pose now reaches - take it off the list. witnessLost: a pose " +
  "recorded to reach a message no longer does. When a pose was added or a message changed on " +
  "purpose, re-mint the witness file (see support/initRenderReach.ts).";

/** The witness file as committed, or empty when there is none yet. */
export function readWitnesses(): Record<string, string> {
  return fs.existsSync(WITNESSES_PATH)
    ? (JSON.parse(fs.readFileSync(WITNESSES_PATH, "utf8")) as Record<string, string>)
    : {};
}

/**
 * The witness file for a reach of each init pose, cut into `shardCount` shards: each message some
 * shard leaves unreached and another reaches, with the first pose of a reaching shard that reaches
 * it at most places.
 */
export function witnessesFrom(
  reachOfEachPose: Array<{ name: string; reach: Reach }>,
  shardCount: number,
): Record<string, string> {
  const shards = Array.from({ length: shardCount }, (_unused, index) =>
    reachOfEachPose.filter((_, place) => place % shardCount === index),
  );
  const shardReached = shards.map(
    (poses) => messagesOf(joinReaches(poses.map(({ reach }) => reach))).reached,
  );
  const everywhereReached = (message: string) =>
    shardReached.every((reached) => reached.has(message));
  const placesReached = (reach: Reach, message: string) =>
    [...(reach.get(message)?.values() ?? [])].filter(Boolean).length;

  const witnesses: Record<string, string> = {};
  const messages = new Set(reachOfEachPose.flatMap(({ reach }) => [...reach.keys()]));
  for (const message of [...messages].sort()) {
    if (everywhereReached(message)) continue;
    const shard = shardReached.findIndex((reached) => reached.has(message));
    if (shard === -1) continue;
    const witness = shards[shard].reduce((best, pose) =>
      placesReached(pose.reach, message) > placesReached(best.reach, message) ? pose : best,
    );
    witnesses[message] = witness.name;
  }
  return witnesses;
}
