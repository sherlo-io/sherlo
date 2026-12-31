// What a command printed, drawn as the page a terminal would show. The colors and the look come from
// sherlo-brain (src/tools/epics/ansi-html.ts), which draws the same outputs in its reports.

/** Who reads the output: a person at a terminal, or an agent that is given the plain text. */
export type Reader = 'person' | 'agent';

export const TERMINAL_COLUMNS = 100;

type Style = { color?: string; bold?: true; dim?: true; italic?: true; underline?: true };
type Cell = { char: string; style: Style };

const COLORS = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

/** The style after the numbers of one color code. */
function styled(before: Style, numbers: string): Style {
  let style = { ...before };
  const codes = numbers.split(';').map(Number);
  for (let index = 0; index < codes.length; index++) {
    const code = codes[index];
    if (code === 0) style = {};
    else if (code === 1) style.bold = true;
    else if (code === 2) style.dim = true;
    else if (code === 3) style.italic = true;
    else if (code === 4) style.underline = true;
    else if (code === 22) {
      delete style.bold;
      delete style.dim;
    } else if (code === 23) delete style.italic;
    else if (code === 24) delete style.underline;
    else if (code === 39) delete style.color;
    else if (code >= 30 && code <= 37) style.color = COLORS[code - 30];
    else if (code >= 90 && code <= 97) style.color = COLORS[code - 90];
    // A color by number or by its red, green and blue: not drawn, and its numbers are no codes.
    else if (code === 38 || code === 48) index += codes[index + 1] === 5 ? 2 : 4;
  }
  return style;
}

/** A code with its numbers and letter, a link or a title, another code, a move, or text. */
const PIECES =
  /\x1b\[\??([0-9;]*)([A-Za-z])|\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-?]*[ -/]*[@-~]|\x1b[ -/]+[0-~]|\x1b.?|[\r\n\x07]|[^\x1b\r\n\x07]+/g;

/** The lines on the screen once everything is printed, every move and erasing done. */
function screenOf(output: string): Cell[][] {
  const lines: Cell[][] = [[]];
  let row = 0;
  let column = 0;
  let style: Style = {};
  const goTo = (to: number): void => {
    row = Math.max(0, to);
    while (lines.length <= row) lines.push([]);
  };
  for (const [piece, numbers, letter] of output.matchAll(PIECES)) {
    const count = Number(numbers) || 1;
    if (piece === '\n') {
      goTo(row + 1);
      column = 0;
    } else if (piece === '\r') column = 0;
    else if (letter === 'm') style = styled(style, numbers);
    else if (letter === 'A') goTo(row - count);
    else if (letter === 'B') goTo(row + count);
    else if (letter === 'C') column += count;
    else if (letter === 'D') column = Math.max(0, column - count);
    else if (letter === 'G') column = count - 1;
    else if (letter === 'H' || letter === 'f') {
      const [toRow, toColumn] = numbers.split(';').map(Number);
      goTo((toRow || 1) - 1);
      column = (toColumn || 1) - 1;
    } else if (letter === 'K') {
      if (numbers === '2') lines[row] = [];
      else if (numbers !== '1') lines[row].length = Math.min(lines[row].length, column);
    } else if (letter === 'J') {
      if (numbers === '2' || numbers === '3') for (const line of lines) line.length = 0;
      else if (numbers !== '1') {
        lines[row].length = Math.min(lines[row].length, column);
        lines.length = row + 1;
      }
    } else if (!piece.startsWith('\x1b') && piece !== '\x07') {
      const line = lines[row];
      while (line.length < column) line.push({ char: ' ', style: {} });
      for (const char of piece) line[column++] = { char, style };
    }
  }
  while (lines.length > 1 && lines[lines.length - 1].length === 0) lines.pop();
  return lines;
}

const escaped = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function lineHtml(cells: Cell[]): string {
  let html = '';
  for (let start = 0; start < cells.length;) {
    const { style } = cells[start];
    let end = start;
    while (end < cells.length && cells[end].style === style) end++;
    const text = escaped(
      cells
        .slice(start, end)
        .map(({ char }) => char)
        .join('')
    );
    const { color, ...marks } = style;
    const classes = [...(color ? [color] : []), ...Object.keys(marks)].join(' ');
    html += classes ? `<span class="${classes}">${text}</span>` : text;
    start = end;
  }
  return html;
}

/** An agent is given the codes as they are, so they are shown: `␛[2K`, and `␇` for the bell. */
const plainHtml = (line: string): string =>
  escaped(line)
    .replaceAll(
      /\x1b\[[0-9;?]*[A-Za-z]?|\x1b/g,
      (code) => `<span class="code">␛${code.slice(1)}</span>`
    )
    .replaceAll('\x07', '<span class="code">␇</span>')
    .replaceAll('\r', '<span class="code">␍</span>');

const LOOK = `
body { margin: 0; padding: 28px 32px; background: #0f1113; color: #d8ddda;
  font: 13px/1.5 ui-monospace, Menlo, 'DejaVu Sans Mono', monospace; }
.line { width: ${TERMINAL_COLUMNS}ch; min-height: 1.5em; white-space: break-spaces; word-break: break-all; }
.black { color: #8b968f } .red { color: #ff7b72 } .green { color: #7ee2a8 } .yellow { color: #e3c66b }
.blue { color: #79b8ff } .magenta { color: #d2a8ff } .cyan { color: #76d7e6 } .white { color: #f0f3f1 }
.bold { font-weight: 700 } .dim { opacity: .62 } .italic { font-style: italic }
.underline { text-decoration: underline }
.code { color: #e5a50a; background: rgba(229, 165, 10, .15); border-radius: 3px; padding: 0 1px }
`;

/** The page of what a command printed, as its reader is given it. */
export function terminalPage(output: string, reader: Reader): string {
  const lines =
    reader === 'agent'
      ? output.replace(/\n$/, '').split('\n').map(plainHtml)
      : screenOf(output).map(lineHtml);
  const body = lines.map((line) => `<div class="line">${line}</div>`).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Terminal</title><style>${LOOK}</style></head>
<body>
${body}
</body></html>
`;
}
