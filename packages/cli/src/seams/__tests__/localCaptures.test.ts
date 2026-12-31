/**
 * The captures a project keeps in `.sherlo/captures`: one folder each, read while another one may
 * be running, was killed, or is being written.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  changeSinceLastKeptRun,
  guardCapture,
  keepCapture,
  newCapture,
  readCapturingIds,
  readKeptCaptures,
} from '..';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-captures-'));
});

afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(root, { recursive: true, force: true });
});

const at = (minute: number) => new Date(Date.UTC(2026, 10, 1, 9, minute));
const ids = () => readKeptCaptures(root).map((capture) => capture.id);

describe('the captures a project keeps', () => {
  it('only a live capturing marker is seen', () => {
    expect(readCapturingIds(root)).toEqual([]);

    const running = newCapture(root, 'Inbox/Full', at(1));
    const killed = newCapture(root, 'Login', at(2));
    const minutesAgo = (folder: string, minutes: number) => {
      const then = new Date(Date.now() - minutes * 60 * 1000);
      fs.utimesSync(path.join(folder, 'capturing'), then, then);
    };
    minutesAgo(running.folder, 14);
    minutesAgo(killed.folder, 16);

    expect(readCapturingIds(root)).toEqual(['Inbox/Full']);

    keepCapture(running, { record: { kind: 'scene' } });
    expect(readCapturingIds(root)).toEqual([]);
  });

  it('a half written record is skipped', () => {
    keepCapture(newCapture(root, 'Whole', at(1)), { record: { kind: 'scene' } });
    const half = newCapture(root, 'Half', at(2));
    fs.writeFileSync(path.join(half.folder, 'record.json'), '{"kind": "sce');
    keepCapture(newCapture(root, 'Later', at(3)), { record: { kind: 'scene' } });

    expect(ids()).toEqual(['Whole', 'Later']);
  });

  it('ids that differ only by a slash stay apart', () => {
    keepCapture(newCapture(root, 'a/b', at(1)), { record: { sceneId: 'a/b' } });
    keepCapture(newCapture(root, 'a-b', at(2)), { record: { sceneId: 'a-b' } });
    // A record that names no id is read back by its folder's name.
    keepCapture(newCapture(root, 'x', at(3)), { record: { kind: 'no-bundler' } });

    expect(ids()).toEqual(['a/b', 'a-b', 'x']);
  });

  it.each([
    ['SIGHUP', 129],
    ['SIGINT', 130],
    ['SIGTERM', 143],
  ] as const)('an interrupt removes the capture in progress: %s', async (signal, exitCode) => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const before = process.listeners(signal);
    process.removeAllListeners(signal);

    try {
      const alone = newCapture(root, 'Inbox', at(1));
      await guardCapture(alone, async () => {
        (process as NodeJS.EventEmitter).emit(signal);
      });
      expect(fs.existsSync(alone.folder)).toBe(false);
      expect(exit.mock.calls).toEqual([[exitCode]]);

      // With another handler (the phone being put back) the exit is left to it.
      exit.mockClear();
      const other = vi.fn();
      process.on(signal, other);
      const shared = newCapture(root, 'Inbox', at(2));
      await guardCapture(shared, async () => {
        (process as NodeJS.EventEmitter).emit(signal);
      });
      expect(fs.existsSync(shared.folder)).toBe(false);
      expect(other).toHaveBeenCalledOnce();
      expect(exit).not.toHaveBeenCalled();
    } finally {
      process.removeAllListeners(signal);
      before.forEach((listener) => process.on(signal, listener as () => void));
    }
  });

  it('a scene that got less far than its last kept run says so in one line', () => {
    const now = { ending: 'never-reached' as const, route: ['Login'], refused: 0 };
    expect(changeSinceLastKeptRun(root, 'Inbox', now)).toEqual({});

    keepCapture(newCapture(root, 'Inbox', at(1)), {
      record: {
        sceneId: 'Inbox',
        kind: 'incomplete',
        reached: { route: ['Inbox'] },
        unanswered: [{}, {}],
      },
    });

    expect(changeSinceLastKeptRun(root, 'Inbox', now)).toEqual({
      lastRun: { ending: 'captured', route: ['Inbox'], refused: 2 },
      change:
        'Inbox got less far than its last kept run: was captured on Inbox, now never got ready on Login',
    });
    expect(
      changeSinceLastKeptRun(root, 'Inbox', { ending: 'captured', route: ['Inbox'], refused: 0 })
        .change
    ).toBeUndefined();
  });
});
