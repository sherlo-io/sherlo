import path from "path";
import { getCwd, readMetroConfigState } from "../../../seams";
import { throwError } from "../../../helpers";
import metroConfigUnreadableRefusal from "../metroConfig/metroConfigUnreadableRefusal";

/**
 * Refuses, before the login, the one Metro config the Metro step could not wire: a shape setup
 * cannot read. A missing config or one without withStorybook is no refusal - the Metro step writes
 * or wraps it.
 */
async function refuseUnreadableMetroConfig(): Promise<void> {
  const state = readMetroConfigState();

  if (state.unreadable) {
    throwError(
      metroConfigUnreadableRefusal({
        path: path.relative(getCwd(), state.path),
        content: state.content,
      }),
    );
  }
}

export default refuseUnreadableMetroConfig;
