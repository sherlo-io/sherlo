import { describe, expect, it } from 'vitest';
import { terminalPage, type Reader } from '../terminalPage.js';

/** The lines of the page, as its reader is given them. */
const linesOf = (output: string, reader: Reader): string[] =>
  [...terminalPage(output, reader).matchAll(/<div class="line">(.*?)<\/div>/g)].map(
    ([, line]) => line
  );

describe('the page of what a command printed', () => {
  it.each([
    [
      'a color and a bold word',
      '\x1b[32mok\x1b[39m \x1b[1mdone\x1b[22m\n',
      ['<span class="green">ok</span> <span class="bold">done</span>'],
    ],
    ['a line written over', 'Waiting 1s\r\x1b[2KDone\n', ['Done']],
    ['a line above written over', 'one\ntwo\n\x1b[2A\x1b[2KONE\n', ['ONE', 'two']],
    ['the screen below erased', 'one\ntwo\n\x1b[2A\x1b[Jnew\n', ['new']],
    ['the screen cleared from its top', 'one\ntwo\n\x1b[1;1H\x1b[0Jnew\n', ['new']],
    ['the whole screen cleared', 'one\ntwo\n\x1b[2J\x1b[Hnew\n', ['new']],
    ['a place on the screen', 'one\ntwo\n\x1b[2;3HX\n', ['one', 'twX']],
    ['codes that draw nothing', '\x1b(B\x1b[38:2::255:0:0m\x1b[>4;1mplain\n', ['plain']],
    ['a shorter text over a longer one', 'abcdef\rxy\n', ['xycdef']],
    [
      'a link and a bell, which show nothing',
      '\x1b]8;;https://a.test\x07a\x1b]8;;\x07\x07\n',
      ['a'],
    ],
    ['a color by its number', '\x1b[38;5;32mplain\x1b[0m\n', ['plain']],
    ['signs of a page', '<b> & c\n', ['&lt;b&gt; &amp; c']],
  ])('is drawn for a person as the terminal leaves it: %s', (_what, output, lines) => {
    expect(linesOf(output, 'person')).toEqual(lines);
  });

  it('is shown to an agent as it is given, every code in sight', () => {
    expect(linesOf('Waiting\r\x1b[2K<ok>\x07\n\nend\n', 'agent')).toEqual([
      'Waiting<span class="code">␍</span><span class="code">␛[2K</span>&lt;ok&gt;<span class="code">␇</span>',
      '',
      'end',
    ]);
  });
});
