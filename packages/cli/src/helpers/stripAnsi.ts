/**
 * Removes ANSI escape codes from a string: colours and cursor moves (`ESC [ ... letter`, with the `?`
 * of modes such as `ESC [ ? 25 l`) and terminal links (`ESC ] 8 ; ... BEL` or `... ESC \`).
 */
function stripAnsi(str: string): string {
  return str
    .replace(/\u001b\]8;[^\u0007\u001b]*(?:\u0007|\u001b\\)/g, "") // eslint-disable-line no-control-regex
    .replace(/\u001b\[[0-9;?]*[A-Za-z]/g, ""); // eslint-disable-line no-control-regex
}

export default stripAnsi;
