/**
 * `sherlo pose <pose.json|->` - run ONE command against a declared world and print the whole
 * screen it put on a terminal, with the exit code the real run would have had.
 *
 * THE COMMAND'S CODE IS THE SHIPPED CODE. What a pose replaces is the seams a command reaches
 * through, each installed here for the length of one run and taken out afterwards - among them:
 *
 *     ../../seams/projectFiles   the folder it reads
 *     ../../seams/surroundings   the settings it reads, and what git answers
 *     ../../seams/bundler        what bundling answers
 *     ../../seams/serverCalls    what the backend answers
 *     ../../seams/nativeBuild    what a real push reads off the machine - the binary, the base
 *                                fingerprint, the clock - and the uploads it makes
 *     ../../seams/appBuilder     what building the app came to - the machine, its build tools,
 *                                and per platform a cached, compiled, failed or EAS build
 *     ../../seams/workstation    what an `init` DOES to the machine - the package it installs,
 *                                the key it waits for
 *     ../../seams/browser        whether the browser a login opens came up
 *     ../../seams/savedLogins    the logins saved on the machine, by service address
 *
 * Everything between those seams - the routing in ../../start, the checks, the logo, the
 * wording, the help footer, the exit code - is the customer's road, unforked. That is what makes
 * a rendered screen evidence about the tool rather than about the caller who posed it.
 *
 * ------------------------------------------------------------------------
 * HOW THE SCREEN IS CAPTURED, AND WHY IT IS ONE STRING.
 *
 * Both streams are captured into ONE buffer (see {@link captureBothStreams}). A terminal has one
 * screen, and a transcript that kept two would have to invent an order for them; this keeps the
 * order the process actually wrote in, which is the order a person saw.
 *
 * `process.exit` is intercepted, because a posed run must not end this process - and every write
 * AFTER the first exit is discarded, because a real `process.exit` ends the output right there.
 * That is what lets the shipped code keep running into its own catch blocks without a single one
 * of them reaching a screen the real run would not have shown.
 */
import fs from 'fs';
import readline from 'readline';
import { Console } from 'console';
import { Writable } from 'stream';
import chalk from 'chalk';
import type { Command } from 'commander';
import start from '../../start';
import { installProjectFiles, posedProjectFiles } from '../../seams/projectFiles';
import { installSurroundings, posedSurroundings } from '../../seams/surroundings';
import { installBundler, posedBundler } from '../../seams/bundler';
import { installServerCalls, posedServerCalls } from '../../seams/serverCalls';
import { installNativeBuild, posedNativeBuild } from '../../seams/nativeBuild';
import { installAppBuilder, posedAppBuilder } from '../../seams/appBuilder';
import { installWorkstation, posedWorkstation } from '../../seams/workstation';
import { installLetterbox, posedLetterbox } from '../../seams/letterbox';
import { installCaptureSocket, posedCaptureSocket } from '../../seams/captureSocket';
import { installDeviceState, posedDeviceState } from '../../seams/deviceState';
import { formatRefusals } from './poseProblems';
import { installCoverageScan, posedCoverageScan } from '../../seams/coverageScan';
import { installBrowser, posedBrowser } from '../../seams/browser';
import { installLocalServer, posedLocalServer } from '../../seams/localServer';
import { installSavedLogins, posedSavedLogins } from '../../seams/savedLogins';
import type { CommandPose } from '../../seams/commandPose';
import { readPoseDocument } from './readPose';
import {
  answeringAfterTheWait,
  holdTheRedrawsStill,
  maskedPlayChunks,
  playingTheClock,
  writePlayCast,
  type PlayChunk,
} from './playClock';
import { maskScreen } from './maskScreen';
import flagValue from '../../helpers/flagValue';
import exitAfterOutput from '../../helpers/exitAfterOutput';
import resolveConfigPath from '../shared/getValidatedCommandParams/getNormalizedConfig/resolveConfigPath';

/**
 * The width a posed screen is drawn at.
 *
 * The boxed refusals wrap to the terminal's own width, so a screen rendered at whatever window
 * the renderer happened to have would not be the screen anybody else gets. Eighty is what a pty
 * with no window size reports, which is the width the pty ratchet compares against.
 */
