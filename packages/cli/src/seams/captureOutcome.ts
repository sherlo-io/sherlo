/** What a capture down the socket (./captureSocket) can answer, and the parts of that answer. */
import type { UnansweredRequest } from '../render/capturedScene';
import type { CapturedView } from '../render/capturedStory';
import type { PortTheAppAsks } from '../render/noAppLines';
import type { AppError } from './appError';
import type { WindowReason } from './windowReason';

/** What the app answered about the story the command asked it to capture. */
export type CaptureResult =
  | { kind: 'no-bundler' }
  | {
      kind: 'no-app';
      why?: 'old-code' | 'no-launch-code';
      detail?: string;
      appAsks?: PortTheAppAsks;
    }
  | {
      kind: 'no-such-story';
      known: string[];
      /** The story files that threw as the app loaded them, so their stories are missing. Absent when none did. */
      brokenFiles?: BrokenStoryFile[];
    }
  | {
      kind: 'crashed';
      storyId: string;
      error?: AppError;
      /**
       * Every line the app's own RunnerBridge.log formed since the previous capture (or since it
       * booted, for the first one), drained from the bundler's own live feed - not carried in the
       * app's own answer, which a crash inside the walk can leave never sent at all (see
       * drainAppLog and the SDK's captureLogSink.ts). Absent when nothing was logged, or the
       * feed itself is unreachable.
       */
      logs?: string[];
    }
  | {
      kind: 'captured';
      storyId: string;
      /** How the stabilization ended: settled after so long over so many frames, or gave up. */
      settled: { ms: number; frames: number } | 'timed-out';
      /** The views still changing when the stabilization gave up, by the tag the tree draws each by. */
      changing?: string[];
      /** The app's own modules the story reached that no mock replaced, by path. Absent when watching is off. */
      stillReal?: string[];
      /** The requests the story made that no mock answered, in the order it made them. Absent when none were. */
      unanswered?: UnansweredRequest[];
      threw?: AppError;
      /**
       * How many screenfuls the story was captured in - 1 is a story that fits the screen. Absent
       * when the app said nothing readable about it, which an app older than this field does.
       */
      parts?: number;
      /** Whether any view in the story loads an image over the network. Absent for the same reason. */
      hasNetworkImage?: boolean;
      /**
       * The device's own density and font scale - a size in pixels means nothing without them.
       * Absent for the same reason `parts` can be: an app older than these two fields says nothing
       * readable about them.
       */
      density?: number;
      fontScale?: number;
      tree: CapturedView;
      /**
       * How the app's two waits for this story went - for a published reading that names it, and
       * for that story's own views to be in the inspector's tree - and what the tree it recorded is
       * rooted at. Carried across the socket in the app's own answer, never reconstructed here from
       * what came back; absent for the same reason `parts` can be.
       */
      waited?: {
        metadata: WaitOutcome;
        storyViews: WaitOutcome & { rereads: number };
      };
      /** What the tree is rooted at, how many nodes it holds, and, for a window, WHY - see WindowReason. */
      root?: { at: 'story' | 'window'; nodeCount: number; reason?: WindowReason };
      /**
       * Every line the app's own RunnerBridge.log formed since the previous capture (or since it
       * booted, for the first one), drained from the bundler's own live feed - see the `crashed`
       * variant above for why it is drained rather than carried in the answer.
       */
      logs?: string[];
    };

/** A story file that threw as the app loaded it, and what it threw, in its own words. */
export type BrokenStoryFile = { file: string; error: AppError };

/** How one of the app's waits ended, as it reports it - see the SDK's own WaitOutcome. */
export type WaitOutcome = {
  outcome: 'first-check' | 'polled' | 'timed-out';
  ms: number;
};
