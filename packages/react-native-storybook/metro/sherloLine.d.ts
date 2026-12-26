/**
 * The types of ./sherloLine.js, the server half of the app's connection. Every message shape comes
 * from the seam; what is declared here is only how those shapes travel to and from the line.
 */
import type {
  BundlerLetterbox,
  CaptureInstruction,
  CaptureSettings,
  CaptureTransport,
  CapturedAnswer,
  HelloMessage,
  LetterboxAnswer,
  MessageFromTheApp,
  MessageToTheApp,
  StoryThrew,
} from '../src/sealedCore/seam';

/** Where the line is mounted, on the server's own port. */
export declare const LINE_PATH: '/sherlo/line';

/** The version of the message set the line speaks; the seam's SHERLO_PROTOCOL_VERSION is equal. */
export declare const PROTOCOL_VERSION: number;

/** An id made once as the bundler starts; the code it serves carries it. */
export declare const BUNDLER_STAMP: string;

/* ---- What the app says to the bundler's relays, and what they answer ------------------------- */

/** `sherlo open`'s road: the app's BundlerLetterbox wait, over the line. */
export type WaitForStoryMessage = { action: 'waitForStory' } & Parameters<
  BundlerLetterbox['waitForStory']
>[0];

/** The letterbox's answer to a WaitForStoryMessage. */
export type LetterboxAnswerMessage = { action: 'letterboxAnswer' } & LetterboxAnswer;

/**
 * `sherlo capture`'s road: the app's CaptureTransport wait, over the line, with the ids of the
 * scenes the app's bundle holds (src/captureTransport.ts). An SDK that does not say them sends none.
 */
export type WaitForACaptureMessage = {
  action: 'waitForACapture';
  scenes?: string[];
  /** The stamp of the code the app runs; none from code built into it. */
  codeStamp?: string;
} & Parameters<CaptureTransport['waitForACapture']>[0];

/**
 * What the capture relay hands an app: the core's instruction, with `startFresh` on a story the same
 * JavaScript was last handed, which the app draws again from nothing before the core walks it.
 */
export type CaptureInstructionOfTheLine = CaptureInstruction & { startFresh?: boolean };

/** The capture relay's answer to a WaitForACaptureMessage. */
export type CaptureInstructionMessage = {
  action: 'captureInstruction';
} & CaptureInstructionOfTheLine;

/**
 * The app's JavaScript died as it started, before Sherlo's Storybook drew: what it threw. The
 * polyfill (./polyfill.js) sends it, once per run of the JavaScript; the capture relay answers a
 * capture of that app `crashed` with it.
 */
export type StartFailedMessage = { action: 'start-failed' } & StoryThrew;

/** What a driver asks the app about its scene's scroll, over the line (src/localScroll.ts answers). */
export type ScrollAsk =
  | { action: 'is-scrollable' }
  | {
      action: 'scroll-to';
      /** The position asked, counted in steps. */
      index: number;
      /** The size of one step, in pixels. */
      offset: number;
      /** The last position the scene may be moved to. */
      maxIndex: number;
    };

/** A ScrollAsk as the app hears it: the line gives it a name, and the answer says it back. */
export type ScrollAskMessage = ScrollAsk & { askId: string };

/** What the app answers a ScrollAskMessage: the native module's own answer, under the ask's name. */
export type ScrollAnswerMessage = {
  action: 'scroll-answer';
  askId: string;
  scrollable?: boolean;
  scrollViewFrame?: { x: number; y: number; width: number; height: number };
  reachedBottom?: boolean;
  appliedIndex?: number;
  appliedOffsetPx?: number;
  viewportPx?: number;
  contentPx?: number;
};

/** Every message an app sends the line: the seam's, its waits on the bundler's relays, and its start error. */
export type MessageFromTheAppToTheLine =
  | MessageFromTheApp
  | WaitForStoryMessage
  | WaitForACaptureMessage
  | StartFailedMessage
  | ScrollAnswerMessage;

/** Every message the line sends an app: the seam's, and the bundler's relays' answers. */
export type MessageFromTheLineToTheApp =
  | MessageToTheApp
  | LetterboxAnswerMessage
  | CaptureInstructionMessage
  | ScrollAskMessage
  | ReloadAfterEditMessage;

/**
 * The line's word to the app left on a scene, once Metro saw an edit with no capture waiting: start
 * the JavaScript again, which boots the same scene (src/reloadAfterEdit.ts answers).
 */
