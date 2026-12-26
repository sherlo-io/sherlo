/**
 * WHICH LINES OF A FAILED PACKAGE INSTALL THE SCREEN SHOWS: each manager's own error lines, read
 * from what that manager really printed, then a little context.
 *
 * installOutput.measured.json holds the real output of each manager, measured on Node 26.13.1 by
 * running its add command against a registry that refuses the connection, one that does not exist
 * (`registry.invalid`), and a range nothing was published for (`^99`). Only the home folder and the
 * project folder are renamed to the ones the pictures use.
 */
import { expect, it } from 'vitest';
import type { Agent } from 'package-manager-detector';
import { pickInstallOutput, saysVersionNotPublished } from '../installOutput';
import measured from './installOutput.measured.json';

const SHERLO = '@sherlo/react-native-storybook';
const NPM_NOT_FOUND = `request to https://registry.invalid/@sherlo%2freact-native-storybook failed, reason: getaddrinfo ENOTFOUND registry.invalid`;
const PNPM_URL = 'https://registry.invalid/@sherlo%2Freact-native-storybook';
const PNPM_RELEASES = [
  'Other releases are:',
  '* alpha: 2.0.0-alpha.1',
  'If you need the full list of all 98 published versions run',
];
const bun = (cause: string) => [
  `error: ${cause} downloading package manifest ${SHERLO}`,
  'bun add v1.4.5 (a7733435c)',
  'Resolving dependencies',
  'Resolved, downloaded and extracted [6]',
];
const numbered = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => `line ${index + from}`);
const record = (data: string) =>
  JSON.stringify({ type: 'info', name: 0, displayName: 'YN0000', indent: '', data });
const escape = String.fromCodePoint(0x1b);

const ROWS: [string, Agent, string, string[]][] = [
  [
    'npm, no such registry',
    'npm',
    measured.npmNotFound,
    [
      'npm error code ENOTFOUND',
      'npm error syscall getaddrinfo',
      'npm error errno ENOTFOUND',
      `npm error network ${NPM_NOT_FOUND}`,
      'npm error network This is a problem related to network connectivity.',
      'npm error network In most cases you are behind a proxy or have bad network settings.',
      'npm error network',
      "npm error network If you are behind a proxy, please make sure that the 'proxy' config is set properly.  See: 'npm help config'",
    ],
  ],
  [
    'pnpm 10, no such registry',
    'pnpm',
    measured.pnpm10NotFound,
    [
      `ERR_PNPM_META_FETCH_FAIL  GET ${PNPM_URL}: request to ${PNPM_URL} failed, reason: getaddrinfo ENOTFOUND registry.invalid`,
      'This error happened while installing a direct dependency of /Users/anna/acme-shop',
      `WARN  GET ${PNPM_URL} error (ENOTFOUND). Will retry in 10 seconds. 2 retries left.`,
      `WARN  GET ${PNPM_URL} error (ENOTFOUND). Will retry in 1 minute. 1 retries left.`,
    ],
  ],
  [
    'pnpm 10, not published',
    'pnpm',
    measured.pnpm10NotPublished,
    [
      `ERR_PNPM_NO_MATCHING_VERSION  No matching version found for ${SHERLO}@^99 while fetching it from https://registry.npmjs.org/`,
      'This error happened while installing a direct dependency of /Users/anna/acme-shop',
      `The latest release of ${SHERLO} is "2.0.2".`,
      ...PNPM_RELEASES.slice(0, 2),
      `${PNPM_RELEASES[2]} "$ pnpm view ${SHERLO} versions".`,
    ],
  ],
  [
    'pnpm 12, refused connection',
    'pnpm',
    measured.pnpm12Refused,
    [
      'Error: ERR_PNPM_RESOLVING_NPM_RESOLVER_NETWORK_ERROR',
      'adding a new package',
      'Failed to fetch metadata from https://127.0.0.1:9/@sherlo%2Freact-native-storybook: error sending request: client error (Connect): tcp connect error: Connection refused (os error 61)',
      'error sending request',
      'client error (Connect)',
      'tcp connect error',
      'Connection refused (os error 61)',
    ],
  ],
  [
    'pnpm 12, no such registry',
    'pnpm',
    measured.pnpm12NotFound,
    [
      'Error: ERR_PNPM_RESOLVING_NPM_RESOLVER_NETWORK_ERROR',
      'adding a new package',
      `Failed to fetch metadata from ${PNPM_URL}: error sending request: client error (Connect): dns error: error resolving DNS: failed to lookup address information: nodename nor servname provided, or not known`,
      'error sending request',
      'client error (Connect)',
      'dns error',
      'error resolving DNS',
      'failed to lookup address information: nodename nor servname provided, or not known',
    ],
  ],
  [
    'pnpm 12, not published, without the update banner',
    'pnpm',
    measured.pnpm12NotPublished,
    [
      'Error: ERR_PNPM_NO_MATCHING_VERSION',
      'adding a new package',
      `Failed to resolve dependency tree: No matching version found for ${SHERLO}@^99 while fetching it from https://registry.npmjs.org/`,
      `Failed to resolve ${SHERLO}@^99`,
      `No matching version found for ${SHERLO}@^99 while fetching it from https://registry.npmjs.org/`,
      `help: The latest release of ${SHERLO} is "2.0.2".`,
      ...PNPM_RELEASES.slice(0, 2),
      `${PNPM_RELEASES[2]} "pnpm view ${SHERLO} versions".`,
    ],
  ],
  [
    'Yarn 1, no such registry',
    'yarn',
    measured.yarn1NotFound,
    [
      'error Error: getaddrinfo ENOTFOUND registry.invalid',
      'yarn add v1.22.22',
      'info No lockfile found.',
      '[1/4] Resolving packages...',
      'info There appears to be trouble with your network connection. Retrying...',
      'at GetAddrInfoReqWrap.onlookupall [as oncomplete] (node:dns:122:26)',
    ],
  ],
  [
    'Yarn 1, not published, without the documentation link',
    'yarn',
    measured.yarn1NotPublished,
    [
      `error Couldn't find any versions for "${SHERLO}" that matches "^99"`,
      'yarn add v1.22.22',
      'info No lockfile found.',
      '[1/4] Resolving packages...',
    ],
  ],
  [
    'Yarn 4, refused connection, no stack',
    'yarn@berry',
    measured.yarn4Refused,
    [
      'YN0001: Error [ERR_SOCKET_CLOSED_BEFORE_CONNECTION]: Socket closed before the connection was established',
    ],
  ],
  [
    'Yarn 4, not published',
    'yarn@berry',
    measured.yarn4NotPublished,
    [`YN0082: ${SHERLO}@npm:^99: No candidates found`],
  ],
  [
    'Yarn 4, step frames',
    'yarn@berry',
    [
      record('┌ Resolution step'),
      record('└ Completed in 0s 245ms'),
      measured.yarn4NotPublished,
    ].join('\n'),
    [`YN0082: ${SHERLO}@npm:^99: No candidates found`],
  ],
  ['Bun, refused connection', 'bun', measured.bunRefused, bun('ConnectionRefused')],
  ['Bun, no such registry', 'bun', measured.bunNotFound, bun('DNSResolveFailed')],
  [
    'Bun, not published',
    'bun',
    measured.bunNotPublished,
    [
      `error: No version matching "^99" found for specifier "${SHERLO}" (but package exists)`,
      `error: ${SHERLO}@^99 failed to resolve`,
      'bun add v1.4.5 (a7733435c)',
      'Resolving dependencies',
      'Resolved, downloaded and extracted [2]',
    ],
  ],
  [
    'nothing marked as an error: the last 20 lines',
    'npm',
    numbered(1, 25).join('\n'),
    numbered(6, 20),
  ],
  [
    'a redrawn line, with colours',
    'npm',
    `fetching 1/3\rfetching 3/3\n${escape}[31mnpm error code E404${escape}[39m`,
    ['npm error code E404', 'fetching 3/3'],
  ],
  [
    'Windows line endings',
    'npm',
    'npm error code E404\r\nnpm error 404 Not Found\r\n',
    ['npm error code E404', 'npm error 404 Not Found'],
  ],
];