const POSED_TERMINAL_WIDTH = 80;

/** What one posed run printed, and how it ended. */
export type PosedScreen = {
  /** Both streams, in the order they were written, with the masks applied. */
  screen: string;
  /**
   * The exit code the real run would have had - null for a pose that stops while waiting
   * (`stopsWhileWaiting`), whose command has not exited.
   */
  exitCode: number | null;
  /** Calls the command made that the pose could not answer. */
  refusals: Array<{ call: string; problem: string }>;
  /**
   * Answers the pose scripted that the command never asked for.
   *
   * The mirror of a refusal, and worth the same attention: a pose that scripts a call its
   * command never makes is describing a road the run did not take, so whoever reads its screen
   * is reading a different scenario from the one the pose says it is.
   */
  unusedCalls: Array<{ call: string }>;
  /** A played run's writes, cut at line ends and masked like the screen, each with its virtual time; empty on a still run. */
  chunks: PlayChunk[];
};

/**
 * Where the posed run's output goes.
 *
 * `terminal` - a person's terminal: the streams say they are one, 80 columns wide, with cursor
 * moves, and colour is on. That is the screen a person watches.
 *
 * NO TERMINAL - an agent or a CI log reading a pipe: the streams say they are not a terminal,
 * have no width and no cursor moves, and colour is off unless the pose's own settings force it,
 * exactly as chalk decides on a real pipe. Every byte the command writes is kept, so an escape
 * code that a terminal would have turned into an erase is still in the screen - which is what the
 * agent receives.
 */
export type PoseOptions = {
  terminal: boolean;
  /**
   * PLAY the run into this cast file: each wait the pose scripts comes due after 2 virtual
   * seconds, and the writes are saved, masked, as a cast. The screen printed is the still one.
   */
  play?: string;
  /** What ../../start adds to the program beside its own commands: ../../devtoolsCommands hands itself in. */
  addMoreCommands?: (program: Command) => void;
};

/**
 * Run the command a pose declares and return the whole screen it printed.
 *
 * Pure in the sense that matters: it writes nothing to this process's own streams and never ends
 * it. The command line is the pose's; this process's own arguments are not visible to the
 * command at all.
 */
