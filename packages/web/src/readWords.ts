// What is read from the page itself: the elements a name matches, or the lines of the visible text.
import type { ViewName } from './builtIn/scenes/names.js';
import type { ReadyState } from './builtIn/scenes/screen.js';
import type { Corner, PageWalk } from './pageWalk.js';

/** One line of the screen's words, and where it is on the page. */
export interface Line {
  text: string;
  box: { x: number; y: number; width: number; height: number };
}

/** The elements a name matches, whether each name shows, or the screen's words. */
export type PageAsk = { view: ViewName } | { states: ViewName[] } | 'lines';

/**
 * Runs inside the page (see `inPage`), so it uses nothing of this module. Every ask looks through
 * open shadow roots and same-origin frames. For a view it gives the visible matches, the topmost
 * first, then the leftmost; of elements holding the same text only the innermost count. For states
 * it says of each name whether it is drawn, there but hidden, or absent.
 *
 * For "lines" it gives one line per nearest block element, in page order. An input counts by its
 * value, else its placeholder, a password never; a checkbox or a radio as "[x]", "[ ]" or "[-]".
 * The text of ::before and ::after counts, unless its CSS calls it decoration by an empty
 * alternative (`"x" / ""`).
 */
export function readPage(
  walk: PageWalk,
  ask: PageAsk,
  matched: (text: string) => string
): HTMLElement[] | ReadyState[] | Line[] {
  const oneSpaced = (text: string): string => text.replace(/\s+/g, ' ').trim();
  const { styleOf, parentOf, boxedOf, isShown, isReachable, nodesIn, frameIn } = walk;
  const { pageCorner, placedAt } = walk;

  if (ask !== 'lines') {
    const nameOf = (element: HTMLElement): string | null | undefined => {
      const labelledBy = element.getAttribute('aria-labelledby');
      return (
        element.getAttribute('aria-label') ??
        element.getAttribute('alt') ??
        (labelledBy
          ? (element.getRootNode() as Document | ShadowRoot).getElementById(labelledBy)?.innerText
          : (element as HTMLInputElement).labels?.[0]?.innerText)
      );
    };
    const all: { element: HTMLElement; corner: Corner }[] = [];
    const collect = (parent: Element, corner: Corner): void => {
      for (const node of nodesIn(parent)) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        const element = node as HTMLElement;
        all.push({ element, corner });
        const inner =
          element.localName === 'iframe' && frameIn(element as HTMLIFrameElement, corner);
        if (inner) collect(inner.body, inner.corner);
        else collect(element, corner);
      }
    };
    collect(document.body, pageCorner);
    const named = ({ by, name }: ViewName): typeof all => {
      // Written `data-testid` or `data-test-id`.
      if (by === 'testID') {
        return all.filter(({ element: { dataset } }) =>
          [dataset.testid, dataset.testId].includes(name)
        );
      }
      const wanted = matched(name);
      return all.filter(({ element }) => {
        const found = by === 'text' ? element.innerText : nameOf(element);
        return typeof found === 'string' && matched(found) === wanted;
      });
    };
    const isVisible = ({ element }: { element: HTMLElement }): boolean => {
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && isShown(element) && isReachable(element, box);
    };
    if ('states' in ask) {
      return ask.states.map((name) => {
        const matches = named(name);
        if (matches.some(isVisible)) return 'drawn';
        return matches.length > 0 ? 'hidden' : 'absent';
      });
    }
    const visible = named(ask.view).filter(isVisible);
    const around = new Set<Element>();
    if (ask.view.by === 'text') {
      for (const { element } of visible) {
        for (let outer = parentOf(element); outer; outer = parentOf(outer)) around.add(outer);
      }
    }
    return visible
      .filter(({ element }) => !around.has(element))
      .map(({ element, corner }) => {
        const { left, top } = placedAt(element.getBoundingClientRect(), corner);
        return { element, left, top };
      })
      .sort((a, b) => a.top - b.top || a.left - b.left)
      .map(({ element }) => element);
  }

  const blockOf = (element: Element): Element => {
    const parent = parentOf(element);
    return parent && /^(inline|contents)/.test(styleOf(element).display)
      ? blockOf(parent)
      : element;
  };
  const lines: { block: Element; text: string; rects: DOMRect[] }[] = [];
  const add = (element: Element, text: string, rects: DOMRect[], corner: Corner): void => {
    const block = blockOf(element);
    const placed = rects.map((rect) => placedAt(rect, corner));
    const last = lines.at(-1);
    if (last?.block === block) {
      last.text += text;
      last.rects.push(...placed);
    } else {
      lines.push({ block, text, rects: placed });
    }
  };

  const addText = (node: Text, corner: Corner): void => {
    const parent = parentOf(node)!;
    // The browser calls closed details shown, and gives their folded text a box.
    if (!isShown(parent) || parent.matches('details:not([open])')) return;
    const range = node.ownerDocument.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()];
    if (node.data.trim() === '' || rects.some((rect) => isReachable(parent, rect))) {
      add(parent, node.data, rects, corner);
    }
  };

  /** The strings of a CSS `content`; its pictures, counters and quote marks are not read. */
  const textOfContent = (content: string): string => {
    const tokens = /"((?:[^"\\]|\\.)*)"|[\w-]+\((?:"(?:[^"\\]|\\.)*"|[^")])*\)|\//g;
    let drawn = '';
    let alternative: string | undefined;
    for (const [token, quoted = ''] of content.matchAll(tokens)) {
      if (token === '/') alternative = '';
      else if (alternative === undefined) drawn += quoted;
      else alternative += quoted;
    }
    if (alternative === '') return '';
    return drawn.replace(
      /\\([0-9a-f]{1,6}) ?|\\(.)/gi,
      (_, code: string | undefined, plain: string) =>
        code ? String.fromCodePoint(parseInt(code, 16)) : plain
    );
  };
  const addGenerated = (element: Element, part: '::before' | '::after', corner: Corner): void => {
    const style = getComputedStyle(element, part);
    const text = textOfContent(style.content);
    if (text.trim() === '' || style.display === 'none') return;
    if (style.visibility !== 'visible' || Number(style.opacity) === 0 || !isShown(element)) return;
    // The browser tells no box of the part itself.
    const box = boxedOf(element).getBoundingClientRect();
    if (!isReachable(element, box)) return;
    add(element, style.display === 'inline' ? text : ` ${text} `, [box], corner);
  };

  type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
  // Told by name, not by class: a frame has classes of its own.
  const isField = (element: Element): element is Field =>
    /^(input|textarea|select)$/.test(element.localName);
  const shownBy = (field: Field): string => {
    if (field.localName === 'select') {
      const { selectedOptions } = field as HTMLSelectElement;
      return [...selectedOptions].map((option) => option.text).join(' ');
    }
    const { type, value, placeholder, checked, indeterminate } = field as HTMLInputElement;
    if (type !== 'checkbox' && type !== 'radio') return value || placeholder;
    if (type === 'checkbox' && indeterminate) return '[-]';
    return checked ? '[x]' : '[ ]';
  };

  const read = (node: Node, corner: Corner): void => {
    if (node.nodeType === Node.TEXT_NODE) return addText(node as Text, corner);
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as Element;
    if (element.localName === 'br') return add(parentOf(element)!, ' ', [], corner);
    if (element.localName === 'iframe') {
      const inner = frameIn(element as HTMLIFrameElement, corner);
      return inner && read(inner.body, inner.corner);
    }
    if (isField(element)) {
      const box = element.getBoundingClientRect();
      if (!isShown(element) || !isReachable(element, box)) return;
      if (['password', 'hidden'].includes(element.type)) return;
      return add(element, ` ${shownBy(element)} `, [box], corner);
    }
    addGenerated(element, '::before', corner);
    for (const inner of nodesIn(element)) read(inner, corner);
    addGenerated(element, '::after', corner);
  };

  // So a blink hides no word.
  walk.asPictured(() => read(document.body, pageCorner));

  return lines.flatMap(({ text, rects }) => {
    if (oneSpaced(text) === '' || rects.length === 0) return [];
    const left = Math.min(...rects.map((rect) => rect.left));
    const top = Math.min(...rects.map((rect) => rect.top));
    const box = {
      x: Math.round(left + window.scrollX),
      y: Math.round(top + window.scrollY),
      width: Math.round(Math.max(...rects.map((rect) => rect.right)) - left),
      height: Math.round(Math.max(...rects.map((rect) => rect.bottom)) - top),
    };
    return [{ text: oneSpaced(text), box }];
  });
}
