// Storybook differs from version to version: what Sherlo cannot find in one is named, never
// thrown, and one story file that fails to load does not take the others with it.
import { afterEach, describe, expect, it } from 'vitest';
import {
  __resetStartedStorybookForTests,
  __resetStorybookFactsForTests,
  clearStorybooksStory,
  keepStartedStorybook,
  readStorybookChannel,
  readStorybookFacts,
  readStorybooksCurrentStory,
  readWhetherStorybookNamedItsStory,
  recordWhatStartWasHanded,
} from '../../storybook';

afterEach(() => {
  __resetStartedStorybookForTests();
  __resetStorybookFactsForTests();
  delete (globalThis as { __STORYBOOK_ADDONS_CHANNEL__?: unknown }).__STORYBOOK_ADDONS_CHANNEL__;
});

function storyEntries() {
  const files: Record<string, () => unknown> = {
    './Good.stories.tsx': () => ({ default: { title: 'Good' }, One: { args: {} } }),
    './Bad.stories.tsx': () => {
      throw new TypeError('Cannot find module ./missing');
    },
  };
  const req: any = (name: string) => files[name]();
  req.keys = () => Object.keys(files);
  return [{ directory: './src', req, importPathMatcher: /\.stories\.tsx$/ }];
}

describe('a Storybook of another version', () => {
  it('a Storybook that lacks what Sherlo reads is named instead of crashing', () => {
    // A Storybook whose fields moved, and one whose field throws as it is read.
    const shapes: Array<[string, object]> = [
      ['nothing where Sherlo looks', {}],
      [
        'a field that throws as it is read',
        {
          get _preview(): never {
            throw new Error('moved');
          },
        },
      ],
    ];
    for (const [shape, view] of shapes) {
      keepStartedStorybook(view, '11.0.0');
      for (const read of [
        () => readStorybooksCurrentStory(view),
        () => readWhetherStorybookNamedItsStory(view),
      ]) {
        expect(read, shape).not.toThrow();
        expect(read(), shape).toEqual({
          value: null,
          error: expect.stringContaining('@storybook/react-native 11.0.0'),
        });
      }
    }
    keepStartedStorybook({}, '11.0.0');
    expect(readStorybookChannel()).toEqual({
      value: null,
      error: expect.stringContaining('@storybook/react-native 11.0.0'),
    });

    // No way to hand the view a story.
    keepStartedStorybook({}, '9.1.4');
    expect(clearStorybooksStory({})).toEqual({
      value: null,
      error:
        'Sherlo found no way Storybook hands its view a story in @storybook/react-native 9.1.4.',
    });

    // The channel is read off the view first and off the global last.
    const channel = () => ({ on: () => {}, off: () => {}, emit: () => {} });
    const viewsChannel = channel();
    const globalChannel = channel();
    (globalThis as { __STORYBOOK_ADDONS_CHANNEL__?: unknown }).__STORYBOOK_ADDONS_CHANNEL__ =
      globalChannel;
    keepStartedStorybook({ _channel: viewsChannel }, '9.1.4');
    expect(readStorybookChannel().value).toBe(viewsChannel);
    __resetStartedStorybookForTests();
    expect(readStorybookChannel().value).toBe(globalChannel);
  });

  it('the story is cleared even when Storybook throws, and the pick is kept', () => {
    // Storybook's own `_setStory` sets the story it draws, then keeps the story's id in the storage
    // it was handed, which throws on the id of no story.
    let drawn: { id: string } | null = { id: 'chat--list' };
    const kept: string[] = [];
    const view = {
      _setStory: (story: { id: string } | null) => {
        drawn = story;
        kept.push(story!.id);
      },
    };

    expect(clearStorybooksStory(view)).toEqual({ value: true, error: null });
    expect(drawn).toBeNull();
    expect(kept).toEqual([]);
  });

  it('a story file that fails to load is reported while the others still capture', () => {
    recordWhatStartWasHanded({ storyEntries: storyEntries() }, undefined);

    const facts = readStorybookFacts()!;
    expect(Object.keys(facts.storyFiles)).toEqual(['./src/Good.stories.tsx']);
    // Named by its project path, with no leading ./
    const error = { name: 'TypeError', message: 'Cannot find module ./missing' };
    expect(facts.brokenFiles).toEqual([{ file: 'src/Bad.stories.tsx', error }]);

    // A file with a title of its own is matched to its stories through the record of titles.
    __resetStorybookFactsForTests();
    recordWhatStartWasHanded({ storyEntries: storyEntries() }, undefined, {
      './src/Bad.stories.tsx': 'Shop/Checkout',
      './src/Good.stories.tsx': 'Good',
    });
    expect(readStorybookFacts()!.brokenFiles).toEqual([
      { file: 'src/Bad.stories.tsx', error, title: 'Shop/Checkout' },
    ]);

    __resetStorybookFactsForTests();
    const entries = storyEntries();
    entries[0].req.keys = () => ['./Good.stories.tsx'];
    recordWhatStartWasHanded({ storyEntries: entries }, undefined);
    expect(readStorybookFacts()!.brokenFiles).toBeUndefined();
  });
});