export async function runPose(
  commandPose: CommandPose,
  { terminal, play, addMoreCommands }: PoseOptions = { terminal: true }
): Promise<PosedScreen> {
  const playClock = play !== undefined ? playingTheClock() : undefined;
  const files = posedProjectFiles(commandPose.files, commandPose.workingFolder);
  // THE RUN STOPS WHILE WAITING at the first call past the script, when the pose says so: the
  // screen is kept as it stands, and the command is left waiting on an answer that never comes.
  let markStopped: () => void = () => undefined;
  const stoppedWhileWaiting = new Promise<void>((resolve) => {
    markStopped = resolve;
  });
  let stopped = false;
  const stopTheRun = (): Promise<never> => {
    stopped = true;
    markStopped();
    return new Promise<never>(() => undefined);
  };
  const api = answeringAfterTheWait(
    posedServerCalls(commandPose.api, commandPose.stopsWhileWaiting ? stopTheRun : undefined),
    playClock?.clock
  );
  const world = posedSurroundings({
    env: commandPose.env,
    git: commandPose.git,
    clock: commandPose.clock,
    startedAt: commandPose.push?.now,
    waitForPlay: playClock?.clock.pass,
  });
  const machine = posedNativeBuild(commandPose.push);
  const builder = posedAppBuilder(commandPose.appBuild);
  const acts = posedWorkstation(commandPose.workstation);
  const app = posedLetterbox(commandPose.letterbox);
  const socket = posedCaptureSocket(
    commandPose.capture,
    commandPose.stopsWhileWaiting ? stopTheRun : undefined
  );
  const scan = posedCoverageScan(commandPose.coverage);
  const loginBrowser = posedBrowser(commandPose.browser);
  const pageServer = posedLocalServer(commandPose.localServer);
  const logins = posedSavedLogins(commandPose.logins);

  const uninstall = [
    installBrowser(loginBrowser),
    installLocalServer(pageServer),
    installSavedLogins(logins),
    installProjectFiles(files),
    installSurroundings(world),
    installBundler(posedBundler(commandPose.bundles)),
    installServerCalls(api),
    installNativeBuild(machine),
    installAppBuilder(builder),
    installWorkstation(acts),
    installLetterbox(app),
    installCaptureSocket(socket),
    installDeviceState(posedDeviceState()),
    installCoverageScan(scan),
    // The settings go in LAST and come out FIRST: the folder above is laid out while this
    // process still has its own environment, and nothing after this line should.
    world.installSettings(),
  ];

  // Resolved while the posed folder is installed, because that is what it resolves FROM - and
  // the screen it is folded out of is read after the seams have been taken out again.
  const configPath = resolvedConfigPath(commandPose.argv);

  const capture = captureBothStreams({ terminal, now: playClock?.clock.now });
  const restoreArgv = installArgv(commandPose.argv);
  const restoreColour = setColour(terminal ? 1 : colourOnAPipe(commandPose.env));
  const restoreRedraws = playClock ? playClock.restore : holdTheRedrawsStill();

  let threw = false;
  try {
    await Promise.race([start(addMoreCommands), stoppedWhileWaiting]);
  } catch {
    // Every ending comes back through here - the posed `process.exit` throws to unwind the stack
    // - so the code is read off the capture, which recorded the FIRST one.
    threw = true;
  } finally {
    restoreRedraws();
    restoreColour();
    restoreArgv();
    capture.restore();
    for (const undo of [...uninstall].reverse()) undo();
  }

  const mask = (text: string) =>
    applyMasks(text, commandPose, {
      root: files.layoutRoot(),
      configPath,
      signedInAddresses: logins.signedInAddresses(),
    });
  const screen = mask(capture.screen());
  const chunks = maskedPlayChunks(capture.chunks(), mask);
  files.remove();

  // A run that neither exited nor threw ran to the end of its command, which is an exit of 0.
  return {
    screen,
    exitCode: stopped ? null : (capture.exitCode() ?? (threw ? 1 : 0)),
    // A read of the machine, or an act ON it, that the pose could not answer is a refusal exactly
    // as an unscripted call is.
    refusals: [
      ...api.refusals(),
      ...machine.refusals(),
      ...builder.refusals(),
      ...acts.refusals(),
      ...app.refusals(),
      ...socket.refusals(),
      ...scan.refusals(),
      ...loginBrowser.refusals(),
      ...pageServer.refusals(),
    ],
    unusedCalls: api.unusedCalls(),
    chunks,
  };
}

/**
 * `sherlo pose <pose.json|->` - the command. Reads the document, runs it, prints the screen it
 * produced on stdout, and exits with the code the posed run would have had.
 *
 * A call the command made that the pose did not script is a REFUSAL: the screen so far is
 * printed, then the refusal under it, and the exit code is 1. A screen that stopped because the
 * world could not answer is still worth reading - it is the evidence that says which call to add.
 */
export async function pose(documentPath: string, options: PoseOptions): Promise<void> {
  const document = documentPath === '-' ? readStdin() : fs.readFileSync(documentPath, 'utf8');

  const { screen, exitCode, refusals, chunks } = await runPose(readPoseDocument(document), options);

  // The cast is the evidence: written whatever the exit code, before anything ends the run.
  if (options.play !== undefined) writePlayCast(options.play, chunks, POSED_TERMINAL_WIDTH);

  process.stdout.write(screen);

  if (refusals.length > 0) {
    process.stdout.write(formatRefusals(refusals));
    await exitAfterOutput(1);
    return;
  }

  // A screen taken while the command still waits ends the pose itself with 0: it was printed whole.
  await exitAfterOutput(exitCode ?? 0);
}

export default pose;

/* ========================================================================== */

/** Thrown in place of ending this process when the posed command exits. */
class ExitSignal extends Error {
  readonly code: number;

  constructor(code: number) {
    super(`the posed command exited with ${code}`);
    this.name = 'ExitSignal';
    this.code = code;
    // The shipped catch blocks report what they could not handle; a posed exit is not that.
    Object.assign(this, { skipReporting: true });
  }
}

