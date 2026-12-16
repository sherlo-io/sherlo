import throwError from '../../../helpers/throwError';
import { renderInvalidJson } from '../../../render/initAppRefusals';

/**
 * Setup's refusal of a file of the person's own that holds no valid JSON, naming it as `shownPath`.
 * The file is at fault, not Sherlo: the refusal carries the error's words (the parser's line and
 * column), never a bug report.
 */
export function refuseInvalidJson(shownPath: string, error: unknown): never {
  return throwError(renderInvalidJson({ path: shownPath, reason: (error as Error).message }));
}

/** The JSON in a file's text, or the refusal of {@link refuseInvalidJson}. */
function parseJsonOrRefuse<Parsed>(text: string, shownPath: string): Parsed {
  try {
    return JSON.parse(text) as Parsed;
  } catch (error) {
    return refuseInvalidJson(shownPath, error);
  }
}

export default parseJsonOrRefuse;