export type ReloadAfterEditMessage = { action: 'reload-after-edit'; sceneId: string };

/* ---- A driver's questions, and their replies ------------------------------------------------- */

/** `sherlo open`: show this story, and with `wait`, say when it is drawn. */
export type OpenStoryQuestion = {
  action: 'openStory';
  storyId: string;
  wait?: boolean;
  /** How long `wait` waits for the app to draw the story; 30 when not said. */
  timeoutSeconds?: number;
};

export type OpenStoryReply =
  | { kind: 'no-app' }
  | { kind: 'no-such-story'; known: string[] }
  | {
      kind: 'handed-over';
      storyId: string;
      rendered: 'yes' | 'timed-out' | 'not-waited';
      /** What the story threw while it was drawn; absent when it drew cleanly. */
      threw?: StoryThrew;
    };

/** Which story is on screen. */
export type WhatIsOnScreenQuestion = { action: 'whatIsOnScreen' };

export type WhatIsOnScreenReply =
  | { kind: 'no-app' }
  | { kind: 'not-at-story-browser' }
  | { kind: 'showing'; storyId: string };

/**
 * Which story ids the app has (`sherlo capture --list`). An app that shows itself is sent to its
 * story browser first; `no-app` also when it did not get there in time.
 */
export type ListStoriesQuestion = { action: 'listStories' };

export type ListStoriesReply = { kind: 'no-app' } | { kind: 'listed'; stories: string[] };

/**
 * `sherlo capture`: walk this story with these numbers, and answer with its record. A scene
 * (`sherlo capture --scene`, `sherlo open --scene`) is asked by `sceneId` in place of `storyId`.
 *
 * `launchedAt` is when the asker launched the app, in milliseconds on the clock of the machine the
 * bundler runs on. The capture then goes only to an app that said hello since, and is answered
 * no-app until one has waited: an app of an earlier capture whose socket has not closed yet is not
 * the one launched. Without it, the capture goes to whichever app waits.
 */
export type CaptureStoryQuestion =
  | { action: 'captureStory'; storyId: string; settings?: CaptureSettings }
  | {
      action: 'captureStory';
      sceneId: string;
      settings?: CaptureSettings;
      launchedAt?: number;
    };

/**
 * The line's refusal of a capture for an app whose code is not the code this bundler serves: it runs
 * code built into it, or code served by an earlier bundler. `appStamp` is what the app said, null
 * when it said none. A driver's tool lifts it into its own answer (cli/src/seams/bundlerLine.ts).
 */
export type OldCodeReply = { kind: 'old-code'; appStamp: string | null };

/** What the bundler said was wrong with the build; the CLI reads it field by field (cli seams/bundleFailure). */
export type BundleBuildFailureSaid = {
  kind: 'unresolved-import' | 'syntax' | 'other';
  message: string;
  /** Relative to the project root when the file lies under it. */
  file?: string;
  line?: number;
  column?: number;
  frame?: string[];
  /** For an unresolved import: the path as the import writes it. */
  importPath?: string;
};

export type CaptureStoryReply =
  | CapturedAnswer
  | { kind: 'no-app' }
  | ({ kind: 'bundle-does-not-build'; failure: BundleBuildFailureSaid } & (
      | { sceneId: string }
      | { storyId: string }
    ))
  | {
      kind: 'no-such-story';
      known: string[];
      /** The story files that threw as the app loaded them; absent when none did. */
      brokenFiles?: { file: string; error: { name: string; message: string } }[];
    };

/** Every log line the apps sent since the last read; the read empties the feed. */
export type ReadLogLinesQuestion = { action: 'readLogLines' };

export type ReadLogLinesReply = {
  lines: string[];
  /**
   * How many times the app of the latest launched capture took its instruction and started over;
   * absent when it did not. A driver that gave up on its capture reads this with the lines.
   */
  restarts?: number;
};

/** Put this ask to the newest app on the line, and say what it answered. */
export type AskTheAppQuestion = { action: 'askTheApp'; ask: ScrollAsk };

export type AskTheAppReply =
  | { kind: 'no-app' }
  | { kind: 'answered'; answer: Omit<ScrollAnswerMessage, 'action' | 'askId'> };

export type Question =
  | OpenStoryQuestion
  | WhatIsOnScreenQuestion
  | ListStoriesQuestion
  | CaptureStoryQuestion
  | ReadLogLinesQuestion
  | AskTheAppQuestion;