/**
 * Capture both streams into one buffer, and stand in for `process.exit`.
 *
 * TWO THINGS WRITE TO A SCREEN AND BOTH ARE CAUGHT HERE. Nearly everything the tool prints goes
 * through `console`, and the refusal minter writes to `process.stdout` directly - so the console
 * is replaced with one whose streams are this buffer, and the process's own two streams are
 * pointed at the same buffer. One buffer, so the order is the order the process wrote in, which
 * is the order a person saw.
 *
 * The console is REPLACED rather than its methods wrapped, because a test runner installs a
 * console of its own that never reaches `process.stdout` - a capture that only watched the
 * streams would record an empty screen under one and a full screen under the other.
 *
 * The buffer's streams SAY THEY ARE A TERMINAL, and so do the process's for the length of the
 * run: a screen is drawn for a terminal, and the parts of the tool that ask (the box that wraps
 * to the window, the error output that dims itself for a pipe) have to get a terminal's answer
 * or the screen is not the one a person gets. With no terminal they all say they are a pipe, so
 * the same parts get the answer an agent's or a CI runner's pipe gives.
 *
 * Once the posed command has exited, every further write is DROPPED: the shipped code keeps
 * running (a `process.exit` that returns is a `process.exit` nothing below it expects), and
 * anything it prints from there belongs to no screen a real user ever saw.
 */
function captureBothStreams({
  terminal,
  now,
}: {
  terminal: boolean;
  /** A played run's virtual time; absent on a still run, whose writes carry none. */
  now?: () => number;
}): {
  chunks: () => PlayChunk[];
  screen: () => string;
  exitCode: () => number | undefined;
  restore: () => void;
} {
  const written: string[] = [];
  const timed: PlayChunk[] = [];
  let firstExitCode: number | undefined;

  const collect = (text: string): void => {
    if (firstExitCode !== undefined) return;
    written.push(text);
    if (now) timed.push({ atMs: now(), data: text });
  };

  const collector = () => {
    const stream = new Writable({
      write(chunk, _encoding, callback) {
        collect(chunk.toString('utf8'));
        callback();
      },
    }) as Writable & { isTTY: boolean; columns: number | undefined };

    stream.isTTY = terminal;
    stream.columns = terminal ? POSED_TERMINAL_WIDTH : undefined;

    return stream;
  };

  const realConsole = globalThis.console;
  const realExit = process.exit;
  // The DESCRIPTORS, not bound copies: `write` is inherited from the stream's prototype unless
  // something has already replaced it, and putting a bound copy back would leave this process
  // subtly changed - an own property where there was none, and a different function object.
  const realWrites = [process.stdout, process.stderr].map((stream) => ({
    stream,
    descriptor: Object.getOwnPropertyDescriptor(stream, 'write'),
  }));
  const restoreTerminal = terminal ? pretendTheStreamsAreATerminal() : pretendTheStreamsAreAPipe();

  const capturingWrite = (chunk: unknown, ...rest: unknown[]): boolean => {
    collect(typeof chunk === 'string' ? chunk : Buffer.from(chunk as Uint8Array).toString('utf8'));

    // `write` takes an optional callback in either argument position; a caller that passed one is
    // waiting for it.
    const callback = rest.find((argument) => typeof argument === 'function');
    if (callback) (callback as () => void)();

    return true;
  };

  globalThis.console = new Console({ stdout: collector(), stderr: collector() });
  process.stdout.write = capturingWrite as typeof process.stdout.write;
  process.stderr.write = capturingWrite as typeof process.stderr.write;
  // THE FIRST EXIT IS THE RUN'S EXIT. The shipped catch blocks keep running after it and call
  // `process.exit` again with a code of their own - a real process would already be gone, so the
  // first code is the one this run ended with, and the later ones only unwind the stack.
  process.exit = ((code?: number) => {
    if (firstExitCode === undefined) firstExitCode = code ?? 0;
    throw new ExitSignal(code ?? 0);
  }) as typeof process.exit;

  return {
    chunks: () => timed,
    screen: () => written.join(''),
    exitCode: () => firstExitCode,
    restore: () => {
      globalThis.console = realConsole;
      for (const { stream, descriptor } of realWrites) restoreProperty(stream, 'write', descriptor);
      process.exit = realExit;
      restoreTerminal();
    },
  };
}

