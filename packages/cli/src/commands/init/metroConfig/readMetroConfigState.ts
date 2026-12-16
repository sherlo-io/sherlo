import fs from 'fs';
import getMetroConfigPath from './getMetroConfigPath';
import readMetroConfigCode, { type MetroConfigCode } from './readMetroConfigCode';
import { rewriteMetroConfig } from './writeMetroConfigUpdate';

interface MetroConfigState {
  path: string | null;
  content: string | null;
  /** What the config says, read from its parsed code. Null with no config, or one that does not parse. */
  code: MetroConfigCode | null;
  /** Read from the parsed code: a comment naming Sherlo's package is not a wiring. */
  alreadyWrapped: boolean;
  /** A config setup cannot wire, so the Metro step would leave it untouched. False with no config. */
  unreadable: boolean;
}

/** THE ONE READ OF THE METRO CONFIG: every step of setup asks it what the file says. */
export function readMetroConfigStateSync(): MetroConfigState {
  const configPath = getMetroConfigPath();

  if (!configPath) {
    return { path: null, content: null, code: null, alreadyWrapped: false, unreadable: false };
  }

  const content = fs.readFileSync(configPath, 'utf-8');
  const code = readMetroConfigCode(content);

  return {
    path: configPath,
    content,
    code,
    alreadyWrapped: code?.wiredForSherlo ?? false,
    unreadable: rewriteMetroConfig(content) === null,
  };
}

async function readMetroConfigState(): Promise<MetroConfigState> {
  return readMetroConfigStateSync();
}

export default readMetroConfigState;
