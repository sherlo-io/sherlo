// Everything a scene may notice of the platform it runs on. What is not here is the same on all.

export type Platform = 'mobile' | 'web';

export interface PlatformDifference extends Record<Platform, string> {
  why: string;
}

/** How long a long press holds. */
export const LONG_PRESS_MS: Record<Platform, number> = { mobile: 800, web: 600 };

const differences = {
  'no ready': {
    mobile:
      'a scene that names nothing to wait for is refused in .sherlo/scenes, and in a file elsewhere drawn once its screen holds still',
    web: 'a scene that names nothing to wait for is refused',
    why: 'phone apps had scene files elsewhere before .sherlo/scenes, and a phone checks that its pixels hold still before every picture',
  },
  'hold time': {
    mobile: `a long press holds ${LONG_PRESS_MS.mobile} ms`,
    web: `a long press holds ${LONG_PRESS_MS.web} ms`,
    why: 'both pass the 500 ms of a long press; a finger lands later than a mouse button',
  },
  'off screen': {
    mobile:
      'a view off screen fails its step when the 5 s run out, one under the system bars at once',
    web: 'a view off screen is scrolled into view',
    why: 'a page scrolls to any element by itself; on a phone only a swipe does',
  },
  'pop-ups': {
    mobile:
      'a tap or long press by text or label that finds no view in the app presses a system pop-up',
    web: 'a tap or long press finds views of the page alone',
    why: 'a phone draws its pop-ups outside the app, as one that asks for a permission',
  },
  links: {
    mobile: 'open takes a link with a scheme, as "app://chat/1"',
    web: 'open takes a path on the site, as "/chat/1"',
    why: 'a phone opens an app by its scheme; a page is an address on one site',
  },
  'own error': {
    mobile: 'an error the app itself throws ends the scene at once',
    web: 'an error the page itself throws ends the scene only once a step or its ready fails',
    why: 'an error takes the screen of an app away; a page goes on after one, and is drawn',
  },
  'scene time': {
    mobile: 'the time a whole scene may take is set by the phone SDK',
    web: 'the time a whole scene may take is set by the web runner',
    why: 'an app boots for a scene; a page loads in a moment',
  },
} satisfies Record<string, PlatformDifference>;

export type DifferenceName = keyof typeof differences;

export const PLATFORM_DIFFERENCES: Record<DifferenceName, PlatformDifference> = differences;
