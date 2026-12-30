import { throwError } from '../../helpers';

/**
 * End the command on the first of these that was passed: what speaks of an app, its build or its
 * devices has nothing to say about a run in a browser. Each value stands under its name as the
 * refusal prints it; undefined and false are not passed.
 */
function refuseInBrowser(values: Record<string, unknown>): void {
  const refused = Object.keys(values).find(
    (name) => values[name] !== undefined && values[name] !== false
  );

  if (refused) throwError({ message: `${refused} does not apply to a run in a browser.` });
}

export default refuseInBrowser;