export type ReplyTo<AskedQuestion extends Question> = AskedQuestion extends OpenStoryQuestion
  ? OpenStoryReply
  : AskedQuestion extends WhatIsOnScreenQuestion
    ? WhatIsOnScreenReply
    : AskedQuestion extends ListStoriesQuestion
      ? ListStoriesReply
      : AskedQuestion extends CaptureStoryQuestion
        ? CaptureStoryReply
        : AskedQuestion extends AskTheAppQuestion
          ? AskTheAppReply
          : ReadLogLinesReply;

/**
 * A question asked over a driver's own socket. `askId` is the driver's own name for it, said back
 * with the reply.
 */
export type QuestionMessage = Question & { askId?: string };

/** The reply to a QuestionMessage, on the socket that asked it. */
export type ReplyMessage = {
  action: 'reply';
  askId?: string;
  reply:
    | OpenStoryReply
    | WhatIsOnScreenReply
    | ListStoriesReply
    | CaptureStoryReply
    | OldCodeReply
    | ReadLogLinesReply
    | AskTheAppReply;
};

/* ---- The line ------------------------------------------------------------------------------- */

/** An app that said hello in the line's protocol. */
export type AppOnTheLine = {
  hello: HelloMessage;
  send: (message: MessageFromTheLineToTheApp) => void;
  /** Hear every message the app sends after its hello. */
  onMessage: (listener: (message: MessageFromTheAppToTheLine) => void) => void;
  /** Hear the app's socket close. */
  onClose: (listener: () => void) => void;
  close: () => void;
};

export type SherloLine = {
  /** A driver in the same process: ask, and get the reply a driver's socket would. */
  ask: <AskedQuestion extends Question>(question: AskedQuestion) => Promise<ReplyTo<AskedQuestion>>;
  /** Hear of each app that says hello in the line's protocol. */
  onApp: (listener: (app: AppOnTheLine) => void) => void;
  /**
   * Metro's file watcher told the bundler of these files, named relative to the project root. While
   * a scene capture waits, one line on the log feed names them. With no capture waiting, the app
   * last handed a scene is told to reload into it (ReloadAfterEditMessage) and handed the scene
   * again once it waits.
   */
  filesChanged: (paths: string[]) => void;
  /**
   * The bundler could not build the app's code. A capture waiting, and each asked after, is
   * answered `bundle-does-not-build` with this failure until a build goes through.
   */
  bundleDoesNotBuild: (failure: BundleBuildFailureSaid) => void;
  /** A build went through: captures are handed to the app again. */
  bundleBuilt: () => void;
  /** Close every socket on the line. */
  close: () => void;
};

/** As much of Node's http.Server as the line uses. */
export type ServerTakingUpgrades = {
  listeners: (event: 'upgrade') => Function[];
  removeAllListeners: (event: 'upgrade') => unknown;
  on: (event: 'upgrade' | 'close', listener: (...args: any[]) => void) => unknown;
};

/** As much of `ws`'s WebSocketServer class as the line uses. */
export type WebSocketServerClass = new (options: { noServer: true }) => {
  on: (event: 'connection', listener: (webSocket: any) => void) => unknown;
  // `any`: the line requires nothing, so it cannot name `ws`'s or Node's types for these three.
  handleUpgrade: (
    request: any,
    socket: any,
    head: any,
    whenUpgraded: (webSocket: any) => void
  ) => void;
  emit: (event: 'connection', webSocket: any, request: unknown) => boolean;
  clients: Set<{ terminate: () => void }>;
  close: () => void;
};

/**
 * Mount the line on `httpServer`: take every WebSocket upgrade for LINE_PATH, and hand every other
 * upgrade to the listeners the server had before.
 */
export declare function attach(
  httpServer: ServerTakingUpgrades,
  WebSocketServer: WebSocketServerClass,
  settings?: {
    /** How long an app's wait is held before it is answered with nothing; 20 seconds. */
    appHoldMs?: number;
    /** False for a project with no Storybook, whose app has no story browser to list stories in. */
    hasStorybook?: boolean;
    /** Told why each refused hello was refused. */
    warn?: (message: string) => void;
    /**
     * Whether any story file the bundle's Storybook loads was modified after `time` (milliseconds
     * since 1970). Asked once per capture, never on a timer.
     */
    storyFileChangedSince?: (time: number) => boolean | string;
  }
): SherloLine;

/** Why the line refuses this `hello`, in words naming both versions, or null when it speaks it. */
export declare function refusalOfHello(hello: { protocolVersion?: unknown }): string | null;
