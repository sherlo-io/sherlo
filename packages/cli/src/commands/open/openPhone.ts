/**
 * `sherlo open` ON A PHONE PROJECT WITH SCENES: the page of the kept captures also lists the
 * scenes, and a click runs one on the simulator or emulator (./showScene). Nothing boots before a
 * click. The scene then stays on the phone, whatever the page does, until another is clicked or
 * the command stops, and only then is the phone put back.
 */
import {
  isTarget,
  LeftHalfClean,
  listedScenes,
  type StreamMessage,
  type StreamScene,
} from '../../seams';
import {
  notAppliedOnThePage,
  problemOfAnswer,
  problemOfError,
  unknownSceneProblem,
} from './sceneProblem';
import { serveScenes, type OpenSceneStream } from './serveScenes';
import { bootOnScene, cleanPhone, findPhone, phoneName, readSetup, setPhoneUp } from './showScene';

export async function openPhone(port: number): Promise<void> {
  await serveScenes({ openSceneStream: phoneScenes(port), runsOn: 'phone' });
}

/* ========================================================================== */

type SceneState = Omit<Extract<StreamMessage, { type: 'state' }>, 'type'>;

/** A scene asked for on the page, and what the page was last told of it. */
type Click = { sceneId: string; device?: string; state: SceneState };

const problem = (message: string): SceneState => ({ state: 'problem', message });

function phoneScenes(port: number): OpenSceneStream {
  return async ({ cwd, tell }) => {
    let list: StreamScene[] = [];
    /** The newest click: one that came before it is told nothing more. */
    let current: Click | undefined;
    let isRunning = false;
    let isClosed = false;
    let cleaning: Promise<unknown> | undefined;
    let restore: (() => Promise<string | undefined>) | undefined;
    /** Why the phone is not as the person left it, until the page is told. */
    let notPutBack: string | undefined;

    const tellClick = ({ sceneId, device, state }: Click) => {
      tell({ type: 'scene', sceneId, ...(device && { device }) });
      tell({ type: 'state', ...state });
    };

    const putBack = async () => {
      if (!restore) return;
      // Kept until it is done, so that closing meanwhile waits for it too. It is tried only once.
      const failure = await restore().catch(problemOfError);
      restore = undefined;
      notPutBack = failure ?? notPutBack;
    };

    const start = (sceneId: string) => {
      const known = list.map(({ id }) => id);
      // An id that is no scene of the project never becomes an argument of adb or simctl: only a
      // click that is loading is run.
      const state: SceneState = !known.includes(sceneId)
        ? problem(unknownSceneProblem(sceneId, known))
        : isRunning
          ? { state: 'loading', message: 'Finishing the scene before this one first.' }
          : { state: 'loading' };
      current = { sceneId, state };
      tellClick(current);
      void runNewest();
    };

    /** One scene at a time: a boot cannot be cut, so the newest click waits for it to end. */
    const runNewest = async () => {
      if (isRunning) return;
      isRunning = true;
      while (!isClosed && current?.state.state === 'loading') await run(current);
      isRunning = false;
    };

    const run = async (click: Click) => {
      const isNewest = () => !isClosed && current === click;
      const ending = await runOnPhone(click, isNewest).catch((error) =>
        problem(problemOfError(error))
      );
      // Only a scene on screen keeps the phone.
      if (!isNewest() || ending?.state !== 'shown') await putBack();
      if (!ending || !isNewest()) return;

      if (ending.state === 'problem' && notPutBack) {
        ending.message += `\n\n${notPutBack}`;
        notPutBack = undefined;
      }
      click.state = ending;
      tell({ type: 'state', ...ending });
    };

    /** How the scene ended on the phone; nothing once a newer click or the closing replaced it. */
    const runOnPhone = async (
      click: Click,
      isNewest: () => boolean
    ): Promise<SceneState | undefined> => {
      const { sceneId } = click;
      await putBack();
      if (!isNewest()) return undefined;
      // Cleaning now would save what the last scene left as if it were the person's own data.
      if (notPutBack) {
        return problem(
          'This scene was not started, because your app is not as you left it. ' +
            'Press Start again to start it anyway.'
        );
      }

      const phone = await findPhone();
      const device = isTarget(phone.target) ? await phoneName(phone.target.device) : undefined;
      if (!isNewest()) return undefined;
      if (device) {
        click.device = device;
        const message = `Starting on ${device}. This can take a minute.`;
        click.state = { state: 'loading', message };
        tellClick(click);
      }

      const setup = await readSetup(phone, sceneId);
      if (!isNewest()) return undefined;

      const cleaned = cleanPhone(phone, setup).then(
        (putPhoneBack) => {
          restore = putPhoneBack;
          return isNewest() ? setPhoneUp(phone, setup) : [];
        },
        (error) => {
          if (error instanceof LeftHalfClean) notPutBack = error.notPutBack;
          throw error;
        }
      );
      cleaning = cleaned;
      const phoneNotApplied = await cleaned;
      if (!isNewest()) return undefined;

      const answer = await bootOnScene(phone, { sceneId, port });
      return answer.kind === 'scene-opened'
        ? { state: 'shown', ...notAppliedOnThePage(phoneNotApplied) }
        : problem(await problemOfAnswer(answer, { sceneId, port, device }));
    };

    return {
      kind: 'opened',

      join: () => {
        let unread: string | undefined;
        try {
          list = listedScenes(cwd);
        } catch (error) {
          list = [];
          unread = problemOfError(error);
        }
        tell({ type: 'scenes', list });
        if (unread) tell({ type: 'state', state: 'problem', message: unread });
        else if (current) tellClick(current);
      },

      receive: (input: { type: string; sceneId?: unknown }) => {
        if (isClosed) return;
        if (input.type === 'restart' && current) start(current.sceneId);
        if (input.type !== 'open' || typeof input.sceneId !== 'string') return;
        const isOnScreen = current?.sceneId === input.sceneId && current.state.state !== 'problem';
        if (!isOnScreen) start(input.sceneId);
      },

      close: async () => {
        isClosed = true;
        // The phone can be put back only once it is saved and set up; a save that fails puts
        // itself back.
        await cleaning?.catch(() => {});
        await putBack();
      },
    };
  };
}
