import { addDevtoolsCommands } from './devtoolsCommands';
import start from './start';

// The packed fingerprint check (scripts/check-packed-fingerprint.js) loads this file by
// its path inside the installed package, to run the exact bundled base-fingerprint code.
export { computeBaseFingerprint } from './helpers/fingerprint';

export default () => start(addDevtoolsCommands);