/**
 * Make `process.stdout` and `process.stderr` answer as a terminal of a fixed width, and give back
 * whatever they said before.
 *
 * The width is fixed rather than inherited because the boxed refusals wrap to it: a screen
 * rendered at whatever window the renderer happened to have would not be the screen anybody else
 * gets, and the committed catalogue would change with the reader.
 *
 * THE CURSOR MOVES ARE PUT ON TOO, and that is not decoration. A stream that says it is a
 * terminal gets treated as one: the spinner `sherlo init` draws its steps with calls
 * `cursorTo` and `clearLine` on it, and those methods exist only on a real terminal's stream -
 * on a pipe's they are simply absent, which is a crash rather than a missing escape. They are
 * defined here for EVERY run rather than only when missing, because the alternative renders one
 * set of bytes in somebody's terminal and another in CI: what a real terminal's own method does
 * is write the escape sequence through {@link readline}, so delegating there IS the native
 * behaviour, on every machine.
 */
function pretendTheStreamsAreATerminal(): () => void {
  return answerForBothStreams((stream) => ({
    isTTY: true,
    columns: POSED_TERMINAL_WIDTH,
    cursorTo: (x: number, y?: number, callback?: () => void) =>
      readline.cursorTo(stream, x, y, callback),
    clearLine: (direction: -1 | 0 | 1, callback?: () => void) =>
      readline.clearLine(stream, direction, callback),
    moveCursor: (dx: number, dy: number, callback?: () => void) =>
      readline.moveCursor(stream, dx, dy, callback),
    clearScreenDown: (callback?: () => void) => readline.clearScreenDown(stream, callback),
  }));
}

/**
 * Make `process.stdout` and `process.stderr` answer as a pipe, and give back whatever they said
 * before.
 *
 * SET EVERY TIME, NOT INHERITED. Whoever runs `sherlo pose --no-terminal` may well be sitting at
 * a terminal, and a screen that changed with the caller's own window would not be the log an
 * agent gets. A pipe's stream says it is not a terminal and has no width and no cursor moves at
 * all, so a caller that checks for one before using it takes the pipe's road.
 */
function pretendTheStreamsAreAPipe(): () => void {
  return answerForBothStreams(() => ({
    isTTY: false,
    columns: undefined,
    cursorTo: undefined,
    clearLine: undefined,
    moveCursor: undefined,
    clearScreenDown: undefined,
  }));
}

/** Put `answers` on both process streams for the length of the run; the returned function puts back what was there. */
function answerForBothStreams(
  answers: (stream: NodeJS.WriteStream) => Record<string, unknown>
): () => void {
  const previous = [process.stdout, process.stderr].map((stream) => {
    const answersForThisStream = answers(stream);
    return {
      stream,
      answersForThisStream,
      descriptors: Object.keys(answersForThisStream).map((name) => ({
        name,
        descriptor: Object.getOwnPropertyDescriptor(stream, name),
      })),
    };
  });

  for (const { stream, answersForThisStream } of previous) {
    for (const [name, value] of Object.entries(answersForThisStream)) {
      Object.defineProperty(stream, name, { value, configurable: true, writable: true });
    }
  }

  return () => {
    for (const { stream, descriptors } of previous) {
      for (const { name, descriptor } of descriptors) restoreProperty(stream, name, descriptor);
    }
  };
}

function restoreProperty(
  host: object,
  name: string,
  descriptor: PropertyDescriptor | undefined
): void {
  if (descriptor) Object.defineProperty(host, name, descriptor);
  else delete (host as Record<string, unknown>)[name];
}

/** The command line the routing parses: this tool's own name, then the pose's words. */
function installArgv(argv: string[]): () => void {
  const previous = process.argv;
  process.argv = [previous[0], 'sherlo', ...argv];
  return () => {
    process.argv = previous;
  };
}

