// The screen a scene reached is named from the app's own tree: React Navigation's container
// publishes getRootState through a context provider fiber, and the focused route is followed down
// the nested navigators. No handle from the app.
import { rememberStoryOfTheApp } from '../componentNames';
import { isOnFocusedRoute, reachedRoute } from '../reachedScreen';
import type { WalkedFiber } from '../sealedCore/seam';

function fiber(props: any, child?: WalkedFiber): WalkedFiber {
  return { type: () => null, pendingProps: props, memoizedProps: props, child };
}

function appWithState(state: unknown): WalkedFiber {
  const provider = fiber({ value: { getRootState: () => state } }, fiber({}));
  return fiber({}, fiber({ value: { unrelated: true } }, provider));
}

/** A fiber with its children under it, each linked back up to it as React links them. */
function tree(props: any, ...children: WalkedFiber[]): WalkedFiber {
  const parent = fiber(props, children[0]);
  children.forEach((child, index) => {
    child.return = parent;
    child.sibling = children[index + 1];
  });
  return parent;
}

function container(state: unknown, ...children: WalkedFiber[]): WalkedFiber {
  return tree({ value: { getRootState: () => state } }, ...children);
}

function screen(key: string, ...children: WalkedFiber[]): WalkedFiber {
  return tree({ value: { name: key.split('-')[0], key } }, ...children);
}

/** An app's own navigation container, with tabs, inside the screen of an outer one. */
function appWithContainerInContainer() {
  const onFocusedTab = fiber({});
  const onOtherTab = fiber({});
  const app = container(
    { index: 0, routes: [{ name: 'index', key: 'index-1' }] },
    screen(
      'index-1',
      container(
        {
          type: 'tab',
          index: 1,
          routes: [
            { name: 'Home', key: 'Home-2' },
            { name: 'Chat', key: 'Chat-3' },
          ],
        },
        screen('Home-2', onOtherTab),
        screen('Chat-3', onFocusedTab)
      )
    )
  );
  return { app, onFocusedTab, onOtherTab };
}

afterEach(() => rememberStoryOfTheApp(undefined));

describe('the route a scene reached is named', () => {
  it('names the focused route in every nested navigator, outermost first', () => {
    rememberStoryOfTheApp(
      appWithState({
        index: 1,
        routes: [
          { name: 'DiscoverStack' },
          {
            name: 'ChatStack',
            state: { index: 1, routes: [{ name: 'ChatList' }, { name: 'Chat' }] },
          },
        ],
      })
    );
    expect(reachedRoute()).toEqual(['ChatStack', 'Chat']);
  });

  it('the current route is read through nested stack, tab and modal navigators', () => {
    rememberStoryOfTheApp(
      appWithState({
        type: 'stack',
        index: 1,
        routes: [
          { name: 'Main' },
          {
            name: 'Modal',
            state: { type: 'tab', routes: [{ name: 'First' }, { name: 'Second' }] },
          },
        ],
      })
    );
    // A tab state with no index is on its first tab.
    expect(reachedRoute()).toEqual(['Modal', 'First']);

    // A deep link behind a modal: the screen waits in the params of a navigator not yet mounted.
    rememberStoryOfTheApp(
      appWithState({
        index: 0,
        routes: [
          { name: 'Modal', params: { screen: 'Tabs', params: { screen: 'Chat', params: {} } } },
        ],
      })
    );
    expect(reachedRoute()).toEqual(['Modal', 'Tabs', 'Chat']);
  });

  it('a scene whose ready view shows on another route is not reached', () => {
    const state = {
      index: 1,
      routes: [
        { name: 'List', key: 'List-1' },
        { name: 'Chat', key: 'Chat-2' },
      ],
    };
    const viewOn = (key: string): WalkedFiber => {
      const view = fiber({});
      container(state, screen(key, view));
      return view;
    };

    expect(isOnFocusedRoute(viewOn('Chat-2'))).toBe(true);
    expect(isOnFocusedRoute(viewOn('List-1'))).toBe(false);
    // A view outside every screen is not judged.
    expect(isOnFocusedRoute(fiber({}))).toBe(true);
  });

  it('each navigation container judges the screens drawn in it by its own state', () => {
    const { app, onFocusedTab, onOtherTab } = appWithContainerInContainer();
    rememberStoryOfTheApp(app);

    expect(isOnFocusedRoute(onFocusedTab)).toBe(true);
    expect(isOnFocusedRoute(onOtherTab)).toBe(false);
  });

  it('a container inside the focused screen names its own focused route after the outer one', () => {
    rememberStoryOfTheApp(appWithContainerInContainer().app);

    expect(reachedRoute()).toEqual(['index', 'Chat']);
  });

  it('a container in no screen, or in a screen the app left, is not named', () => {
    const inner = () => container({ routes: [{ name: 'Elsewhere', key: 'Elsewhere-9' }] });
    rememberStoryOfTheApp(
      container(
        {
          index: 1,
          routes: [
            { name: 'Left', key: 'Left-1' },
            { name: 'Here', key: 'Here-2' },
          ],
        },
        inner(),
        screen('Left-1', inner()),
        screen('Here-2')
      )
    );

    expect(reachedRoute()).toEqual(['Here']);
  });

  it('is empty for an app with no React Navigation container', () => {
    rememberStoryOfTheApp(fiber({}, fiber({ value: 3 })));
    expect(reachedRoute()).toEqual([]);
  });

  it('is empty before the app has rendered', () => {
    expect(reachedRoute()).toEqual([]);
  });

  it('is empty when the navigation state cannot be read', () => {
    rememberStoryOfTheApp(
      fiber({
        value: {
          getRootState: () => {
            throw new Error('no state');
          },
        },
      })
    );
    expect(reachedRoute()).toEqual([]);
  });
});