it('real install outputs are read per package manager', () => {
  for (const [name, tool, output, lines] of ROWS) {
    expect.soft(pickInstallOutput({ tool, output }).lines, name).toEqual(lines);
  }

  // npm keeps its own log, which the screen names.
  expect(pickInstallOutput({ tool: 'npm', output: measured.npmNotFound }).toolLogFiles).toEqual([
    '/Users/anna/.npm/_logs/2026-11-27T17_14_55_680Z-debug-0.log',
  ]);
  // Of 20 error lines the first 15 show, the bare `npm error` line among them.
  const { lines } = pickInstallOutput({ tool: 'npm', output: measured.npmRefused });
  expect(lines).toHaveLength(15);
  expect(lines.every((line) => line.startsWith('npm error'))).toBe(true);
  expect(lines[3]).toBe(
    'npm error FetchError: request to https://127.0.0.1:9/@sherlo%2freact-native-storybook failed, reason: connect ECONNREFUSED 127.0.0.1:9'
  );
});

it('Sherlo is called unpublished only when the error names it', () => {
  const says = (tool: Agent, output: string) =>
    saysVersionNotPublished({ tool, output, packageName: SHERLO });
  const notPublished: [Agent, string][] = [
    ['npm', measured.npmNotPublished],
    ['yarn', measured.yarn1NotPublished],
    ['yarn@berry', measured.yarn4NotPublished],
    ['pnpm', measured.pnpm10NotPublished],
    ['pnpm', measured.pnpm12NotPublished],
    ['bun', measured.bunNotPublished],
  ];
  for (const [tool, output] of notPublished) {
    expect.soft(says(tool, output), tool).toBe(true);
    // Another dependency of the project with no matching version is an install that failed.
    const anotherPackage = output.replaceAll(SHERLO, 'react-native-reanimated');
    expect.soft(says(tool, anotherPackage), tool).toBe(false);
  }

  const unreachable: [Agent, string][] = [
    ['npm', measured.npmNotFound],
    ['pnpm', measured.pnpm10NotFound],
    ['pnpm', measured.pnpm12NotFound],
    ['yarn', measured.yarn1NotFound],
    ['yarn@berry', measured.yarn4Refused],
    ['bun', measured.bunNotFound],
  ];
  for (const [tool, output] of unreachable) {
    expect.soft(says(tool, output), tool).toBe(false);
  }
});