/** Set chalk's colour level for the length of the run; the returned function puts back the old one. */
function setColour(level: 0 | 1): () => void {
  const previous = chalk.level;
  chalk.level = level;
  return () => {
    chalk.level = previous;
  };
}

/**
 * THE COLOUR A PIPE GETS, decided the way chalk decides it on a real pipe: none, unless the
 * settings force it. The pose's settings are the whole environment, so FORCE_COLOR counts only
 * when the pose states it. A forced colour is drawn at level 1, as a terminal's is, so the two
 * screens of one pose differ only where the command itself chose differently.
 */
function colourOnAPipe(env: Record<string, string>): 0 | 1 {
  const forced = env.FORCE_COLOR;
  if (forced === undefined || forced === '0' || forced === 'false') return 0;
  return 1;
}

/**
 * Fold the values only this machine knows out of the screen.
 *
 * NOTHING IS FOLDED HERE. Every class a screen carries - the two machine paths, a token, a build
 * address, a size, a duration, a commit, a fingerprint, a wait's progress lines - is folded by
 * ./maskScreen, the ONE masker, so that a live run's screen folded through `sherlo mask` and a
 * posed screen folded here come out the same. A second copy of any of those rules living in this
 * file is exactly the drift that module exists to prevent.
 *
 * The pose's own masks go LAST, each one replacing a literal the SCENARIO put on the screen with
 * the placeholder it named. That is all a pose may still say: a class the tool recognises by
 * shape is not a scenario's business, and the catalogue refuses a pose that names one.
 */
export function applyMasks(
  screen: string,
  commandPose: CommandPose,
  machineOnly: { root: string; configPath: string; signedInAddresses?: string[] }
): string {
  let masked = maskScreen(screen, {
    projectRoot: machineOnly.root,
    configPath: machineOnly.configPath,
    sherloVersion: commandPose.workstation?.cli,
    signedInAddresses: machineOnly.signedInAddresses,
    teamIds: teamIdsTheRunKnew(commandPose),
  });

  for (const [placeholder, literal] of Object.entries(commandPose.masks)) {
    masked = masked.split(literal).join(placeholder);
  }

  return masked;
}

/**
 * The team ids a posed run knew: each one its server answers named or asked about, and each one
 * its command line typed after `--team` or before the `/` of `--project`. A real run's team is
 * whatever the server handed out, so the picture says `<TEAM_ID>` for all of them.
 */
function teamIdsTheRunKnew(commandPose: CommandPose): string[] {
  const fromServer = commandPose.api.flatMap((scripted) => {
    const asked = (scripted.with as { teamId?: string }).teamId;
    const answer = scripted.answer as {
      id?: string;
      team?: { id?: string };
      teams?: Array<{ id?: string }>;
    } | null;
    const created = scripted.call === 'createTeam' ? answer?.id : undefined;
    return [asked, created, answer?.team?.id, ...(answer?.teams ?? []).map((team) => team.id)];
  });
  const fromCommandLine = commandPose.argv.flatMap((arg, at, argv) => {
    const typed = arg.includes('=') ? arg.slice(arg.indexOf('=') + 1) : argv[at + 1];
    if (arg === '--team' || arg.startsWith('--team=')) return [typed];
    if (arg === '--project' || arg.startsWith('--project=')) return [typed?.split('/')[0]];
    return [];
  });

  return [...new Set([...fromServer, ...fromCommandLine])].filter(
    (teamId): teamId is string => typeof teamId === 'string' && teamId !== ''
  );
}

/**
 * The config file path this command line resolves to - through the tool's OWN resolver, so the
 * fold can never name a path the tool would not have named.
 *
 * Read off the pose's command line rather than reported back by the run, because a run that
 * refuses before it reads a config file never resolves one - and that is exactly the run whose
 * screen names the path.
 */
export function resolvedConfigPath(argv: string[]): string {
  return resolveConfigPath({
    projectRoot: flagValue(argv, 'projectRoot'),
    config: flagValue(argv, 'config'),
  });
}

/** Read the whole of stdin, for `sherlo pose -`. */
function readStdin(): string {
  return fs.readFileSync(0, 'utf8');
}
