// How a page is walked as it is drawn: what its words (readWords.ts) and its tree (readTree.ts)
// are both read with.
import { asMatched } from './builtIn/scenes/names.js';

/** Where a frame's window starts in the page's own, and how large one of its pixels is there. */
export type Corner = { x: number; y: number; scaleX: number; scaleY: number };

export type PageWalk = ReturnType<typeof pageWalk>;

/**
 * The text of a call that runs `read` in the page, for `evaluate`. A function goes into the page as
 * its own text, without what it uses around it: so `read` is given the walk, what is asked and how
 * names are matched, and all three functions are whole in themselves.
 */
export const inPage = <Ask>(
  read: (walk: PageWalk, ask: Ask, matched: typeof asMatched) => unknown,
  ask: Ask
): string => `(${read})((${pageWalk})(), ${JSON.stringify(ask)}, ${asMatched})`;

/** Runs inside the page: see `inPage`. */
export function pageWalk() {
  const styleOf = (element: Element): CSSStyleDeclaration => getComputedStyle(element);
  /** The parent as the page is drawn: a slotted node is in its slot, a shadow root in its host. */
  const parentOf = (node: Element | Text): Element | null =>
    node.assignedSlot ?? node.parentElement ?? (node.parentNode as ShadowRoot | null)?.host ?? null;
  const boxedOf = (element: Element): Element => {
    const parent = parentOf(element);
    return parent && styleOf(element).display === 'contents' ? boxedOf(parent) : element;
  };
  const isShown = (element: Element): boolean =>
    boxedOf(element).checkVisibility({ checkVisibilityCSS: true, checkOpacity: true });

  const isOutside = (start: number, end: number, from: number, to: number): boolean =>
    (start < from && end <= from) || start >= to;
  /** Whether a reader can bring the box into view: it is on the page, or a list scrolls to it. */
  const isReachable = (element: Element, rect: DOMRect): boolean => {
    const { scrollingElement, documentElement, defaultView } = element.ownerDocument;
    const page = scrollingElement ?? documentElement;
    const { scrollX, scrollY } = defaultView!;
    if (
      !isOutside(rect.left + scrollX, rect.right + scrollX, 0, page.scrollWidth) &&
      !isOutside(rect.top + scrollY, rect.bottom + scrollY, 0, page.scrollHeight)
    ) {
      return true;
    }
    for (let list: Element | null = element; list; list = parentOf(list)) {
      if (!/auto|scroll/.test(styleOf(list).overflow)) continue;
      const box = list.getBoundingClientRect();
      const x = list.scrollLeft - box.left - list.clientLeft;
      const y = list.scrollTop - box.top - list.clientTop;
      // A list laid out in reverse scrolls below zero.
      const fromX = list.clientWidth - list.scrollWidth;
      const fromY = list.clientHeight - list.scrollHeight;
      if (
        !isOutside(rect.left + x, rect.right + x, fromX, list.scrollWidth) &&
        !isOutside(rect.top + y, rect.bottom + y, fromY, list.scrollHeight)
      ) {
        const around = parentOf(list);
        return around !== null && isReachable(around, box);
      }
    }
    return false;
  };

  /** What an element holds as the page is drawn. */
  const nodesIn = (element: Element): Iterable<Node> => {
    if (element.shadowRoot) return element.shadowRoot.childNodes;
    const slotted =
      element.localName === 'slot' ? (element as HTMLSlotElement).assignedNodes() : [];
    return slotted.length > 0 ? slotted : element.childNodes;
  };

  const pageCorner: Corner = { x: 0, y: 0, scaleX: 1, scaleY: 1 };
  /** A box of a frame's window, in the page's own. */
  const placedAt = ({ x, y, width, height }: DOMRect, corner: Corner): DOMRect =>
    new DOMRect(
      corner.x + x * corner.scaleX,
      corner.y + y * corner.scaleY,
      width * corner.scaleX,
      height * corner.scaleY
    );
  /** How much larger an element is drawn, in this box, than laid out: only a box is transformed. */
  const stretchOf = (element: Element, drawn: DOMRect): { x: number; y: number } => {
    const {
      // A svg has no offset sizes.
      offsetWidth = element.clientWidth + 2 * element.clientLeft,
      offsetHeight = element.clientHeight + 2 * element.clientTop,
    } = element as HTMLElement;
    // The laid out size is told in whole pixels.
    const ratio = (size: number, laidOut: number): number =>
      Math.abs(size - laidOut) < 1 ? 1 : size / laidOut;
    return { x: ratio(drawn.width, offsetWidth), y: ratio(drawn.height, offsetHeight) };
  };
  /** The body of a visible frame of the same origin. */
  const frameIn = (
    frame: HTMLIFrameElement,
    corner: Corner
  ): { body: HTMLElement; corner: Corner } | undefined => {
    const box = frame.getBoundingClientRect();
    const body = frame.contentDocument?.body;
    if (!body || !isShown(frame) || !isReachable(frame, box)) return undefined;
    const drawn = placedAt(box, corner);
    const { x: scaleX, y: scaleY } = stretchOf(frame, drawn);
    const { paddingLeft, paddingTop } = styleOf(frame);
    const x = drawn.x + (frame.clientLeft + parseFloat(paddingLeft)) * scaleX;
    const y = drawn.y + (frame.clientTop + parseFloat(paddingTop)) * scaleY;
    return { body, corner: { x, y, scaleX, scaleY } };
  };

  /** The root with every open shadow root and same-origin frame in it. */
  const rootsIn = (root: Document | ShadowRoot): (Document | ShadowRoot)[] => [
    root,
    ...[...root.querySelectorAll('*')].flatMap((element) => {
      const inner = element.shadowRoot ?? (element as HTMLIFrameElement).contentDocument;
      return inner ? rootsIn(inner) : [];
    }),
  ];
  /** Reads with every endless animation at its start, as the picture is taken. */
  const asPictured = <Value>(read: () => Value): Value => {
    const endless = rootsIn(document)
      .flatMap((root) => root.getAnimations())
      .filter(({ effect }) => effect?.getComputedTiming().endTime === Infinity);
    for (const animation of endless) animation.cancel();
    try {
      return read();
    } finally {
      for (const animation of endless) animation.play();
    }
  };

  return {
    ...{ styleOf, parentOf, boxedOf, isShown, isReachable, nodesIn, frameIn, asPictured },
    ...{ pageCorner, placedAt, stretchOf },
  };
}
