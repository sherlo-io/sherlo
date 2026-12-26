import { SETUP_REQUEST_TIMEOUT_MS } from '../constants';
import runShellCommand from './runShellCommand';

/** What `expo config` prints for the project: its app config as JSON. */
export default function runExpoConfig(projectRoot: string): Promise<string> {
  return runShellCommand({
    command: 'npx expo config --json --type public',
    projectRoot,
    timeoutMs: SETUP_REQUEST_TIMEOUT_MS,
  });
}
