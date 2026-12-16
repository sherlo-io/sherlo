import path from 'path';
import getCwd from '../../../helpers/getCwd';
import throwError from '../../../helpers/throwError';
import metroConfigUnreadableRefusal from '../metroConfig/metroConfigUnreadableRefusal';
import { readMetroConfigStateSync } from '../metroConfig/readMetroConfigState';

/**
 * Refuses, before the login, the one Metro config the Metro step could not wire: a shape setup
 * cannot read. A missing config or one without withStorybook is no refusal - the Metro step writes
 * or wraps it.
 */
async function refuseUnreadableMetroConfig(): Promise<void> {
  const state = readMetroConfigStateSync();

  if (state.path !== null && state.content !== null && state.unreadable) {
    throwError(
      metroConfigUnreadableRefusal({
        path: path.relative(getCwd(), state.path),
        content: state.content,
      })
    );
  }
}

export default refuseUnreadableMetroConfig;
