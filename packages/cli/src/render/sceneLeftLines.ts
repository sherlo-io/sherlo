/**
 * WHAT A SCENE LEFT BEHIND, as the lines under its ending: the requests no mock answered and the
 * fakes the app could not use first, then how many modules ran real and the errors it logged.
 *
 * Pure, like everything under ./: the scene's record in, lines out. Every ending of a scene
 * (./capturedScene) that carries this news prints it by the same function, so no ending words it
 * its own way.
 */
import chalk from 'chalk';
import { DATA_MOCKS_FILE, PUT_EACH_MOCK } from '../../../scenes/src/refusals';
import { stillRealLines, unansweredLines } from './capturedStory';
import { ruleOf } from './mockRuleLine';
import { refusalLines } from './refusalLines';
import { answerFindingLines } from './answerFindingLines';
import { findingLine } from './findingLine';
import { letThroughLines } from './letThroughLines';
import { loggedErrorLines } from './loggedErrorLines';
import { mockNotAppliedLines } from './mockNotAppliedLines';
import { partialFieldLines } from './partialFieldLines';
import type { SceneLeft } from './sceneTypes';
import type { UnansweredRequest } from './unansweredRequest';

/** A discover capture's picture: its unanswered requests are the result, so no refusal and no findings of their own. */
export function discoverLeftLines(left: SceneLeft): string[] {
  return [
    ...discoverLines(left),
    ...mockNotAppliedLines(left.mockNotApplied),
    ...letThroughLines(left.letThrough),
    ...loggedErrorsLines(left),
  ];
}

/** The ordinary picture: the refusal of the requests no mock answered, and where their mocks go. */
export function refusalLeftLines(left: SceneLeft): string[] {
  const refused = refusalLines(left.unanswered) ?? unansweredLines(left.unanswered);
  return aroundTheRequests(left, refused.length > 0 ? [...refused, '', `  ${PUT_EACH_MOCK}`] : []);
}

/** The picture under a scene that never settled: the rules to paste, then what kept the screen moving. */
export function neverSettledLeftLines(left: SceneLeft & { changing?: string[] }): string[] {
  return aroundTheRequests(left, neverSettledLines(left.unanswered, left.changing));
}

/** What a scene that never settled leaves for its requests: the rules to paste, then what kept the screen moving. */
export function neverSettledLines(
  unanswered: SceneLeft['unanswered'],
  changing: string[] | undefined
): string[] {
  return [...pasteableRuleLines(unanswered), ...movingPartHint(changing)];
}

/**
 * Every line a scene leaves except a discover capture's: what is missing first (the requests and
 * the fakes the app never used), then the count of modules that ran real, the findings and the
 * logged errors.
 */
function aroundTheRequests(left: SceneLeft, requests: string[]): string[] {
  const hasCause = Boolean(left.threw) || (left.unanswered ?? []).length > 0;
  const modulesNamed = (left.mockNotApplied ?? []).length > 0;
  return [
    ...requests,
    ...mockNotAppliedLines(left.mockNotApplied),
    ...(!hasCause || modulesNamed ? [] : stillRealLines(left.stillReal)),
    ...letThroughLines(left.letThrough),
    ...answerFindingLines(left.answerFindings),
    ...loggedErrorsLines(left),
  ];
}

/** The partial fields and the errors the app logged. */
function loggedErrorsLines({ loggedErrors }: SceneLeft): string[] {
  return [...partialFieldLines(loggedErrors), ...loggedErrorLines(loggedErrors)];
}

/**
 * Each request no mock answered as the rule that would answer it, once and in the order the app
 * asked, never as a count: the lines under a scene that never settled, whose answers may be what
 * keeps its screen changing. Nothing when no request went without a mock.
 */
function pasteableRuleLines(unanswered: SceneLeft['unanswered']): string[] {
  const rules = ruleMap(unanswered);
  if (rules.size === 0) return [];
  return [
    '',
    `${chalk.yellow('◦')}  These requests had no mock. Paste the rules into ${DATA_MOCKS_FILE} and fill in each body:`,
    ...[...rules].map(([rule, request]) => `     ${rule}${requestNote(request)}`),
  ];
}

/** What kept the screen moving, and the way to still it; nothing when the app named no part. */
function movingPartHint(changing: string[] | undefined): string[] {
  if (!changing || changing.length === 0) return [];
  return [
    '',
    `  ${changing.join(', ')} kept moving. A playing video or animation never lets a screen rest.`,
    '  Fake the module that draws it in the mocks of the scene, and a still frame stands in.',
  ];
}

/**
 * A discover capture's result: each request no mock answered as the rule that would answer it, once
 * and in the order the app asked, then the early ready view and the findings about mock answers.
 */
function discoverLines({ unanswered, readyTooEarly, answerFindings }: SceneLeft): string[] {
  const rules = ruleMap(unanswered);
  return [
    ...(rules.size === 0
      ? ['', 'No request went without a mock.']
      : [
          '',
          `${chalk.yellow('◦')}  ${rules.size} ${rules.size === 1 ? 'request' : 'requests'} had no mock. Paste ${rules.size === 1 ? 'this rule' : 'these rules'} into ${DATA_MOCKS_FILE}:`,
          ...[...rules].map(([rule, request]) => `     ${rule}${requestNote(request)}`),
          '',
          '  Paste the rules, fill in each body, then capture again without --discover.',
        ]),
    ...(readyTooEarly
      ? [
          '',
          readyTooEarly.atStep === 0
            ? '  The ready view showed before the first step of the play ran.'
            : `  The ready view showed after step ${readyTooEarly.atStep} of ${readyTooEarly.of}, before the last step of the play ran.`,
        ]
      : []),
    ...(answerFindings && answerFindings.length > 0
      ? ['', 'Mock answers the app could not use:', ...answerFindings.map(findingLine)]
      : []),
  ];
}

/** Each rule that would answer a request, once, with the first request that needs it. */
function ruleMap(unanswered: SceneLeft['unanswered']): Map<string, UnansweredRequest> {
  const rules = new Map<string, UnansweredRequest>();
  for (const request of unanswered ?? []) {
    const rule = ruleOf(request);
    if (!rules.has(rule)) rules.set(rule, request);
  }
  return rules;
}

/** What the app knows of a request's body, after the rule: its content type and masked excerpt, on one line. */
function requestNote({ contentType, bodyExcerpt }: UnansweredRequest): string {
  const parts = [
    ...(contentType ? [contentType] : []),
    ...(bodyExcerpt ? [`body ${bodyExcerpt.replace(/\s+/g, ' ')}`] : []),
  ];
  return parts.length > 0 ? chalk.dim(`  // ${parts.join(', ')}`) : '';
}
