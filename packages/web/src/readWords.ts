// What is read from the page itself: the elements a target names, or the lines of the visible text.

/** One line of the screen's words, and where it is on the page. */
export interface Line {
  text: string;
  box: { x: number; y: number; width: number; height: number };
}

/** An element is named by one of the three; "lines" asks for the screen's words instead. */
export type PageAsk = { testID?: string; text?: string; label?: string } | 'lines';

/**
 * Runs inside the page, so it is whole in itself and uses nothing of this module. Both asks look
 * through open shadow roots and same-origin frames. For a target it gives the visible matches, the
 * topmost first, then the leftmost; of elements holding the same text only the innermost count.
 *
 * For "lines" it gives one line per nearest block element, in page order. An input counts by its
 * value, else its placeholder, a password never; a checkbox or a radio as "[x]", "[ ]" or "[-]".
 * The text of ::before and ::after counts, unless its CSS calls it decoration by an empty
 * alternative (`"x" / ""`).
 */
export function readPage(ask: PageAsk): HTMLElement[] | Line[] {
  const oneSpaced = (text: string): string => text.replace(/\s+/g, ' ').trim();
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
  /** Where a frame's window starts in the page's own. */
  type Corner = { x: number; y: number };
  /** The body of a visible frame of the same origin. */
  const frameIn = (
    frame: HTMLIFrameElement,
    corner: Corner
  ): { body: HTMLElement; corner: Corner } | undefined => {
    const box = frame.getBoundingClientRect();
    const body = frame.contentDocument?.body;
    if (!body || !isShown(frame) || !isReachable(frame, box)) return undefined;
    const x = corner.x + box.left + frame.clientLeft;
    return { body, corner: { x, y: corner.y + box.top + frame.clientTop } };
  };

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
    collect(document.body, { x: 0, y: 0 });
    const visible = all.filter(({ element }) => {
      if (ask.testID !== undefined) {
        if (element.dataset.testid !== ask.testID) return false;
      } else {
        const found = ask.text !== undefined ? element.innerText : nameOf(element);
        if (typeof found !== 'string' || oneSpaced(found) !== oneSpaced(ask.text ?? ask.label!)) {
          return false;
        }
      }
      const box = element.getBoundingClientRect();
      return box.width > 0 && box.height > 0 && isShown(element) && isReachable(element, box);
    });
    const around = new Set<Element>();
    if (ask.text !== undefined) {
      for (const { element } of visible) {
        for (let outer = parentOf(element); outer; outer = parentOf(outer)) around.add(outer);
      }
    }
    return visible
      .filter(({ element }) => !around.has(element))
      .map(({ element, corner }) => {
        const { left, top } = element.getBoundingClientRect();
        return { element, left: left + corner.x, top: top + corner.y };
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
    const placed = rects.map(
      ({ x, y, width, height }) => new DOMRect(x + corner.x, y + corner.y, width, height)
    );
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

  // An endless animation is read at its start, as the picture is taken: a blink hides no word.
  const endless = document
    .getAnimations()
    .filter(({ effect }) => effect?.getComputedTiming().endTime === Infinity);
  for (const animation of endless) animation.cancel();
  read(document.body, { x: 0, y: 0 });
  for (const animation of endless) animation.play();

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
