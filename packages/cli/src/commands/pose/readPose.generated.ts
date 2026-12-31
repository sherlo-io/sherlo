// GENERATED from the seam types in packages/cli/src/seams by `yarn generate:pose-contract` - do not edit.
/**
 * THE SHAPE HALF OF THE POSE READER - required fields, unknown keys, wrong types, every problem
 * named in one message.
 *
 * ./readPose calls this first and then adds the checks a type cannot state: which commands bundle,
 * which act on the machine, which platform names a map may use, and what counts as an instant. The
 * wording of every refusal is by hand in ./poseProblems; only the walk below is written by a
 * program - `packages/cli/scripts/generate-pose-contract.ts`, from `src/seams/commandPose.ts`.
 *
 * Nothing here throws: a check appends its sentence and the walk carries on, so a hand-written
 * pose with four mistakes in it is refused once, naming all four.
 */
import {
  asArray,
  asObject,
  at,
  atIndex,
  atKey,
  expectBoolean,
  expectLiteral,
  expectNumber,
  expectOneOf,
  expectString,
  expectStringArray,
  isPlainObject,
  reportUnknownFields,
  reportUnknownName,
  reportWrongShape,
} from './poseProblems';

/** Read the shape of a whole pose, appending one sentence per problem found. */
export function readPoseShape(document: unknown, problems: string[]): void {
  readCommandPose(document, '', problems);
}

/** The shape of a `CommandPose`, as `contracts/pose.contract.ts` publishes it. */
function readCommandPose(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectLiteral(object1.pose, 1, at(path, 'pose'), problems);
    expectStringArray(object1.argv, at(path, 'argv'), problems);
    readPosedFiles(object1.files, at(path, 'files'), problems);
    if ('workingFolder' in object1) {
      expectString(object1.workingFolder, at(path, 'workingFolder'), problems);
    }
    const where2 = at(path, 'env');
    const map3 = asObject(object1.env, where2, problems);
    if (map3) {
      for (const key4 of Object.keys(map3)) {
        expectString(map3[key4], atKey(where2, key4), problems);
      }
    }
    readPosedGit(object1.git, at(path, 'git'), problems);
    const where5 = at(path, 'bundles');
    const map6 = asObject(object1.bundles, where5, problems);
    if (map6) {
      for (const key7 of Object.keys(map6)) {
        readPosedBundle(map6[key7], atKey(where5, key7), problems);
      }
    }
    const where8 = at(path, 'api');
    const list9 = asArray(object1.api, where8, problems);
    if (list9) {
      list9.forEach((entry10, index11) => {
        readScriptedCall(entry10, atIndex(where8, index11), problems);
      });
    }
    const where12 = at(path, 'masks');
    const map13 = asObject(object1.masks, where12, problems);
    if (map13) {
      for (const key14 of Object.keys(map13)) {
        expectString(map13[key14], atKey(where12, key14), problems);
      }
    }
    if ('push' in object1) {
      readPosedPush(object1.push, at(path, 'push'), problems);
    }
    if ('appBuild' in object1) {
      readPosedAppBuild(object1.appBuild, at(path, 'appBuild'), problems);
    }
    if ('clock' in object1) {
      expectStringArray(object1.clock, at(path, 'clock'), problems);
    }
    if ('workstation' in object1) {
      readPosedWorkstation(object1.workstation, at(path, 'workstation'), problems);
    }
    if ('letterbox' in object1) {
      readPosedLetterbox(object1.letterbox, at(path, 'letterbox'), problems);
    }
    if ('capture' in object1) {
      readPosedCapture(object1.capture, at(path, 'capture'), problems);
    }
    if ('coverage' in object1) {
      readPosedCoverage(object1.coverage, at(path, 'coverage'), problems);
    }
    if ('browser' in object1) {
      readPosedBrowser(object1.browser, at(path, 'browser'), problems);
    }
    if ('localServer' in object1) {
      readPosedLocalServer(object1.localServer, at(path, 'localServer'), problems);
    }
    if ('logins' in object1) {
      readPosedLogins(object1.logins, at(path, 'logins'), problems);
    }
    if ('stopsWhileWaiting' in object1) {
      expectLiteral(object1.stopsWhileWaiting, true, at(path, 'stopsWhileWaiting'), problems);
    }
    reportUnknownFields(
      object1,
      [
        'pose',
        'argv',
        'files',
        'workingFolder',
        'env',
        'git',
        'bundles',
        'api',
        'masks',
        'push',
        'appBuild',
        'clock',
        'workstation',
        'letterbox',
        'capture',
        'coverage',
        'browser',
        'localServer',
        'logins',
        'stopsWhileWaiting',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `PosedFiles`, as `contracts/pose.contract.ts` publishes it. */
function readPosedFiles(value: unknown, path: string, problems: string[]): void {
  const map1 = asObject(value, path, problems);
  if (map1) {
    for (const key2 of Object.keys(map1)) {
      const oneOf3 = map1[key2];
      const where4 = atKey(path, key2);
      if (typeof oneOf3 === 'string') {
        // the value is one of these
      } else if (isPlainObject(oneOf3)) {
        asObject(oneOf3, where4, problems);
      } else {
        reportWrongShape(oneOf3, 'a string or an object', where4, problems);
      }
    }
  }
}

/** The shape of a `PosedGit`, as `contracts/pose.contract.ts` publishes it. */
function readPosedGit(value: unknown, path: string, problems: string[]): void {
  const oneOf1 = value;
  if (oneOf1 === 'none' || oneOf1 === 'unavailable') {
    // the value is one of these
  } else if (isPlainObject(oneOf1)) {
    const object2 = asObject(oneOf1, path, problems);
    if (object2) {
      expectString(object2.branch, at(path, 'branch'), problems);
      expectString(object2.commit, at(path, 'commit'), problems);
      expectBoolean(object2.dirty, at(path, 'dirty'), problems);
      if ('historyFetchRefused' in object2) {
        expectString(object2.historyFetchRefused, at(path, 'historyFetchRefused'), problems);
      }
      if ('remotes' in object2) {
        expectStringArray(object2.remotes, at(path, 'remotes'), problems);
      }
      if ('gone' in object2) {
        const where3 = at(path, 'gone');
        const list4 = asArray(object2.gone, where3, problems);
        if (list4) {
          list4.forEach((entry5, index6) => {
            const where7 = atIndex(where3, index6);
            const object8 = asObject(entry5, where7, problems);
            if (object8) {
              expectString(object8.folder, at(where7, 'folder'), problems);
              const oneOf9 = object8.deletedIn;
              const where10 = at(where7, 'deletedIn');
              if (typeof oneOf9 === 'string' || oneOf9 === null) {
                // the value is one of these
              } else {
                reportWrongShape(oneOf9, 'a string or `null`', where10, problems);
              }
              reportUnknownFields(object8, ['folder', 'deletedIn'], where7, problems);
            }
          });
        }
      }
      reportUnknownFields(
        object2,
        ['branch', 'commit', 'dirty', 'historyFetchRefused', 'remotes', 'gone'],
        path,
        problems
      );
    }
  } else {
    reportWrongShape(
      oneOf1,
      '`"none"`, `"unavailable"` or `{ branch: string; commit: string; dirty: boolean; historyFetchRefused?: string; remotes?: string[]; gone?: Array<{ folder: string; deletedIn: string | null }> }`',
      path,
      problems
    );
  }
}

/** The shape of a `PosedBundle`, as `contracts/pose.contract.ts` publishes it. */
function readPosedBundle(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.bundlePath, at(path, 'bundlePath'), problems);
    expectNumber(object1.bundleSizeMb, at(path, 'bundleSizeMb'), problems);
    expectOneOf(
      object1.bundleFormat,
      ['plain-js', 'hermes-bytecode'],
      at(path, 'bundleFormat'),
      problems
    );
    expectOneOf(object1.bundler, ['expo', 'metro'], at(path, 'bundler'), problems);
    expectStringArray(object1.assets, at(path, 'assets'), problems);
    const oneOf2 = object1.storyClosureKeys;
    const where3 = at(path, 'storyClosureKeys');
    if (oneOf2 === null) {
      // the value is one of these
    } else if (Array.isArray(oneOf2)) {
      expectStringArray(oneOf2, where3, problems);
    } else {
      reportWrongShape(oneOf2, 'an array of strings or `null`', where3, problems);
    }
    if ('storyTitles' in object1) {
      const where4 = at(path, 'storyTitles');
      const map5 = asObject(object1.storyTitles, where4, problems);
      if (map5) {
        for (const key6 of Object.keys(map5)) {
          expectString(map5[key6], atKey(where4, key6), problems);
        }
      }
    }
    if ('storyCounts' in object1) {
      const where7 = at(path, 'storyCounts');
      const map8 = asObject(object1.storyCounts, where7, problems);
      if (map8) {
        for (const key9 of Object.keys(map8)) {
          expectNumber(map8[key9], atKey(where7, key9), problems);
        }
      }
    }
    if ('sceneIds' in object1) {
      expectStringArray(object1.sceneIds, at(path, 'sceneIds'), problems);
    }
    reportUnknownFields(
      object1,
      [
        'bundlePath',
        'bundleSizeMb',
        'bundleFormat',
        'bundler',
        'assets',
        'storyClosureKeys',
        'storyTitles',
        'storyCounts',
        'sceneIds',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `ScriptedCall`, as `contracts/pose.contract.ts` publishes it. */
function readScriptedCall(value: unknown, path: string, problems: string[]): void {
  const oneOf1 = value;
  if (isPlainObject(oneOf1)) {
    if (oneOf1.call === 'getBuildStatus') {
      const object2 = asObject(oneOf1, path, problems);
      if (object2) {
        expectLiteral(object2.call, 'getBuildStatus', at(path, 'call'), problems);
        const where3 = at(path, 'with');
        const object4 = asObject(object2.with, where3, problems);
        if (object4) {
          expectNumber(object4.buildIndex, at(where3, 'buildIndex'), problems);
          reportUnknownFields(object4, ['buildIndex'], where3, problems);
        }
        const oneOf5 = object2.answer;
        const where6 = at(path, 'answer');
        if (oneOf5 === null) {
          // the value is one of these
        } else if (isPlainObject(oneOf5)) {
          if ('error' in oneOf5) {
            readApiError(oneOf5, where6, problems);
          } else if ('runStatus' in oneOf5) {
            readBuildStatusAnswer(oneOf5, where6, problems);
          } else {
            reportWrongShape(oneOf5, '`ApiError` or `BuildStatusAnswer`', where6, problems);
          }
        } else {
          reportWrongShape(oneOf5, '`ApiError`, `BuildStatusAnswer` or `null`', where6, problems);
        }
        reportUnknownFields(object2, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'getStoriesDiffScope') {
      const object7 = asObject(oneOf1, path, problems);
      if (object7) {
        expectLiteral(object7.call, 'getStoriesDiffScope', at(path, 'call'), problems);
        const where8 = at(path, 'with');
        const object9 = asObject(object7.with, where8, problems);
        if (object9) {
          expectNumber(object9.buildIndex, at(where8, 'buildIndex'), problems);
          expectOneOf(object9.platform, ['android', 'ios'], at(where8, 'platform'), problems);
          if ('after' in object9) {
            expectString(object9.after, at(where8, 'after'), problems);
          }
          reportUnknownFields(object9, ['buildIndex', 'platform', 'after'], where8, problems);
        }
        const oneOf10 = object7.answer;
        const where11 = at(path, 'answer');
        if (oneOf10 === null) {
          // the value is one of these
        } else if (isPlainObject(oneOf10)) {
          if ('error' in oneOf10) {
            readApiError(oneOf10, where11, problems);
          } else if ('isCut' in oneOf10) {
            const object12 = asObject(oneOf10, where11, problems);
            if (object12) {
              expectBoolean(object12.isCut, at(where11, 'isCut'), problems);
              if ('nextAfter' in object12) {
                const oneOf13 = object12.nextAfter;
                const where14 = at(where11, 'nextAfter');
                if (typeof oneOf13 === 'string' || oneOf13 === null) {
                  // the value is one of these
                } else {
                  reportWrongShape(oneOf13, 'a string or `null`', where14, problems);
                }
              }
              if ('quickCheck' in object12) {
                const oneOf15 = object12.quickCheck;
                const where16 = at(where11, 'quickCheck');
                if (
                  oneOf15 === 'NOT_NEEDED' ||
                  oneOf15 === 'RUNNING' ||
                  oneOf15 === 'FINISHED' ||
                  oneOf15 === 'FAILED' ||
                  oneOf15 === null
                ) {
                  // the value is one of these
                } else {
                  reportWrongShape(
                    oneOf15,
                    '`"NOT_NEEDED"`, `"RUNNING"`, `"FINISHED"`, `"FAILED"` or `null`',
                    where16,
                    problems
                  );
                }
              }
              const where17 = at(where11, 'stories');
              const list18 = asArray(object12.stories, where17, problems);
              if (list18) {
                list18.forEach((entry19, index20) => {
                  const where21 = atIndex(where17, index20);
                  const object22 = asObject(entry19, where21, problems);
                  if (object22) {
                    expectString(object22.storyId, at(where21, 'storyId'), problems);
                    expectString(object22.deviceId, at(where21, 'deviceId'), problems);
                    expectBoolean(
                      object22.hasDiffScopeData,
                      at(where21, 'hasDiffScopeData'),
                      problems
                    );
                    expectString(object22.state, at(where21, 'state'), problems);
                    const oneOf23 = object22.record;
                    const where24 = at(where21, 'record');
                    if (oneOf23 === null) {
                      // the value is one of these
                    } else if (isPlainObject(oneOf23)) {
                      const object25 = asObject(oneOf23, where24, problems);
                      if (object25) {
                        const where26 = at(where24, 'checks');
                        const list27 = asArray(object25.checks, where26, problems);
                        if (list27) {
                          list27.forEach((entry28, index29) => {
                            const where30 = atIndex(where26, index29);
                            const object31 = asObject(entry28, where30, problems);
                            if (object31) {
                              expectString(object31.answer, at(where30, 'answer'), problems);
                              expectString(object31.name, at(where30, 'name'), problems);
                              expectString(object31.tone, at(where30, 'tone'), problems);
                              if ('count' in object31) {
                                const oneOf32 = object31.count;
                                const where33 = at(where30, 'count');
                                if (typeof oneOf32 === 'number' || oneOf32 === null) {
                                  // the value is one of these
                                } else {
                                  reportWrongShape(
                                    oneOf32,
                                    'a number or `null`',
                                    where33,
                                    problems
                                  );
                                }
                              }
                              if ('isDeciding' in object31) {
                                const oneOf34 = object31.isDeciding;
                                const where35 = at(where30, 'isDeciding');
                                if (typeof oneOf34 === 'boolean' || oneOf34 === null) {
                                  // the value is one of these
                                } else {
                                  reportWrongShape(
                                    oneOf34,
                                    'true/false or `null`',
                                    where35,
                                    problems
                                  );
                                }
                              }
                              reportUnknownFields(
                                object31,
                                ['answer', 'name', 'tone', 'count', 'isDeciding'],
                                where30,
                                problems
                              );
                            }
                          });
                        }
                        expectString(object25.reason, at(where24, 'reason'), problems);
                        expectNumber(object25.test, at(where24, 'test'), problems);
                        if ('changedFiles' in object25) {
                          const oneOf36 = object25.changedFiles;
                          const where37 = at(where24, 'changedFiles');
                          if (oneOf36 === null) {
                            // the value is one of these
                          } else if (Array.isArray(oneOf36)) {
                            expectStringArray(oneOf36, where37, problems);
                          } else {
                            reportWrongShape(
                              oneOf36,
                              'an array of strings or `null`',
                              where37,
                              problems
                            );
                          }
                        }
                        if ('comparedWithTest' in object25) {
                          const oneOf38 = object25.comparedWithTest;
                          const where39 = at(where24, 'comparedWithTest');
                          if (typeof oneOf38 === 'number' || oneOf38 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf38, 'a number or `null`', where39, problems);
                          }
                        }
                        if ('drawnLines' in object25) {
                          const oneOf40 = object25.drawnLines;
                          const where41 = at(where24, 'drawnLines');
                          if (oneOf40 === null) {
                            // the value is one of these
                          } else if (Array.isArray(oneOf40)) {
                            const list42 = asArray(oneOf40, where41, problems);
                            if (list42) {
                              list42.forEach((entry43, index44) => {
                                const where45 = atIndex(where41, index44);
                                const object46 = asObject(entry43, where45, problems);
                                if (object46) {
                                  expectString(object46.kind, at(where45, 'kind'), problems);
                                  expectNumber(object46.number, at(where45, 'number'), problems);
                                  expectString(object46.text, at(where45, 'text'), problems);
                                  reportUnknownFields(
                                    object46,
                                    ['kind', 'number', 'text'],
                                    where45,
                                    problems
                                  );
                                }
                              });
                            }
                          } else {
                            reportWrongShape(
                              oneOf40,
                              '`Array<{ kind: string; number: number; text: string }>` or `null`',
                              where41,
                              problems
                            );
                          }
                        }
                        if ('drawnStoryPastRetention' in object25) {
                          const oneOf47 = object25.drawnStoryPastRetention;
                          const where48 = at(where24, 'drawnStoryPastRetention');
                          if (typeof oneOf47 === 'boolean' || oneOf47 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf47, 'true/false or `null`', where48, problems);
                          }
                        }
                        if ('obstacles' in object25) {
                          const oneOf49 = object25.obstacles;
                          const where50 = at(where24, 'obstacles');
                          if (oneOf49 === null) {
                            // the value is one of these
                          } else if (Array.isArray(oneOf49)) {
                            const list51 = asArray(oneOf49, where50, problems);
                            if (list51) {
                              list51.forEach((entry52, index53) => {
                                const where54 = atIndex(where50, index53);
                                const object55 = asObject(entry52, where54, problems);
                                if (object55) {
                                  expectString(object55.cause, at(where54, 'cause'), problems);
                                  if ('name' in object55) {
                                    const oneOf56 = object55.name;
                                    const where57 = at(where54, 'name');
                                    if (typeof oneOf56 === 'string' || oneOf56 === null) {
                                      // the value is one of these
                                    } else {
                                      reportWrongShape(
                                        oneOf56,
                                        'a string or `null`',
                                        where57,
                                        problems
                                      );
                                    }
                                  }
                                  reportUnknownFields(
                                    object55,
                                    ['cause', 'name'],
                                    where54,
                                    problems
                                  );
                                }
                              });
                            }
                          } else {
                            reportWrongShape(
                              oneOf49,
                              '`Array<{ cause: string; name?: string | null }>` or `null`',
                              where50,
                              problems
                            );
                          }
                        }
                        if ('reachedThrough' in object25) {
                          const oneOf58 = object25.reachedThrough;
                          const where59 = at(where24, 'reachedThrough');
                          if (oneOf58 === null) {
                            // the value is one of these
                          } else if (Array.isArray(oneOf58)) {
                            expectStringArray(oneOf58, where59, problems);
                          } else {
                            reportWrongShape(
                              oneOf58,
                              'an array of strings or `null`',
                              where59,
                              problems
                            );
                          }
                        }
                        if ('wholeTestFile' in object25) {
                          const oneOf60 = object25.wholeTestFile;
                          const where61 = at(where24, 'wholeTestFile');
                          if (typeof oneOf60 === 'string' || oneOf60 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf60, 'a string or `null`', where61, problems);
                          }
                        }
                        if ('wholeTestReason' in object25) {
                          const oneOf62 = object25.wholeTestReason;
                          const where63 = at(where24, 'wholeTestReason');
                          if (typeof oneOf62 === 'string' || oneOf62 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf62, 'a string or `null`', where63, problems);
                          }
                        }
                        reportUnknownFields(
                          object25,
                          [
                            'checks',
                            'reason',
                            'test',
                            'changedFiles',
                            'comparedWithTest',
                            'drawnLines',
                            'drawnStoryPastRetention',
                            'obstacles',
                            'reachedThrough',
                            'wholeTestFile',
                            'wholeTestReason',
                          ],
                          where24,
                          problems
                        );
                      }
                    } else {
                      reportWrongShape(
                        oneOf23,
                        '`{ checks: Array<{ answer: string; name: string; tone: string; count?: number | null; isDeciding?: boolean | null }>; reason: string; test: number; changedFiles?: string[] | null; comparedWithTest?: number | null; drawnLines?: Array<{ kind: string; number: number; text: string }> | null; drawnStoryPastRetention?: boolean | null; obstacles?: Array<{ cause: string; name?: string | null }> | null; reachedThrough?: string[] | null; wholeTestFile?: string | null; wholeTestReason?: string | null }` or `null`',
                        where24,
                        problems
                      );
                    }
                    reportUnknownFields(
                      object22,
                      ['storyId', 'deviceId', 'hasDiffScopeData', 'state', 'record'],
                      where21,
                      problems
                    );
                  }
                });
              }
              reportUnknownFields(
                object12,
                ['isCut', 'nextAfter', 'quickCheck', 'stories'],
                where11,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf10,
              "`ApiError` or `{ isCut: boolean; nextAfter?: string | null; quickCheck?: 'NOT_NEEDED' | 'RUNNING' | 'FINISHED' | 'FAILED' | null; stories: Array<{ storyId: string; deviceId: string; hasDiffScopeData: boolean; state: string; record: { checks: Array<{ answer: string; name: string; tone: string; count?: number | null; isDeciding?: boolean | null }>; reason: string; test: number; changedFiles?: string[] | null; comparedWithTest?: number | null; drawnLines?: Array<{ kind: string; number: number; text: string }> | null; drawnStoryPastRetention?: boolean | null; obstacles?: Array<{ cause: string; name?: string | null }> | null; reachedThrough?: string[] | null; wholeTestFile?: string | null; wholeTestReason?: string | null } | null }> }`",
              where11,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf10,
            "`ApiError`, `{ isCut: boolean; nextAfter?: string | null; quickCheck?: 'NOT_NEEDED' | 'RUNNING' | 'FINISHED' | 'FAILED' | null; stories: Array<{ storyId: string; deviceId: string; hasDiffScopeData: boolean; state: string; record: { checks: Array<{ answer: string; name: string; tone: string; count?: number | null; isDeciding?: boolean | null }>; reason: string; test: number; changedFiles?: string[] | null; comparedWithTest?: number | null; drawnLines?: Array<{ kind: string; number: number; text: string }> | null; drawnStoryPastRetention?: boolean | null; obstacles?: Array<{ cause: string; name?: string | null }> | null; reachedThrough?: string[] | null; wholeTestFile?: string | null; wholeTestReason?: string | null } | null }> }` or `null`",
            where11,
            problems
          );
        }
        reportUnknownFields(object7, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'getBuildReview') {
      const object64 = asObject(oneOf1, path, problems);
      if (object64) {
        expectLiteral(object64.call, 'getBuildReview', at(path, 'call'), problems);
        const where65 = at(path, 'with');
        const object66 = asObject(object64.with, where65, problems);
        if (object66) {
          expectNumber(object66.buildIndex, at(where65, 'buildIndex'), problems);
          reportUnknownFields(object66, ['buildIndex'], where65, problems);
        }
        const oneOf67 = object64.answer;
        const where68 = at(path, 'answer');
        if (oneOf67 === null) {
          // the value is one of these
        } else if (isPlainObject(oneOf67)) {
          if ('error' in oneOf67) {
            readApiError(oneOf67, where68, problems);
          } else if ('stories' in oneOf67) {
            const object69 = asObject(oneOf67, where68, problems);
            if (object69) {
              const where70 = at(where68, 'stories');
              const list71 = asArray(object69.stories, where70, problems);
              if (list71) {
                list71.forEach((entry72, index73) => {
                  const where74 = atIndex(where70, index73);
                  const object75 = asObject(entry72, where74, problems);
                  if (object75) {
                    if ('viewId' in object75) {
                      expectString(object75.viewId, at(where74, 'viewId'), problems);
                    }
                    expectString(object75.name, at(where74, 'name'), problems);
                    const where76 = at(where74, 'comments');
                    const list77 = asArray(object75.comments, where76, problems);
                    if (list77) {
                      list77.forEach((entry78, index79) => {
                        const where80 = atIndex(where76, index79);
                        const object81 = asObject(entry78, where80, problems);
                        if (object81) {
                          expectString(object81.id, at(where80, 'id'), problems);
                          expectString(object81.message, at(where80, 'message'), problems);
                          const oneOf82 = object81.author;
                          const where83 = at(where80, 'author');
                          if (typeof oneOf82 === 'string' || oneOf82 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf82, 'a string or `null`', where83, problems);
                          }
                          expectString(object81.createdAt, at(where80, 'createdAt'), problems);
                          const oneOf84 = object81.updatedAt;
                          const where85 = at(where80, 'updatedAt');
                          if (typeof oneOf84 === 'string' || oneOf84 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf84, 'a string or `null`', where85, problems);
                          }
                          expectNumber(object81.buildIndex, at(where80, 'buildIndex'), problems);
                          if ('isByAgent' in object81) {
                            expectBoolean(object81.isByAgent, at(where80, 'isByAgent'), problems);
                          }
                          if ('tags' in object81) {
                            const where86 = at(where80, 'tags');
                            const list87 = asArray(object81.tags, where86, problems);
                            if (list87) {
                              list87.forEach((entry88, index89) => {
                                const where90 = atIndex(where86, index89);
                                const object91 = asObject(entry88, where90, problems);
                                if (object91) {
                                  expectNumber(object91.n, at(where90, 'n'), problems);
                                  if ('device' in object91) {
                                    expectString(object91.device, at(where90, 'device'), problems);
                                  }
                                  if ('testID' in object91) {
                                    expectString(object91.testID, at(where90, 'testID'), problems);
                                  }
                                  if ('label' in object91) {
                                    expectString(object91.label, at(where90, 'label'), problems);
                                  }
                                  if ('text' in object91) {
                                    expectString(object91.text, at(where90, 'text'), problems);
                                  }
                                  if ('class' in object91) {
                                    expectString(object91.class, at(where90, 'class'), problems);
                                  }
                                  if ('path' in object91) {
                                    const where92 = at(where90, 'path');
                                    const list93 = asArray(object91.path, where92, problems);
                                    if (list93) {
                                      list93.forEach((entry94, index95) => {
                                        expectNumber(entry94, atIndex(where92, index95), problems);
                                      });
                                    }
                                  }
                                  if ('rect' in object91) {
                                    const where96 = at(where90, 'rect');
                                    const list97 = asArray(object91.rect, where96, problems);
                                    if (list97) {
                                      list97.forEach((entry98, index99) => {
                                        expectNumber(entry98, atIndex(where96, index99), problems);
                                      });
                                    }
                                  }
                                  reportUnknownFields(
                                    object91,
                                    [
                                      'n',
                                      'device',
                                      'testID',
                                      'label',
                                      'text',
                                      'class',
                                      'path',
                                      'rect',
                                    ],
                                    where90,
                                    problems
                                  );
                                }
                              });
                            }
                          }
                          if ('devices' in object81) {
                            const where100 = at(where80, 'devices');
                            const list101 = asArray(object81.devices, where100, problems);
                            if (list101) {
                              list101.forEach((entry102, index103) => {
                                const where104 = atIndex(where100, index103);
                                const object105 = asObject(entry102, where104, problems);
                                if (object105) {
                                  expectString(
                                    object105.targetId,
                                    at(where104, 'targetId'),
                                    problems
                                  );
                                  expectString(object105.name, at(where104, 'name'), problems);
                                  expectString(
                                    object105.osVersion,
                                    at(where104, 'osVersion'),
                                    problems
                                  );
                                  expectString(
                                    object105.osTheme,
                                    at(where104, 'osTheme'),
                                    problems
                                  );
                                  expectString(
                                    object105.osLocale,
                                    at(where104, 'osLocale'),
                                    problems
                                  );
                                  expectString(
                                    object105.osFontScale,
                                    at(where104, 'osFontScale'),
                                    problems
                                  );
                                  if ('windowWidth' in object105) {
                                    expectNumber(
                                      object105.windowWidth,
                                      at(where104, 'windowWidth'),
                                      problems
                                    );
                                  }
                                  if ('windowHeight' in object105) {
                                    expectNumber(
                                      object105.windowHeight,
                                      at(where104, 'windowHeight'),
                                      problems
                                    );
                                  }
                                  reportUnknownFields(
                                    object105,
                                    [
                                      'targetId',
                                      'name',
                                      'osVersion',
                                      'osTheme',
                                      'osLocale',
                                      'osFontScale',
                                      'windowWidth',
                                      'windowHeight',
                                    ],
                                    where104,
                                    problems
                                  );
                                }
                              });
                            }
                          }
                          if ('replyToId' in object81) {
                            expectString(object81.replyToId, at(where80, 'replyToId'), problems);
                          }
                          if ('isResolved' in object81) {
                            expectBoolean(object81.isResolved, at(where80, 'isResolved'), problems);
                          }
                          if ('resolvedAt' in object81) {
                            expectString(object81.resolvedAt, at(where80, 'resolvedAt'), problems);
                          }
                          if ('resolvedBy' in object81) {
                            expectString(object81.resolvedBy, at(where80, 'resolvedBy'), problems);
                          }
                          if ('isResolvedByAgent' in object81) {
                            expectBoolean(
                              object81.isResolvedByAgent,
                              at(where80, 'isResolvedByAgent'),
                              problems
                            );
                          }
                          reportUnknownFields(
                            object81,
                            [
                              'id',
                              'message',
                              'author',
                              'createdAt',
                              'updatedAt',
                              'buildIndex',
                              'isByAgent',
                              'tags',
                              'devices',
                              'replyToId',
                              'isResolved',
                              'resolvedAt',
                              'resolvedBy',
                              'isResolvedByAgent',
                            ],
                            where80,
                            problems
                          );
                        }
                      });
                    }
                    const where106 = at(where74, 'pictures');
                    const list107 = asArray(object75.pictures, where106, problems);
                    if (list107) {
                      list107.forEach((entry108, index109) => {
                        const where110 = atIndex(where106, index109);
                        const object111 = asObject(entry108, where110, problems);
                        if (object111) {
                          const where112 = at(where110, 'device');
                          const object113 = asObject(object111.device, where112, problems);
                          if (object113) {
                            expectString(object113.id, at(where112, 'id'), problems);
                            expectString(object113.osVersion, at(where112, 'osVersion'), problems);
                            expectString(object113.osTheme, at(where112, 'osTheme'), problems);
                            expectString(object113.osLocale, at(where112, 'osLocale'), problems);
                            expectString(
                              object113.osFontScale,
                              at(where112, 'osFontScale'),
                              problems
                            );
                            reportUnknownFields(
                              object113,
                              ['id', 'osVersion', 'osTheme', 'osLocale', 'osFontScale'],
                              where112,
                              problems
                            );
                          }
                          expectString(object111.status, at(where110, 'status'), problems);
                          const oneOf114 = object111.snapshotUrl;
                          const where115 = at(where110, 'snapshotUrl');
                          if (typeof oneOf114 === 'string' || oneOf114 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf114, 'a string or `null`', where115, problems);
                          }
                          const oneOf116 = object111.baselineUrl;
                          const where117 = at(where110, 'baselineUrl');
                          if (typeof oneOf116 === 'string' || oneOf116 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf116, 'a string or `null`', where117, problems);
                          }
                          const oneOf118 = object111.comparisonUrl;
                          const where119 = at(where110, 'comparisonUrl');
                          if (typeof oneOf118 === 'string' || oneOf118 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf118, 'a string or `null`', where119, problems);
                          }
                          reportUnknownFields(
                            object111,
                            ['device', 'status', 'snapshotUrl', 'baselineUrl', 'comparisonUrl'],
                            where110,
                            problems
                          );
                        }
                      });
                    }
                    reportUnknownFields(
                      object75,
                      ['viewId', 'name', 'comments', 'pictures'],
                      where74,
                      problems
                    );
                  }
                });
              }
              reportUnknownFields(object69, ['stories'], where68, problems);
            }
          } else {
            reportWrongShape(
              oneOf67,
              '`ApiError` or `{ stories: Array<{ viewId?: string; name: string; comments: Array<{ id: string; message: string; author: string | null; createdAt: string; updatedAt: string | null; buildIndex: number; isByAgent?: boolean; tags?: Array<{ n: number; device?: string; testID?: string; label?: string; text?: string; class?: string; path?: number[]; rect?: number[] }>; devices?: Array<{ targetId: string; name: string; osVersion: string; osTheme: string; osLocale: string; osFontScale: string; windowWidth?: number; windowHeight?: number }>; replyToId?: string; isResolved?: boolean; resolvedAt?: string; resolvedBy?: string; isResolvedByAgent?: boolean }>; pictures: Array<{ device: { id: string; osVersion: string; osTheme: string; osLocale: string; osFontScale: string }; status: string; snapshotUrl: string | null; baselineUrl: string | null; comparisonUrl: string | null }> }> }`',
              where68,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf67,
            '`ApiError`, `{ stories: Array<{ viewId?: string; name: string; comments: Array<{ id: string; message: string; author: string | null; createdAt: string; updatedAt: string | null; buildIndex: number; isByAgent?: boolean; tags?: Array<{ n: number; device?: string; testID?: string; label?: string; text?: string; class?: string; path?: number[]; rect?: number[] }>; devices?: Array<{ targetId: string; name: string; osVersion: string; osTheme: string; osLocale: string; osFontScale: string; windowWidth?: number; windowHeight?: number }>; replyToId?: string; isResolved?: boolean; resolvedAt?: string; resolvedBy?: string; isResolvedByAgent?: boolean }>; pictures: Array<{ device: { id: string; osVersion: string; osTheme: string; osLocale: string; osFontScale: string }; status: string; snapshotUrl: string | null; baselineUrl: string | null; comparisonUrl: string | null }> }> }` or `null`',
            where68,
            problems
          );
        }
        reportUnknownFields(object64, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'getScreensToReview') {
      const object120 = asObject(oneOf1, path, problems);
      if (object120) {
        expectLiteral(object120.call, 'getScreensToReview', at(path, 'call'), problems);
        const where121 = at(path, 'with');
        const object122 = asObject(object120.with, where121, problems);
        if (object122) {
          expectNumber(object122.buildIndex, at(where121, 'buildIndex'), problems);
          expectStringArray(object122.storyNames, at(where121, 'storyNames'), problems);
          reportUnknownFields(object122, ['buildIndex', 'storyNames'], where121, problems);
        }
        const oneOf123 = object120.answer;
        const where124 = at(path, 'answer');
        if (oneOf123 === null) {
          // the value is one of these
        } else if (isPlainObject(oneOf123)) {
          if ('error' in oneOf123) {
            readApiError(oneOf123, where124, problems);
          } else if ('stories' in oneOf123) {
            const object125 = asObject(oneOf123, where124, problems);
            if (object125) {
              const where126 = at(where124, 'stories');
              const list127 = asArray(object125.stories, where126, problems);
              if (list127) {
                list127.forEach((entry128, index129) => {
                  const where130 = atIndex(where126, index129);
                  const object131 = asObject(entry128, where130, problems);
                  if (object131) {
                    expectString(object131.viewId, at(where130, 'viewId'), problems);
                    expectString(object131.name, at(where130, 'name'), problems);
                    const where132 = at(where130, 'pictures');
                    const list133 = asArray(object131.pictures, where132, problems);
                    if (list133) {
                      list133.forEach((entry134, index135) => {
                        const where136 = atIndex(where132, index135);
                        const object137 = asObject(entry134, where136, problems);
                        if (object137) {
                          expectString(object137.targetId, at(where136, 'targetId'), problems);
                          expectString(object137.status, at(where136, 'status'), problems);
                          expectBoolean(object137.isWaiting, at(where136, 'isWaiting'), problems);
                          expectBoolean(
                            object137.isInherited,
                            at(where136, 'isInherited'),
                            problems
                          );
                          if ('device' in object137) {
                            const where138 = at(where136, 'device');
                            const object139 = asObject(object137.device, where138, problems);
                            if (object139) {
                              expectString(object139.id, at(where138, 'id'), problems);
                              expectString(
                                object139.osVersion,
                                at(where138, 'osVersion'),
                                problems
                              );
                              expectString(object139.osTheme, at(where138, 'osTheme'), problems);
                              expectString(object139.osLocale, at(where138, 'osLocale'), problems);
                              expectString(
                                object139.osFontScale,
                                at(where138, 'osFontScale'),
                                problems
                              );
                              reportUnknownFields(
                                object139,
                                ['id', 'osVersion', 'osTheme', 'osLocale', 'osFontScale'],
                                where138,
                                problems
                              );
                            }
                          }
                          if ('snapshotUrl' in object137) {
                            const oneOf140 = object137.snapshotUrl;
                            const where141 = at(where136, 'snapshotUrl');
                            if (typeof oneOf140 === 'string' || oneOf140 === null) {
                              // the value is one of these
                            } else {
                              reportWrongShape(oneOf140, 'a string or `null`', where141, problems);
                            }
                          }
                          if ('baselineUrl' in object137) {
                            const oneOf142 = object137.baselineUrl;
                            const where143 = at(where136, 'baselineUrl');
                            if (typeof oneOf142 === 'string' || oneOf142 === null) {
                              // the value is one of these
                            } else {
                              reportWrongShape(oneOf142, 'a string or `null`', where143, problems);
                            }
                          }
                          if ('comparisonUrl' in object137) {
                            const oneOf144 = object137.comparisonUrl;
                            const where145 = at(where136, 'comparisonUrl');
                            if (typeof oneOf144 === 'string' || oneOf144 === null) {
                              // the value is one of these
                            } else {
                              reportWrongShape(oneOf144, 'a string or `null`', where145, problems);
                            }
                          }
                          reportUnknownFields(
                            object137,
                            [
                              'targetId',
                              'status',
                              'isWaiting',
                              'isInherited',
                              'device',
                              'snapshotUrl',
                              'baselineUrl',
                              'comparisonUrl',
                            ],
                            where136,
                            problems
                          );
                        }
                      });
                    }
                    reportUnknownFields(
                      object131,
                      ['viewId', 'name', 'pictures'],
                      where130,
                      problems
                    );
                  }
                });
              }
              reportUnknownFields(object125, ['stories'], where124, problems);
            }
          } else {
            reportWrongShape(
              oneOf123,
              '`ApiError` or `{ stories: Array<{ viewId: string; name: string; pictures: Array<{ targetId: string; status: string; isWaiting: boolean; isInherited: boolean; device?: { id: string; osVersion: string; osTheme: string; osLocale: string; osFontScale: string }; snapshotUrl?: string | null; baselineUrl?: string | null; comparisonUrl?: string | null }> }> }`',
              where124,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf123,
            '`ApiError`, `{ stories: Array<{ viewId: string; name: string; pictures: Array<{ targetId: string; status: string; isWaiting: boolean; isInherited: boolean; device?: { id: string; osVersion: string; osTheme: string; osLocale: string; osFontScale: string }; snapshotUrl?: string | null; baselineUrl?: string | null; comparisonUrl?: string | null }> }> }` or `null`',
            where124,
            problems
          );
        }
        reportUnknownFields(object120, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'reviewScreens') {
      const object146 = asObject(oneOf1, path, problems);
      if (object146) {
        expectLiteral(object146.call, 'reviewScreens', at(path, 'call'), problems);
        const where147 = at(path, 'with');
        const object148 = asObject(object146.with, where147, problems);
        if (object148) {
          expectNumber(object148.buildIndex, at(where147, 'buildIndex'), problems);
          expectOneOf(object148.status, ['approved', 'reported'], at(where147, 'status'), problems);
          const where149 = at(where147, 'screens');
          const list150 = asArray(object148.screens, where149, problems);
          if (list150) {
            list150.forEach((entry151, index152) => {
              const where153 = atIndex(where149, index152);
              const object154 = asObject(entry151, where153, problems);
              if (object154) {
                expectString(object154.viewId, at(where153, 'viewId'), problems);
                expectString(object154.targetId, at(where153, 'targetId'), problems);
                reportUnknownFields(object154, ['viewId', 'targetId'], where153, problems);
              }
            });
          }
          if ('comment' in object148) {
            expectString(object148.comment, at(where147, 'comment'), problems);
          }
          reportUnknownFields(
            object148,
            ['buildIndex', 'status', 'screens', 'comment'],
            where147,
            problems
          );
        }
        const oneOf155 = object146.answer;
        const where156 = at(path, 'answer');
        if (isPlainObject(oneOf155)) {
          if ('error' in oneOf155) {
            readApiError(oneOf155, where156, problems);
          } else if ('reviewedCount' in oneOf155) {
            const object157 = asObject(oneOf155, where156, problems);
            if (object157) {
              expectNumber(object157.reviewedCount, at(where156, 'reviewedCount'), problems);
              const where158 = at(where156, 'notReviewed');
              const list159 = asArray(object157.notReviewed, where158, problems);
              if (list159) {
                list159.forEach((entry160, index161) => {
                  const where162 = atIndex(where158, index161);
                  const object163 = asObject(entry160, where162, problems);
                  if (object163) {
                    expectString(object163.viewId, at(where162, 'viewId'), problems);
                    expectString(object163.targetId, at(where162, 'targetId'), problems);
                    reportUnknownFields(object163, ['viewId', 'targetId'], where162, problems);
                  }
                });
              }
              expectNumber(object157.waitingCount, at(where156, 'waitingCount'), problems);
              expectString(object157.status, at(where156, 'status'), problems);
              reportUnknownFields(
                object157,
                ['reviewedCount', 'notReviewed', 'waitingCount', 'status'],
                where156,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf155,
              '`ApiError` or `{ reviewedCount: number; notReviewed: Array<{ viewId: string; targetId: string }>; waitingCount: number; status: string }`',
              where156,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf155,
            '`ApiError` or `{ reviewedCount: number; notReviewed: Array<{ viewId: string; targetId: string }>; waitingCount: number; status: string }`',
            where156,
            problems
          );
        }
        reportUnknownFields(object146, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'answerComment') {
      const object164 = asObject(oneOf1, path, problems);
      if (object164) {
        expectLiteral(object164.call, 'answerComment', at(path, 'call'), problems);
        const where165 = at(path, 'with');
        const object166 = asObject(object164.with, where165, problems);
        if (object166) {
          expectNumber(object166.buildIndex, at(where165, 'buildIndex'), problems);
          expectString(object166.viewId, at(where165, 'viewId'), problems);
          expectString(object166.commentId, at(where165, 'commentId'), problems);
          expectString(object166.message, at(where165, 'message'), problems);
          expectBoolean(object166.isResolved, at(where165, 'isResolved'), problems);
          reportUnknownFields(
            object166,
            ['buildIndex', 'viewId', 'commentId', 'message', 'isResolved'],
            where165,
            problems
          );
        }
        const oneOf167 = object164.answer;
        const where168 = at(path, 'answer');
        if (isPlainObject(oneOf167)) {
          if ('error' in oneOf167) {
            readApiError(oneOf167, where168, problems);
          } else {
            const map169 = asObject(oneOf167, where168, problems);
            if (map169) {
              reportUnknownFields(map169, [], where168, problems);
            }
          }
        } else {
          reportWrongShape(oneOf167, '`ApiError` or an object', where168, problems);
        }
        reportUnknownFields(object164, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'getNewestBuild') {
      const object170 = asObject(oneOf1, path, problems);
      if (object170) {
        expectLiteral(object170.call, 'getNewestBuild', at(path, 'call'), problems);
        const where171 = at(path, 'with');
        const object172 = asObject(object170.with, where171, problems);
        if (object172) {
          if ('branchName' in object172) {
            expectString(object172.branchName, at(where171, 'branchName'), problems);
          }
          reportUnknownFields(object172, ['branchName'], where171, problems);
        }
        const oneOf173 = object170.answer;
        const where174 = at(path, 'answer');
        if (oneOf173 === null) {
          // the value is one of these
        } else if (isPlainObject(oneOf173)) {
          if ('error' in oneOf173) {
            readApiError(oneOf173, where174, problems);
          } else if ('buildIndex' in oneOf173) {
            const object175 = asObject(oneOf173, where174, problems);
            if (object175) {
              const oneOf176 = object175.buildIndex;
              const where177 = at(where174, 'buildIndex');
              if (typeof oneOf176 === 'number' || oneOf176 === null) {
                // the value is one of these
              } else {
                reportWrongShape(oneOf176, 'a number or `null`', where177, problems);
              }
              expectBoolean(
                object175.olderBuildsNotSearched,
                at(where174, 'olderBuildsNotSearched'),
                problems
              );
              reportUnknownFields(
                object175,
                ['buildIndex', 'olderBuildsNotSearched'],
                where174,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf173,
              '`ApiError` or `{ buildIndex: number | null; olderBuildsNotSearched: boolean }`',
              where174,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf173,
            '`ApiError`, `{ buildIndex: number | null; olderBuildsNotSearched: boolean }` or `null`',
            where174,
            problems
          );
        }
        reportUnknownFields(object170, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'createProject') {
      const object178 = asObject(oneOf1, path, problems);
      if (object178) {
        expectLiteral(object178.call, 'createProject', at(path, 'call'), problems);
        const where179 = at(path, 'with');
        const object180 = asObject(object178.with, where179, problems);
        if (object180) {
          expectString(object180.teamId, at(where179, 'teamId'), problems);
          expectString(object180.name, at(where179, 'name'), problems);
          reportUnknownFields(object180, ['teamId', 'name'], where179, problems);
        }
        const oneOf181 = object178.answer;
        const where182 = at(path, 'answer');
        if (isPlainObject(oneOf181)) {
          if ('error' in oneOf181) {
            readApiError(oneOf181, where182, problems);
          } else if ('name' in oneOf181) {
            const object183 = asObject(oneOf181, where182, problems);
            if (object183) {
              expectString(object183.name, at(where182, 'name'), problems);
              expectNumber(object183.index, at(where182, 'index'), problems);
              if ('projectToken' in object183) {
                expectString(object183.projectToken, at(where182, 'projectToken'), problems);
              }
              reportUnknownFields(object183, ['name', 'index', 'projectToken'], where182, problems);
            }
          } else {
            reportWrongShape(
              oneOf181,
              '`ApiError` or `{ name: string; index: number; projectToken?: string }`',
              where182,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf181,
            '`ApiError` or `{ name: string; index: number; projectToken?: string }`',
            where182,
            problems
          );
        }
        reportUnknownFields(object178, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'createTeam') {
      const object184 = asObject(oneOf1, path, problems);
      if (object184) {
        expectLiteral(object184.call, 'createTeam', at(path, 'call'), problems);
        const where185 = at(path, 'with');
        const object186 = asObject(object184.with, where185, problems);
        if (object186) {
          expectString(object186.name, at(where185, 'name'), problems);
          reportUnknownFields(object186, ['name'], where185, problems);
        }
        const oneOf187 = object184.answer;
        const where188 = at(path, 'answer');
        if (isPlainObject(oneOf187)) {
          if ('error' in oneOf187) {
            readApiError(oneOf187, where188, problems);
          } else if ('id' in oneOf187) {
            const object189 = asObject(oneOf187, where188, problems);
            if (object189) {
              expectString(object189.id, at(where188, 'id'), problems);
              expectString(object189.name, at(where188, 'name'), problems);
              reportUnknownFields(object189, ['id', 'name'], where188, problems);
            }
          } else {
            reportWrongShape(
              oneOf187,
              '`ApiError` or `{ id: string; name: string }`',
              where188,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf187,
            '`ApiError` or `{ id: string; name: string }`',
            where188,
            problems
          );
        }
        reportUnknownFields(object184, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'listTeams') {
      const object190 = asObject(oneOf1, path, problems);
      if (object190) {
        expectLiteral(object190.call, 'listTeams', at(path, 'call'), problems);
        const where191 = at(path, 'with');
        const map192 = asObject(object190.with, where191, problems);
        if (map192) {
          reportUnknownFields(map192, [], where191, problems);
        }
        const oneOf193 = object190.answer;
        const where194 = at(path, 'answer');
        if (isPlainObject(oneOf193)) {
          if ('error' in oneOf193) {
            readApiError(oneOf193, where194, problems);
          } else if ('teams' in oneOf193) {
            const object195 = asObject(oneOf193, where194, problems);
            if (object195) {
              const where196 = at(where194, 'teams');
              const list197 = asArray(object195.teams, where196, problems);
              if (list197) {
                list197.forEach((entry198, index199) => {
                  const where200 = atIndex(where196, index199);
                  const object201 = asObject(entry198, where200, problems);
                  if (object201) {
                    expectString(object201.id, at(where200, 'id'), problems);
                    expectString(object201.name, at(where200, 'name'), problems);
                    expectNumber(object201.projectCount, at(where200, 'projectCount'), problems);
                    const oneOf202 = object201.role;
                    const where203 = at(where200, 'role');
                    if (typeof oneOf202 === 'string' || oneOf202 === null) {
                      // the value is one of these
                    } else {
                      reportWrongShape(oneOf202, 'a string or `null`', where203, problems);
                    }
                    if ('featureFlags' in object201) {
                      const where204 = at(where200, 'featureFlags');
                      const object205 = asObject(object201.featureFlags, where204, problems);
                      if (object205) {
                        if ('scenes' in object205) {
                          expectBoolean(object205.scenes, at(where204, 'scenes'), problems);
                        }
                        if ('agentSkills' in object205) {
                          expectBoolean(
                            object205.agentSkills,
                            at(where204, 'agentSkills'),
                            problems
                          );
                        }
                        reportUnknownFields(
                          object205,
                          ['scenes', 'agentSkills'],
                          where204,
                          problems
                        );
                      }
                    }
                    reportUnknownFields(
                      object201,
                      ['id', 'name', 'projectCount', 'role', 'featureFlags'],
                      where200,
                      problems
                    );
                  }
                });
              }
              reportUnknownFields(object195, ['teams'], where194, problems);
            }
          } else {
            reportWrongShape(
              oneOf193,
              '`ApiError` or `{ teams: Array<{ id: string; name: string; projectCount: number; role: string | null; featureFlags?: { scenes?: boolean; agentSkills?: boolean } }> }`',
              where194,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf193,
            '`ApiError` or `{ teams: Array<{ id: string; name: string; projectCount: number; role: string | null; featureFlags?: { scenes?: boolean; agentSkills?: boolean } }> }`',
            where194,
            problems
          );
        }
        reportUnknownFields(object190, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'listTeamsWebApps') {
      const object206 = asObject(oneOf1, path, problems);
      if (object206) {
        expectLiteral(object206.call, 'listTeamsWebApps', at(path, 'call'), problems);
        const where207 = at(path, 'with');
        const map208 = asObject(object206.with, where207, problems);
        if (map208) {
          reportUnknownFields(map208, [], where207, problems);
        }
        const oneOf209 = object206.answer;
        const where210 = at(path, 'answer');
        if (isPlainObject(oneOf209)) {
          if ('error' in oneOf209) {
            readApiError(oneOf209, where210, problems);
          } else if ('teams' in oneOf209) {
            const object211 = asObject(oneOf209, where210, problems);
            if (object211) {
              const where212 = at(where210, 'teams');
              const list213 = asArray(object211.teams, where212, problems);
              if (list213) {
                list213.forEach((entry214, index215) => {
                  const where216 = atIndex(where212, index215);
                  const object217 = asObject(entry214, where216, problems);
                  if (object217) {
                    expectString(object217.id, at(where216, 'id'), problems);
                    if ('featureFlags' in object217) {
                      const where218 = at(where216, 'featureFlags');
                      const object219 = asObject(object217.featureFlags, where218, problems);
                      if (object219) {
                        if ('webApps' in object219) {
                          expectBoolean(object219.webApps, at(where218, 'webApps'), problems);
                        }
                        reportUnknownFields(object219, ['webApps'], where218, problems);
                      }
                    }
                    reportUnknownFields(object217, ['id', 'featureFlags'], where216, problems);
                  }
                });
              }
              reportUnknownFields(object211, ['teams'], where210, problems);
            }
          } else {
            reportWrongShape(
              oneOf209,
              '`ApiError` or `{ teams: Array<{ id: string; featureFlags?: { webApps?: boolean } }> }`',
              where210,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf209,
            '`ApiError` or `{ teams: Array<{ id: string; featureFlags?: { webApps?: boolean } }> }`',
            where210,
            problems
          );
        }
        reportUnknownFields(object206, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'whoAmI') {
      const object220 = asObject(oneOf1, path, problems);
      if (object220) {
        expectLiteral(object220.call, 'whoAmI', at(path, 'call'), problems);
        const where221 = at(path, 'with');
        const map222 = asObject(object220.with, where221, problems);
        if (map222) {
          reportUnknownFields(map222, [], where221, problems);
        }
        const oneOf223 = object220.answer;
        const where224 = at(path, 'answer');
        if (isPlainObject(oneOf223)) {
          if ('error' in oneOf223) {
            readApiError(oneOf223, where224, problems);
          } else if ('name' in oneOf223) {
            const object225 = asObject(oneOf223, where224, problems);
            if (object225) {
              expectString(object225.name, at(where224, 'name'), problems);
              expectString(object225.email, at(where224, 'email'), problems);
              reportUnknownFields(object225, ['name', 'email'], where224, problems);
            }
          } else {
            reportWrongShape(
              oneOf223,
              '`ApiError` or `{ name: string; email: string }`',
              where224,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf223,
            '`ApiError` or `{ name: string; email: string }`',
            where224,
            problems
          );
        }
        reportUnknownFields(object220, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'listProjects') {
      const object226 = asObject(oneOf1, path, problems);
      if (object226) {
        expectLiteral(object226.call, 'listProjects', at(path, 'call'), problems);
        const where227 = at(path, 'with');
        const object228 = asObject(object226.with, where227, problems);
        if (object228) {
          expectString(object228.teamId, at(where227, 'teamId'), problems);
          reportUnknownFields(object228, ['teamId'], where227, problems);
        }
        const oneOf229 = object226.answer;
        const where230 = at(path, 'answer');
        if (isPlainObject(oneOf229)) {
          if ('error' in oneOf229) {
            readApiError(oneOf229, where230, problems);
          } else if ('team' in oneOf229) {
            const object231 = asObject(oneOf229, where230, problems);
            if (object231) {
              const where232 = at(where230, 'team');
              const object233 = asObject(object231.team, where232, problems);
              if (object233) {
                expectString(object233.name, at(where232, 'name'), problems);
                expectString(object233.id, at(where232, 'id'), problems);
                reportUnknownFields(object233, ['name', 'id'], where232, problems);
              }
              const where234 = at(where230, 'projects');
              const list235 = asArray(object231.projects, where234, problems);
              if (list235) {
                list235.forEach((entry236, index237) => {
                  const where238 = atIndex(where234, index237);
                  const object239 = asObject(entry236, where238, problems);
                  if (object239) {
                    expectNumber(object239.index, at(where238, 'index'), problems);
                    expectString(object239.name, at(where238, 'name'), problems);
                    expectNumber(object239.buildCount, at(where238, 'buildCount'), problems);
                    const oneOf240 = object239.mainBranch;
                    const where241 = at(where238, 'mainBranch');
                    if (typeof oneOf240 === 'string' || oneOf240 === null) {
                      // the value is one of these
                    } else {
                      reportWrongShape(oneOf240, 'a string or `null`', where241, problems);
                    }
                    reportUnknownFields(
                      object239,
                      ['index', 'name', 'buildCount', 'mainBranch'],
                      where238,
                      problems
                    );
                  }
                });
              }
              reportUnknownFields(object231, ['team', 'projects'], where230, problems);
            }
          } else {
            reportWrongShape(
              oneOf229,
              '`ApiError` or `{ team: { name: string; id: string }; projects: Array<{ index: number; name: string; buildCount: number; mainBranch: string | null }> }`',
              where230,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf229,
            '`ApiError` or `{ team: { name: string; id: string }; projects: Array<{ index: number; name: string; buildCount: number; mainBranch: string | null }> }`',
            where230,
            problems
          );
        }
        reportUnknownFields(object226, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'openBuild') {
      const object242 = asObject(oneOf1, path, problems);
      if (object242) {
        expectLiteral(object242.call, 'openBuild', at(path, 'call'), problems);
        const where243 = at(path, 'with');
        const object244 = asObject(object242.with, where243, problems);
        if (object244) {
          expectStringArray(object244.platforms, at(where243, 'platforms'), problems);
          if ('pushFacts' in object244) {
            readPushFacts(object244.pushFacts, at(where243, 'pushFacts'), problems);
          }
          reportUnknownFields(object244, ['platforms', 'pushFacts'], where243, problems);
        }
        const oneOf245 = object242.answer;
        const where246 = at(path, 'answer');
        if (isPlainObject(oneOf245)) {
          if ('error' in oneOf245) {
            readApiError(oneOf245, where246, problems);
          } else if ('buildIndex' in oneOf245) {
            const object247 = asObject(oneOf245, where246, problems);
            if (object247) {
              expectNumber(object247.buildIndex, at(where246, 'buildIndex'), problems);
              expectString(object247.url, at(where246, 'url'), problems);
              if ('captureDecision' in object247) {
                readPosedCaptureDecision(
                  object247.captureDecision,
                  at(where246, 'captureDecision'),
                  problems
                );
              }
              if ('hasCiToken' in object247) {
                expectBoolean(object247.hasCiToken, at(where246, 'hasCiToken'), problems);
              }
              if ('buildTicket' in object247) {
                expectString(object247.buildTicket, at(where246, 'buildTicket'), problems);
              }
              reportUnknownFields(
                object247,
                ['buildIndex', 'url', 'captureDecision', 'hasCiToken', 'buildTicket'],
                where246,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf245,
              '`ApiError` or `{ buildIndex: number; url: string; captureDecision?: PosedCaptureDecision; hasCiToken?: boolean; buildTicket?: string }`',
              where246,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf245,
            '`ApiError` or `{ buildIndex: number; url: string; captureDecision?: PosedCaptureDecision; hasCiToken?: boolean; buildTicket?: string }`',
            where246,
            problems
          );
        }
        reportUnknownFields(object242, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'joinBuild') {
      const object248 = asObject(oneOf1, path, problems);
      if (object248) {
        expectLiteral(object248.call, 'joinBuild', at(path, 'call'), problems);
        const where249 = at(path, 'with');
        const object250 = asObject(object248.with, where249, problems);
        if (object250) {
          expectString(object250.joinKey, at(where249, 'joinKey'), problems);
          expectString(object250.platform, at(where249, 'platform'), problems);
          if ('pushFacts' in object250) {
            readPushFactsPlatform(object250.pushFacts, at(where249, 'pushFacts'), problems);
          }
          reportUnknownFields(object250, ['joinKey', 'platform', 'pushFacts'], where249, problems);
        }
        const oneOf251 = object248.answer;
        const where252 = at(path, 'answer');
        if (isPlainObject(oneOf251)) {
          if ('error' in oneOf251) {
            readApiError(oneOf251, where252, problems);
          } else if ('buildIndex' in oneOf251) {
            const object253 = asObject(oneOf251, where252, problems);
            if (object253) {
              expectNumber(object253.buildIndex, at(where252, 'buildIndex'), problems);
              expectStringArray(object253.waitingFor, at(where252, 'waitingFor'), problems);
              if ('startedRun' in object253) {
                readStartedRun(object253.startedRun, at(where252, 'startedRun'), problems);
              }
              reportUnknownFields(
                object253,
                ['buildIndex', 'waitingFor', 'startedRun'],
                where252,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf251,
              '`ApiError` or `{ buildIndex: number; waitingFor: string[]; startedRun?: StartedRun }`',
              where252,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf251,
            '`ApiError` or `{ buildIndex: number; waitingFor: string[]; startedRun?: StartedRun }`',
            where252,
            problems
          );
        }
        reportUnknownFields(object248, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'asyncUpload') {
      const object254 = asObject(oneOf1, path, problems);
      if (object254) {
        expectLiteral(object254.call, 'asyncUpload', at(path, 'call'), problems);
        const where255 = at(path, 'with');
        const object256 = asObject(object254.with, where255, problems);
        if (object256) {
          expectNumber(object256.buildIndex, at(where255, 'buildIndex'), problems);
          expectString(object256.platform, at(where255, 'platform'), problems);
          if ('pushFacts' in object256) {
            readPushFactsPlatform(object256.pushFacts, at(where255, 'pushFacts'), problems);
          }
          reportUnknownFields(
            object256,
            ['buildIndex', 'platform', 'pushFacts'],
            where255,
            problems
          );
        }
        const oneOf257 = object254.answer;
        const where258 = at(path, 'answer');
        if (isPlainObject(oneOf257)) {
          if ('error' in oneOf257) {
            readApiError(oneOf257, where258, problems);
          } else if ('couldRunThisBuildRightNow' in oneOf257) {
            const object259 = asObject(oneOf257, where258, problems);
            if (object259) {
              expectBoolean(
                object259.couldRunThisBuildRightNow,
                at(where258, 'couldRunThisBuildRightNow'),
                problems
              );
              if ('startedRun' in object259) {
                readStartedRun(object259.startedRun, at(where258, 'startedRun'), problems);
              }
              reportUnknownFields(
                object259,
                ['couldRunThisBuildRightNow', 'startedRun'],
                where258,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf257,
              '`ApiError` or `{ couldRunThisBuildRightNow: boolean; startedRun?: StartedRun }`',
              where258,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf257,
            '`ApiError` or `{ couldRunThisBuildRightNow: boolean; startedRun?: StartedRun }`',
            where258,
            problems
          );
        }
        reportUnknownFields(object254, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'closeBuild') {
      const object260 = asObject(oneOf1, path, problems);
      if (object260) {
        expectLiteral(object260.call, 'closeBuild', at(path, 'call'), problems);
        const where261 = at(path, 'with');
        const object262 = asObject(object260.with, where261, problems);
        if (object262) {
          expectNumber(object262.buildIndex, at(where261, 'buildIndex'), problems);
          expectString(object262.runError, at(where261, 'runError'), problems);
          reportUnknownFields(object262, ['buildIndex', 'runError'], where261, problems);
        }
        const oneOf263 = object260.answer;
        const where264 = at(path, 'answer');
        if (isPlainObject(oneOf263)) {
          if ('error' in oneOf263) {
            readApiError(oneOf263, where264, problems);
          } else {
            const map265 = asObject(oneOf263, where264, problems);
            if (map265) {
              reportUnknownFields(map265, [], where264, problems);
            }
          }
        } else {
          reportWrongShape(oneOf263, '`ApiError` or an object', where264, problems);
        }
        reportUnknownFields(object260, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'getNextBuildInfo') {
      const object266 = asObject(oneOf1, path, problems);
      if (object266) {
        expectLiteral(object266.call, 'getNextBuildInfo', at(path, 'call'), problems);
        const where267 = at(path, 'with');
        const object268 = asObject(object266.with, where267, problems);
        if (object268) {
          expectStringArray(object268.platforms, at(where267, 'platforms'), problems);
          reportUnknownFields(object268, ['platforms'], where267, problems);
        }
        const oneOf269 = object266.answer;
        const where270 = at(path, 'answer');
        if (isPlainObject(oneOf269)) {
          if ('error' in oneOf269) {
            readApiError(oneOf269, where270, problems);
          } else if ('nextBuildIndex' in oneOf269) {
            readNextBuildInfoAnswer(oneOf269, where270, problems);
          } else {
            reportWrongShape(oneOf269, '`ApiError` or `NextBuildInfoAnswer`', where270, problems);
          }
        } else {
          reportWrongShape(oneOf269, '`ApiError` or `NextBuildInfoAnswer`', where270, problems);
        }
        reportUnknownFields(object266, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'getStagedUploadUrls') {
      const object271 = asObject(oneOf1, path, problems);
      if (object271) {
        expectLiteral(object271.call, 'getStagedUploadUrls', at(path, 'call'), problems);
        const where272 = at(path, 'with');
        const object273 = asObject(object271.with, where272, problems);
        if (object273) {
          expectStringArray(object273.platforms, at(where272, 'platforms'), problems);
          reportUnknownFields(object273, ['platforms'], where272, problems);
        }
        const oneOf274 = object271.answer;
        const where275 = at(path, 'answer');
        if (isPlainObject(oneOf274)) {
          if ('error' in oneOf274) {
            readApiError(oneOf274, where275, problems);
          } else {
            const map276 = asObject(oneOf274, where275, problems);
            if (map276) {
              reportUnknownFields(map276, [], where275, problems);
            }
          }
        } else {
          reportWrongShape(oneOf274, '`ApiError` or an object', where275, problems);
        }
        reportUnknownFields(object271, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'checkStagedGate') {
      const object277 = asObject(oneOf1, path, problems);
      if (object277) {
        expectLiteral(object277.call, 'checkStagedGate', at(path, 'call'), problems);
        const where278 = at(path, 'with');
        const object279 = asObject(object277.with, where278, problems);
        if (object279) {
          expectString(object279.platform, at(where278, 'platform'), problems);
          expectString(object279.baseFingerprint, at(where278, 'baseFingerprint'), problems);
          reportUnknownFields(object279, ['platform', 'baseFingerprint'], where278, problems);
        }
        const oneOf280 = object277.answer;
        const where281 = at(path, 'answer');
        if (isPlainObject(oneOf280)) {
          if ('error' in oneOf280) {
            readApiError(oneOf280, where281, problems);
          } else if ('outcome' in oneOf280) {
            readStagedGateAnswer(oneOf280, where281, problems);
          } else {
            reportWrongShape(oneOf280, '`ApiError` or `StagedGateAnswer`', where281, problems);
          }
        } else {
          reportWrongShape(oneOf280, '`ApiError` or `StagedGateAnswer`', where281, problems);
        }
        reportUnknownFields(object277, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'trackCliInit') {
      const object282 = asObject(oneOf1, path, problems);
      if (object282) {
        expectLiteral(object282.call, 'trackCliInit', at(path, 'call'), problems);
        const where283 = at(path, 'with');
        const object284 = asObject(object282.with, where283, problems);
        if (object284) {
          expectString(object284.event, at(where283, 'event'), problems);
          reportUnknownFields(object284, ['event'], where283, problems);
        }
        const oneOf285 = object282.answer;
        const where286 = at(path, 'answer');
        if (isPlainObject(oneOf285)) {
          if ('error' in oneOf285) {
            readApiError(oneOf285, where286, problems);
          } else if ('sessionId' in oneOf285) {
            const object287 = asObject(oneOf285, where286, problems);
            if (object287) {
              expectString(object287.sessionId, at(where286, 'sessionId'), problems);
              reportUnknownFields(object287, ['sessionId'], where286, problems);
            }
          } else {
            reportWrongShape(oneOf285, '`ApiError` or `{ sessionId: string }`', where286, problems);
          }
        } else {
          reportWrongShape(oneOf285, '`ApiError` or `{ sessionId: string }`', where286, problems);
        }
        reportUnknownFields(object282, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'startCliLogin') {
      const object288 = asObject(oneOf1, path, problems);
      if (object288) {
        expectLiteral(object288.call, 'startCliLogin', at(path, 'call'), problems);
        const where289 = at(path, 'with');
        const map290 = asObject(object288.with, where289, problems);
        if (map290) {
          reportUnknownFields(map290, [], where289, problems);
        }
        const oneOf291 = object288.answer;
        const where292 = at(path, 'answer');
        if (isPlainObject(oneOf291)) {
          if ('error' in oneOf291) {
            readApiError(oneOf291, where292, problems);
          } else if ('loginId' in oneOf291) {
            const object293 = asObject(oneOf291, where292, problems);
            if (object293) {
              expectString(object293.loginId, at(where292, 'loginId'), problems);
              expectString(object293.authorizeUrl, at(where292, 'authorizeUrl'), problems);
              expectString(object293.expiresAt, at(where292, 'expiresAt'), problems);
              reportUnknownFields(
                object293,
                ['loginId', 'authorizeUrl', 'expiresAt'],
                where292,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf291,
              '`ApiError` or `{ loginId: string; authorizeUrl: string; expiresAt: string }`',
              where292,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf291,
            '`ApiError` or `{ loginId: string; authorizeUrl: string; expiresAt: string }`',
            where292,
            problems
          );
        }
        reportUnknownFields(object288, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'pollCliLogin') {
      const object294 = asObject(oneOf1, path, problems);
      if (object294) {
        expectLiteral(object294.call, 'pollCliLogin', at(path, 'call'), problems);
        const where295 = at(path, 'with');
        const object296 = asObject(object294.with, where295, problems);
        if (object296) {
          expectString(object296.loginId, at(where295, 'loginId'), problems);
          reportUnknownFields(object296, ['loginId'], where295, problems);
        }
        const oneOf297 = object294.answer;
        const where298 = at(path, 'answer');
        if (isPlainObject(oneOf297)) {
          if ('error' in oneOf297) {
            readApiError(oneOf297, where298, problems);
          } else if ('email' in oneOf297) {
            const object299 = asObject(oneOf297, where298, problems);
            if (object299) {
              expectLiteral(object299.status, 'approved', at(where298, 'status'), problems);
              expectString(object299.email, at(where298, 'email'), problems);
              expectString(object299.token, at(where298, 'token'), problems);
              reportUnknownFields(object299, ['status', 'email', 'token'], where298, problems);
            }
          } else {
            const object300 = asObject(oneOf297, where298, problems);
            if (object300) {
              expectOneOf(
                object300.status,
                ['pending', 'cancelled', 'expired', 'used'],
                at(where298, 'status'),
                problems
              );
              reportUnknownFields(object300, ['status'], where298, problems);
            }
          }
        } else {
          reportWrongShape(
            oneOf297,
            "`ApiError`, `{ status: 'pending' | 'cancelled' | 'expired' | 'used' }` or `{ status: 'approved'; email: string; token: string }`",
            where298,
            problems
          );
        }
        reportUnknownFields(object294, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'logOutCli') {
      const object301 = asObject(oneOf1, path, problems);
      if (object301) {
        expectLiteral(object301.call, 'logOutCli', at(path, 'call'), problems);
        const where302 = at(path, 'with');
        const map303 = asObject(object301.with, where302, problems);
        if (map303) {
          reportUnknownFields(map303, [], where302, problems);
        }
        const oneOf304 = object301.answer;
        const where305 = at(path, 'answer');
        if (isPlainObject(oneOf304)) {
          if ('error' in oneOf304) {
            readApiError(oneOf304, where305, problems);
          } else {
            const map306 = asObject(oneOf304, where305, problems);
            if (map306) {
              reportUnknownFields(map306, [], where305, problems);
            }
          }
        } else {
          reportWrongShape(oneOf304, '`ApiError` or an object', where305, problems);
        }
        reportUnknownFields(object301, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'sendFeedback') {
      const object307 = asObject(oneOf1, path, problems);
      if (object307) {
        expectLiteral(object307.call, 'sendFeedback', at(path, 'call'), problems);
        const where308 = at(path, 'with');
        const object309 = asObject(object307.with, where308, problems);
        if (object309) {
          expectOneOf(
            object309.kind,
            ['bug', 'missing', 'unclear', 'other'],
            at(where308, 'kind'),
            problems
          );
          expectString(object309.report, at(where308, 'report'), problems);
          reportUnknownFields(object309, ['kind', 'report'], where308, problems);
        }
        const oneOf310 = object307.answer;
        const where311 = at(path, 'answer');
        if (isPlainObject(oneOf310)) {
          if ('error' in oneOf310) {
            readApiError(oneOf310, where311, problems);
          } else if ('reference' in oneOf310) {
            const object312 = asObject(oneOf310, where311, problems);
            if (object312) {
              expectString(object312.reference, at(where311, 'reference'), problems);
              reportUnknownFields(object312, ['reference'], where311, problems);
            }
          } else {
            reportWrongShape(oneOf310, '`ApiError` or `{ reference: string }`', where311, problems);
          }
        } else {
          reportWrongShape(oneOf310, '`ApiError` or `{ reference: string }`', where311, problems);
        }
        reportUnknownFields(object307, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'tradeGitHubIdToken') {
      const object313 = asObject(oneOf1, path, problems);
      if (object313) {
        expectLiteral(object313.call, 'tradeGitHubIdToken', at(path, 'call'), problems);
        const where314 = at(path, 'with');
        const object315 = asObject(object313.with, where314, problems);
        if (object315) {
          expectString(object315.repository, at(where314, 'repository'), problems);
          expectString(object315.teamId, at(where314, 'teamId'), problems);
          reportUnknownFields(object315, ['repository', 'teamId'], where314, problems);
        }
        const oneOf316 = object313.answer;
        const where317 = at(path, 'answer');
        if (isPlainObject(oneOf316)) {
          if ('error' in oneOf316) {
            readApiError(oneOf316, where317, problems);
          } else if ('token' in oneOf316) {
            const object318 = asObject(oneOf316, where317, problems);
            if (object318) {
              expectLiteral(object318.status, 'signed-in', at(where317, 'status'), problems);
              expectString(object318.token, at(where317, 'token'), problems);
              reportUnknownFields(object318, ['status', 'token'], where317, problems);
            }
          } else if ('teamName' in oneOf316) {
            const object319 = asObject(oneOf316, where317, problems);
            if (object319) {
              expectLiteral(object319.status, 'not-connected', at(where317, 'status'), problems);
              expectString(object319.teamName, at(where317, 'teamName'), problems);
              reportUnknownFields(object319, ['status', 'teamName'], where317, problems);
            }
          } else {
            reportWrongShape(
              oneOf316,
              "`ApiError`, `{ status: 'signed-in'; token: string }` or `{ status: 'not-connected'; teamName: string }`",
              where317,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf316,
            "`ApiError`, `{ status: 'signed-in'; token: string }` or `{ status: 'not-connected'; teamName: string }`",
            where317,
            problems
          );
        }
        reportUnknownFields(object313, ['call', 'with', 'answer'], path, problems);
      }
    } else {
      reportUnknownName(
        oneOf1.call,
        [
          'getBuildStatus',
          'getStoriesDiffScope',
          'getBuildReview',
          'getScreensToReview',
          'reviewScreens',
          'answerComment',
          'getNewestBuild',
          'createProject',
          'createTeam',
          'listTeams',
          'listTeamsWebApps',
          'whoAmI',
          'listProjects',
          'openBuild',
          'joinBuild',
          'asyncUpload',
          'closeBuild',
          'getNextBuildInfo',
          'getStagedUploadUrls',
          'checkStagedGate',
          'trackCliInit',
          'startCliLogin',
          'pollCliLogin',
          'logOutCli',
          'sendFeedback',
          'tradeGitHubIdToken',
        ],
        at(path, 'call'),
        problems
      );
    }
  } else {
    reportWrongShape(
      oneOf1,
      "`{ call: 'getBuildStatus'; with: { buildIndex: number }; answer: ApiError | BuildStatusAnswer | null }`, `{ call: 'getStoriesDiffScope'; with: { buildIndex: number; platform: 'android' | 'ios'; after?: string }; answer: ApiError | { isCut: boolean; nextAfter?: string | null; quickCheck?: 'NOT_NEEDED' | 'RUNNING' | 'FINISHED' | 'FAILED' | null; stories: Array<{ storyId: string; deviceId: string; hasDiffScopeData: boolean; state: string; record: { checks: Array<{ answer: string; name: string; tone: string; count?: number | null; isDeciding?: boolean | null }>; reason: string; test: number; changedFiles?: string[] | null; comparedWithTest?: number | null; drawnLines?: Array<{ kind: string; number: number; text: string }> | null; drawnStoryPastRetention?: boolean | null; obstacles?: Array<{ cause: string; name?: string | null }> | null; reachedThrough?: string[] | null; wholeTestFile?: string | null; wholeTestReason?: string | null } | null }> } | null }`, `{ call: 'getBuildReview'; with: { buildIndex: number }; answer: ApiError | { stories: Array<{ viewId?: string; name: string; comments: Array<{ id: string; message: string; author: string | null; createdAt: string; updatedAt: string | null; buildIndex: number; isByAgent?: boolean; tags?: Array<{ n: number; device?: string; testID?: string; label?: string; text?: string; class?: string; path?: number[]; rect?: number[] }>; devices?: Array<{ targetId: string; name: string; osVersion: string; osTheme: string; osLocale: string; osFontScale: string; windowWidth?: number; windowHeight?: number }>; replyToId?: string; isResolved?: boolean; resolvedAt?: string; resolvedBy?: string; isResolvedByAgent?: boolean }>; pictures: Array<{ device: { id: string; osVersion: string; osTheme: string; osLocale: string; osFontScale: string }; status: string; snapshotUrl: string | null; baselineUrl: string | null; comparisonUrl: string | null }> }> } | null }`, `{ call: 'getScreensToReview'; with: { buildIndex: number; storyNames: string[] }; answer: ApiError | { stories: Array<{ viewId: string; name: string; pictures: Array<{ targetId: string; status: string; isWaiting: boolean; isInherited: boolean; device?: { id: string; osVersion: string; osTheme: string; osLocale: string; osFontScale: string }; snapshotUrl?: string | null; baselineUrl?: string | null; comparisonUrl?: string | null }> }> } | null }`, `{ call: 'reviewScreens'; with: { buildIndex: number; status: 'approved' | 'reported'; screens: Array<{ viewId: string; targetId: string }>; comment?: string }; answer: ApiError | { reviewedCount: number; notReviewed: Array<{ viewId: string; targetId: string }>; waitingCount: number; status: string } }`, `{ call: 'answerComment'; with: { buildIndex: number; viewId: string; commentId: string; message: string; isResolved: boolean }; answer: ApiError | Record<string, never> }`, `{ call: 'getNewestBuild'; with: { branchName?: string }; answer: ApiError | { buildIndex: number | null; olderBuildsNotSearched: boolean } | null }`, `{ call: 'createProject'; with: { teamId: string; name: string }; answer: ApiError | { name: string; index: number; projectToken?: string } }`, `{ call: 'createTeam'; with: { name: string }; answer: ApiError | { id: string; name: string } }`, `{ call: 'listTeams'; with: Record<string, never>; answer: ApiError | { teams: Array<{ id: string; name: string; projectCount: number; role: string | null; featureFlags?: { scenes?: boolean; agentSkills?: boolean } }> } }`, `{ call: 'listTeamsWebApps'; with: Record<string, never>; answer: ApiError | { teams: Array<{ id: string; featureFlags?: { webApps?: boolean } }> } }`, `{ call: 'whoAmI'; with: Record<string, never>; answer: ApiError | { name: string; email: string } }`, `{ call: 'listProjects'; with: { teamId: string }; answer: ApiError | { team: { name: string; id: string }; projects: Array<{ index: number; name: string; buildCount: number; mainBranch: string | null }> } }`, `{ call: 'openBuild'; with: { platforms: string[]; pushFacts?: PushFacts }; answer: ApiError | { buildIndex: number; url: string; captureDecision?: PosedCaptureDecision; hasCiToken?: boolean; buildTicket?: string } }`, `{ call: 'joinBuild'; with: { joinKey: string; platform: string; pushFacts?: PushFactsPlatform }; answer: ApiError | { buildIndex: number; waitingFor: string[]; startedRun?: StartedRun } }`, `{ call: 'asyncUpload'; with: { buildIndex: number; platform: string; pushFacts?: PushFactsPlatform }; answer: ApiError | { couldRunThisBuildRightNow: boolean; startedRun?: StartedRun } }`, `{ call: 'closeBuild'; with: { buildIndex: number; runError: string }; answer: ApiError | Record<string, never> }`, `{ call: 'getNextBuildInfo'; with: { platforms: string[] }; answer: ApiError | NextBuildInfoAnswer }`, `{ call: 'getStagedUploadUrls'; with: { platforms: string[] }; answer: ApiError | Record<string, never> }`, `{ call: 'checkStagedGate'; with: { platform: string; baseFingerprint: string }; answer: ApiError | StagedGateAnswer }`, `{ call: 'trackCliInit'; with: { event: string }; answer: ApiError | { sessionId: string } }`, `{ call: 'startCliLogin'; with: Record<string, never>; answer: ApiError | { loginId: string; authorizeUrl: string; expiresAt: string } }`, `{ call: 'pollCliLogin'; with: { loginId: string }; answer: ApiError | { status: 'pending' | 'cancelled' | 'expired' | 'used' } | { status: 'approved'; email: string; token: string } }`, `{ call: 'logOutCli'; with: Record<string, never>; answer: ApiError | Record<string, never> }`, `{ call: 'sendFeedback'; with: { kind: 'bug' | 'missing' | 'unclear' | 'other'; report: string }; answer: ApiError | { reference: string } }` or `{ call: 'tradeGitHubIdToken'; with: { repository: string; teamId: string }; answer: ApiError | { status: 'signed-in'; token: string } | { status: 'not-connected'; teamName: string } }`",
      path,
      problems
    );
  }
}

/** The shape of a `PosedPush`, as `contracts/pose.contract.ts` publishes it. */
function readPosedPush(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.now, at(path, 'now'), problems);
    const where2 = at(path, 'binaries');
    const map3 = asObject(object1.binaries, where2, problems);
    if (map3) {
      for (const key4 of Object.keys(map3)) {
        readPosedBinary(map3[key4], atKey(where2, key4), problems);
      }
    }
    const oneOf5 = object1.fingerprint;
    const where6 = at(path, 'fingerprint');
    if (isPlainObject(oneOf5)) {
      if ('hash' in oneOf5) {
        const object7 = asObject(oneOf5, where6, problems);
        if (object7) {
          expectString(object7.hash, at(where6, 'hash'), problems);
          reportUnknownFields(object7, ['hash'], where6, problems);
        }
      } else if ('unavailable' in oneOf5) {
        const object8 = asObject(oneOf5, where6, problems);
        if (object8) {
          expectString(object8.unavailable, at(where6, 'unavailable'), problems);
          reportUnknownFields(object8, ['unavailable'], where6, problems);
        }
      } else {
        reportWrongShape(
          oneOf5,
          '`{ hash: string }` or `{ unavailable: string }`',
          where6,
          problems
        );
      }
    } else {
      reportWrongShape(oneOf5, '`{ hash: string }` or `{ unavailable: string }`', where6, problems);
    }
    reportUnknownFields(object1, ['now', 'binaries', 'fingerprint'], path, problems);
  }
}

/** The shape of a `PosedAppBuild`, as `contracts/pose.contract.ts` publishes it. */
function readPosedAppBuild(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectOneOf(object1.host, ['macos', 'linux'], at(path, 'host'), problems);
    const where2 = at(path, 'tools');
    const list3 = asArray(object1.tools, where2, problems);
    if (list3) {
      list3.forEach((entry4, index5) => {
        readBuildTool(entry4, atIndex(where2, index5), problems);
      });
    }
    const oneOf6 = object1.java;
    const where7 = at(path, 'java');
    if (typeof oneOf6 === 'number' || oneOf6 === null) {
      // the value is one of these
    } else {
      reportWrongShape(oneOf6, 'a number or `null`', where7, problems);
    }
    if ('iosSchemes' in object1) {
      expectStringArray(object1.iosSchemes, at(path, 'iosSchemes'), problems);
    }
    if ('iosAppSchemes' in object1) {
      expectStringArray(object1.iosAppSchemes, at(path, 'iosAppSchemes'), problems);
    }
    if ('iosAppConfigurations' in object1) {
      expectStringArray(object1.iosAppConfigurations, at(path, 'iosAppConfigurations'), problems);
    }
    if ('iosArchiveConfiguration' in object1) {
      expectString(object1.iosArchiveConfiguration, at(path, 'iosArchiveConfiguration'), problems);
    }
    if ('androidFlavorTasks' in object1) {
      expectStringArray(object1.androidFlavorTasks, at(path, 'androidFlavorTasks'), problems);
    }
    const where8 = at(path, 'platforms');
    const map9 = asObject(object1.platforms, where8, problems);
    if (map9) {
      for (const key10 of Object.keys(map9)) {
        readPosedPlatformBuild(map9[key10], atKey(where8, key10), problems);
      }
    }
    if ('nativeFolderFiles' in object1) {
      const where11 = at(path, 'nativeFolderFiles');
      const map12 = asObject(object1.nativeFolderFiles, where11, problems);
      if (map12) {
        for (const key13 of Object.keys(map12)) {
          expectString(map12[key13], atKey(where11, key13), problems);
        }
      }
    }
    reportUnknownFields(
      object1,
      [
        'host',
        'tools',
        'java',
        'iosSchemes',
        'iosAppSchemes',
        'iosAppConfigurations',
        'iosArchiveConfiguration',
        'androidFlavorTasks',
        'platforms',
        'nativeFolderFiles',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `PosedWorkstation`, as `contracts/pose.contract.ts` publishes it. */
function readPosedWorkstation(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    if ('cli' in object1) {
      expectString(object1.cli, at(path, 'cli'), problems);
    }
    const where2 = at(path, 'install');
    const object3 = asObject(object1.install, where2, problems);
    if (object3) {
      expectString(object3.package, at(where2, 'package'), problems);
      if ('failed' in object3) {
        const where4 = at(where2, 'failed');
        const object5 = asObject(object3.failed, where4, problems);
        if (object5) {
          expectString(object5.stdout, at(where4, 'stdout'), problems);
          expectString(object5.stderr, at(where4, 'stderr'), problems);
          reportUnknownFields(object5, ['stdout', 'stderr'], where4, problems);
        }
      }
      reportUnknownFields(object3, ['package', 'failed'], where2, problems);
    }
    if ('storybook' in object1) {
      const where6 = at(path, 'storybook');
      const object7 = asObject(object1.storybook, where6, problems);
      if (object7) {
        readPosedFiles(object7.wrote, at(where6, 'wrote'), problems);
        if ('failed' in object7) {
          const where8 = at(where6, 'failed');
          const object9 = asObject(object7.failed, where8, problems);
          if (object9) {
            expectOneOf(object9.step, ['installer', 'packages'], at(where8, 'step'), problems);
            expectString(object9.stdout, at(where8, 'stdout'), problems);
            expectString(object9.stderr, at(where8, 'stderr'), problems);
            reportUnknownFields(object9, ['step', 'stdout', 'stderr'], where8, problems);
          }
        }
        reportUnknownFields(object7, ['wrote', 'failed'], where6, problems);
      }
    }
    if ('scenes' in object1) {
      expectOneOf(object1.scenes, ['on', 'off'], at(path, 'scenes'), problems);
    }
    if ('enter' in object1) {
      expectOneOf(object1.enter, ['pressed', 'closed', 'nobody'], at(path, 'enter'), problems);
    }
    if ('sshHostNames' in object1) {
      const where10 = at(path, 'sshHostNames');
      const map11 = asObject(object1.sshHostNames, where10, problems);
      if (map11) {
        for (const key12 of Object.keys(map11)) {
          const oneOf13 = map11[key12];
          const where14 = atKey(where10, key12);
          if (typeof oneOf13 === 'string' || oneOf13 === null) {
            // the value is one of these
          } else {
            reportWrongShape(oneOf13, 'a string or `null`', where14, problems);
          }
        }
      }
    }
    if ('yarnAgeGateMinutes' in object1) {
      expectNumber(object1.yarnAgeGateMinutes, at(path, 'yarnAgeGateMinutes'), problems);
    }
    if ('pnpmVersion' in object1) {
      expectString(object1.pnpmVersion, at(path, 'pnpmVersion'), problems);
    }
    reportUnknownFields(
      object1,
      [
        'cli',
        'install',
        'storybook',
        'scenes',
        'enter',
        'sshHostNames',
        'yarnAgeGateMinutes',
        'pnpmVersion',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `PosedLetterbox`, as `contracts/pose.contract.ts` publishes it. */
function readPosedLetterbox(value: unknown, path: string, problems: string[]): void {
  const oneOf1 = value;
  if (oneOf1 === 'no-bundler' || oneOf1 === 'no-app') {
    // the value is one of these
  } else if (isPlainObject(oneOf1)) {
    if ('stories' in oneOf1) {
      const object2 = asObject(oneOf1, path, problems);
      if (object2) {
        expectStringArray(object2.stories, at(path, 'stories'), problems);
        if ('rendered' in object2) {
          expectOneOf(object2.rendered, ['yes', 'timed-out'], at(path, 'rendered'), problems);
        }
        if ('threw' in object2) {
          const where3 = at(path, 'threw');
          const object4 = asObject(object2.threw, where3, problems);
          if (object4) {
            expectString(object4.name, at(where3, 'name'), problems);
            expectString(object4.message, at(where3, 'message'), problems);
            reportUnknownFields(object4, ['name', 'message'], where3, problems);
          }
        }
        reportUnknownFields(object2, ['stories', 'rendered', 'threw'], path, problems);
      }
    } else if ('scenes' in oneOf1) {
      const object5 = asObject(oneOf1, path, problems);
      if (object5) {
        expectStringArray(object5.scenes, at(path, 'scenes'), problems);
        expectStringArray(object5.route, at(path, 'route'), problems);
        reportUnknownFields(object5, ['scenes', 'route'], path, problems);
      }
    } else {
      reportWrongShape(
        oneOf1,
        "`{ stories: string[]; rendered?: 'yes' | 'timed-out'; threw?: { name: string; message: string } }` or `{ scenes: string[]; route: string[] }`",
        path,
        problems
      );
    }
  } else {
    reportWrongShape(
      oneOf1,
      '`"no-bundler"`, `"no-app"`, `{ stories: string[]; rendered?: \'yes\' | \'timed-out\'; threw?: { name: string; message: string } }` or `{ scenes: string[]; route: string[] }`',
      path,
      problems
    );
  }
}

/** The shape of a `PosedCapture`, as `contracts/pose.contract.ts` publishes it. */
function readPosedCapture(value: unknown, path: string, problems: string[]): void {
  const oneOf1 = value;
  if (oneOf1 === 'no-bundler' || oneOf1 === 'no-app') {
    // the value is one of these
  } else if (isPlainObject(oneOf1)) {
    if ('crashed' in oneOf1) {
      const object2 = asObject(oneOf1, path, problems);
      if (object2) {
        expectStringArray(object2.stories, at(path, 'stories'), problems);
        const where3 = at(path, 'crashed');
        const object4 = asObject(object2.crashed, where3, problems);
        if (object4) {
          if ('name' in object4) {
            expectString(object4.name, at(where3, 'name'), problems);
          }
          if ('message' in object4) {
            expectString(object4.message, at(where3, 'message'), problems);
          }
          reportUnknownFields(object4, ['name', 'message'], where3, problems);
        }
        reportUnknownFields(object2, ['stories', 'crashed'], path, problems);
      }
    } else if ('brokenFiles' in oneOf1) {
      const object5 = asObject(oneOf1, path, problems);
      if (object5) {
        expectStringArray(object5.stories, at(path, 'stories'), problems);
        const where6 = at(path, 'brokenFiles');
        const list7 = asArray(object5.brokenFiles, where6, problems);
        if (list7) {
          list7.forEach((entry8, index9) => {
            readBrokenStoryFile(entry8, atIndex(where6, index9), problems);
          });
        }
        reportUnknownFields(object5, ['stories', 'brokenFiles'], path, problems);
      }
    } else if ('threwAtBoot' in oneOf1) {
      const object10 = asObject(oneOf1, path, problems);
      if (object10) {
        expectStringArray(object10.scenes, at(path, 'scenes'), problems);
        const where11 = at(path, 'threwAtBoot');
        const object12 = asObject(object10.threwAtBoot, where11, problems);
        if (object12) {
          expectString(object12.name, at(where11, 'name'), problems);
          expectString(object12.message, at(where11, 'message'), problems);
          expectString(object12.file, at(where11, 'file'), problems);
          expectNumber(object12.line, at(where11, 'line'), problems);
          reportUnknownFields(object12, ['name', 'message', 'file', 'line'], where11, problems);
        }
        reportUnknownFields(object10, ['scenes', 'threwAtBoot'], path, problems);
      }
    } else if ('bundleFailure' in oneOf1) {
      const object13 = asObject(oneOf1, path, problems);
      if (object13) {
        expectStringArray(object13.scenes, at(path, 'scenes'), problems);
        const where14 = at(path, 'bundleFailure');
        const object15 = asObject(object13.bundleFailure, where14, problems);
        if (object15) {
          expectOneOf(
            object15.kind,
            ['other', 'syntax', 'unresolved-import'],
            at(where14, 'kind'),
            problems
          );
          expectString(object15.message, at(where14, 'message'), problems);
          if ('file' in object15) {
            expectString(object15.file, at(where14, 'file'), problems);
          }
          if ('line' in object15) {
            expectNumber(object15.line, at(where14, 'line'), problems);
          }
          if ('column' in object15) {
            expectNumber(object15.column, at(where14, 'column'), problems);
          }
          if ('frame' in object15) {
            expectStringArray(object15.frame, at(where14, 'frame'), problems);
          }
          if ('importPath' in object15) {
            expectString(object15.importPath, at(where14, 'importPath'), problems);
          }
          if ('knownToTheTypeCheck' in object15) {
            expectString(
              object15.knownToTheTypeCheck,
              at(where14, 'knownToTheTypeCheck'),
              problems
            );
          }
          reportUnknownFields(
            object15,
            [
              'kind',
              'message',
              'file',
              'line',
              'column',
              'frame',
              'importPath',
              'knownToTheTypeCheck',
            ],
            where14,
            problems
          );
        }
        reportUnknownFields(object13, ['scenes', 'bundleFailure'], path, problems);
      }
    } else if ('playDone' in oneOf1) {
      const object16 = asObject(oneOf1, path, problems);
      if (object16) {
        expectStringArray(object16.scenes, at(path, 'scenes'), problems);
        expectStringArray(object16.route, at(path, 'route'), problems);
        expectNumber(object16.bootMs, at(path, 'bootMs'), problems);
        expectNumber(object16.reachedMs, at(path, 'reachedMs'), problems);
        const where17 = at(path, 'playDone');
        const list18 = asArray(object16.playDone, where17, problems);
        if (list18) {
          list18.forEach((entry19, index20) => {
            readPosedPlayStep(entry19, atIndex(where17, index20), problems);
          });
        }
        const oneOf21 = object16.targetMissing;
        const where22 = at(path, 'targetMissing');
        if (isPlainObject(oneOf21)) {
          if ('tap' in oneOf21) {
            const object23 = asObject(oneOf21, where22, problems);
            if (object23) {
              expectString(object23.tap, at(where22, 'tap'), problems);
              expectNumber(object23.limitMs, at(where22, 'limitMs'), problems);
              reportUnknownFields(object23, ['tap', 'limitMs'], where22, problems);
            }
          } else if ('longPress' in oneOf21) {
            const object24 = asObject(oneOf21, where22, problems);
            if (object24) {
              expectString(object24.longPress, at(where22, 'longPress'), problems);
              expectNumber(object24.limitMs, at(where22, 'limitMs'), problems);
              reportUnknownFields(object24, ['longPress', 'limitMs'], where22, problems);
            }
          } else if ('type' in oneOf21) {
            const object25 = asObject(oneOf21, where22, problems);
            if (object25) {
              expectString(object25.type, at(where22, 'type'), problems);
              expectNumber(object25.limitMs, at(where22, 'limitMs'), problems);
              reportUnknownFields(object25, ['type', 'limitMs'], where22, problems);
            }
          } else if ('swipe' in oneOf21) {
            const object26 = asObject(oneOf21, where22, problems);
            if (object26) {
              expectString(object26.swipe, at(where22, 'swipe'), problems);
              expectOneOf(
                object26.direction,
                ['left', 'right', 'up', 'down'],
                at(where22, 'direction'),
                problems
              );
              expectNumber(object26.limitMs, at(where22, 'limitMs'), problems);
              reportUnknownFields(object26, ['swipe', 'direction', 'limitMs'], where22, problems);
            }
          } else {
            reportWrongShape(
              oneOf21,
              "`{ tap: string; limitMs: number }`, `{ longPress: string; limitMs: number }`, `{ type: string; limitMs: number }` or `{ swipe: string; direction: 'left' | 'right' | 'up' | 'down'; limitMs: number }`",
              where22,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf21,
            "`{ tap: string; limitMs: number }`, `{ longPress: string; limitMs: number }`, `{ type: string; limitMs: number }` or `{ swipe: string; direction: 'left' | 'right' | 'up' | 'down'; limitMs: number }`",
            where22,
            problems
          );
        }
        reportUnknownFields(
          object16,
          ['scenes', 'route', 'bootMs', 'reachedMs', 'playDone', 'targetMissing'],
          path,
          problems
        );
      }
    } else if ('everyScene' in oneOf1) {
      const object27 = asObject(oneOf1, path, problems);
      if (object27) {
        expectStringArray(object27.scenes, at(path, 'scenes'), problems);
        const where28 = at(path, 'everyScene');
        const list29 = asArray(object27.everyScene, where28, problems);
        if (list29) {
          list29.forEach((entry30, index31) => {
            readPosedSceneRun(entry30, atIndex(where28, index31), problems);
          });
        }
        reportUnknownFields(object27, ['scenes', 'everyScene'], path, problems);
      }
    } else if ('play' in oneOf1) {
      const object32 = asObject(oneOf1, path, problems);
      if (object32) {
        expectStringArray(object32.scenes, at(path, 'scenes'), problems);
        expectStringArray(object32.route, at(path, 'route'), problems);
        expectNumber(object32.bootMs, at(path, 'bootMs'), problems);
        expectNumber(object32.reachedMs, at(path, 'reachedMs'), problems);
        const where33 = at(path, 'play');
        const list34 = asArray(object32.play, where33, problems);
        if (list34) {
          list34.forEach((entry35, index36) => {
            readPosedPlayStep(entry35, atIndex(where33, index36), problems);
          });
        }
        const oneOf37 = object32.settled;
        const where38 = at(path, 'settled');
        if (oneOf37 === 'timed-out') {
          // the value is one of these
        } else if (isPlainObject(oneOf37)) {
          const object39 = asObject(oneOf37, where38, problems);
          if (object39) {
            expectNumber(object39.ms, at(where38, 'ms'), problems);
            expectNumber(object39.frames, at(where38, 'frames'), problems);
            reportUnknownFields(object39, ['ms', 'frames'], where38, problems);
          }
        } else {
          reportWrongShape(
            oneOf37,
            '`"timed-out"` or `{ ms: number; frames: number }`',
            where38,
            problems
          );
        }
        if ('changing' in object32) {
          expectStringArray(object32.changing, at(path, 'changing'), problems);
        }
        if ('unanswered' in object32) {
          const where40 = at(path, 'unanswered');
          const list41 = asArray(object32.unanswered, where40, problems);
          if (list41) {
            list41.forEach((entry42, index43) => {
              readPosedRefused(entry42, atIndex(where40, index43), problems);
            });
          }
        }
        readPosedView(object32.tree, at(path, 'tree'), problems);
        if ('threw' in object32) {
          const where44 = at(path, 'threw');
          const object45 = asObject(object32.threw, where44, problems);
          if (object45) {
            expectString(object45.name, at(where44, 'name'), problems);
            expectString(object45.message, at(where44, 'message'), problems);
            if ('file' in object45) {
              expectString(object45.file, at(where44, 'file'), problems);
            }
            if ('line' in object45) {
              expectNumber(object45.line, at(where44, 'line'), problems);
            }
            reportUnknownFields(object45, ['name', 'message', 'file', 'line'], where44, problems);
          }
        }
        if ('answerFindings' in object32) {
          const where46 = at(path, 'answerFindings');
          const list47 = asArray(object32.answerFindings, where46, problems);
          if (list47) {
            list47.forEach((entry48, index49) => {
              readAnswerFinding(entry48, atIndex(where46, index49), problems);
            });
          }
        }
        if ('loggedErrors' in object32) {
          const where50 = at(path, 'loggedErrors');
          const object51 = asObject(object32.loggedErrors, where50, problems);
          if (object51) {
            const where52 = at(where50, 'messages');
            const list53 = asArray(object51.messages, where52, problems);
            if (list53) {
              list53.forEach((entry54, index55) => {
                const where56 = atIndex(where52, index55);
                const object57 = asObject(entry54, where56, problems);
                if (object57) {
                  expectString(object57.message, at(where56, 'message'), problems);
                  expectNumber(object57.times, at(where56, 'times'), problems);
                  reportUnknownFields(object57, ['message', 'times'], where56, problems);
                }
              });
            }
            expectNumber(object51.moreLeftOut, at(where50, 'moreLeftOut'), problems);
            reportUnknownFields(object51, ['messages', 'moreLeftOut'], where50, problems);
          }
        }
        if ('mockNotApplied' in object32) {
          const where58 = at(path, 'mockNotApplied');
          const list59 = asArray(object32.mockNotApplied, where58, problems);
          if (list59) {
            list59.forEach((entry60, index61) => {
              const where62 = atIndex(where58, index61);
              const object63 = asObject(entry60, where62, problems);
              if (object63) {
                expectString(object63.module, at(where62, 'module'), problems);
                if ('why' in object63) {
                  expectLiteral(
                    object63.why,
                    'bundler-had-not-seen-it',
                    at(where62, 'why'),
                    problems
                  );
                }
                reportUnknownFields(object63, ['module', 'why'], where62, problems);
              }
            });
          }
        }
        if ('letThrough' in object32) {
          const where64 = at(path, 'letThrough');
          const list65 = asArray(object32.letThrough, where64, problems);
          if (list65) {
            list65.forEach((entry66, index67) => {
              readUnansweredRequest(entry66, atIndex(where64, index67), problems);
            });
          }
        }
        if ('phoneNotApplied' in object32) {
          const where68 = at(path, 'phoneNotApplied');
          const list69 = asArray(object32.phoneNotApplied, where68, problems);
          if (list69) {
            list69.forEach((entry70, index71) => {
              readPhoneNotApplied(entry70, atIndex(where68, index71), problems);
            });
          }
        }
        reportUnknownFields(
          object32,
          [
            'scenes',
            'route',
            'bootMs',
            'reachedMs',
            'play',
            'settled',
            'changing',
            'unanswered',
            'tree',
            'threw',
            'answerFindings',
            'loggedErrors',
            'mockNotApplied',
            'letThrough',
            'phoneNotApplied',
          ],
          path,
          problems
        );
      }
    } else if ('ready' in oneOf1) {
      const object72 = asObject(oneOf1, path, problems);
      if (object72) {
        expectStringArray(object72.scenes, at(path, 'scenes'), problems);
        expectString(object72.ready, at(path, 'ready'), problems);
        expectStringArray(object72.stayedOn, at(path, 'stayedOn'), problems);
        if ('stillReal' in object72) {
          expectStringArray(object72.stillReal, at(path, 'stillReal'), problems);
        }
        if ('unanswered' in object72) {
          const where73 = at(path, 'unanswered');
          const list74 = asArray(object72.unanswered, where73, problems);
          if (list74) {
            list74.forEach((entry75, index76) => {
              readPosedRefused(entry75, atIndex(where73, index76), problems);
            });
          }
        }
        if ('threw' in object72) {
          const where77 = at(path, 'threw');
          const object78 = asObject(object72.threw, where77, problems);
          if (object78) {
            expectString(object78.name, at(where77, 'name'), problems);
            expectString(object78.message, at(where77, 'message'), problems);
            if ('file' in object78) {
              expectString(object78.file, at(where77, 'file'), problems);
            }
            if ('line' in object78) {
              expectNumber(object78.line, at(where77, 'line'), problems);
            }
            reportUnknownFields(object78, ['name', 'message', 'file', 'line'], where77, problems);
          }
        }
        if ('answerFindings' in object72) {
          const where79 = at(path, 'answerFindings');
          const list80 = asArray(object72.answerFindings, where79, problems);
          if (list80) {
            list80.forEach((entry81, index82) => {
              readAnswerFinding(entry81, atIndex(where79, index82), problems);
            });
          }
        }
        if ('loggedErrors' in object72) {
          const where83 = at(path, 'loggedErrors');
          const object84 = asObject(object72.loggedErrors, where83, problems);
          if (object84) {
            const where85 = at(where83, 'messages');
            const list86 = asArray(object84.messages, where85, problems);
            if (list86) {
              list86.forEach((entry87, index88) => {
                const where89 = atIndex(where85, index88);
                const object90 = asObject(entry87, where89, problems);
                if (object90) {
                  expectString(object90.message, at(where89, 'message'), problems);
                  expectNumber(object90.times, at(where89, 'times'), problems);
                  reportUnknownFields(object90, ['message', 'times'], where89, problems);
                }
              });
            }
            expectNumber(object84.moreLeftOut, at(where83, 'moreLeftOut'), problems);
            reportUnknownFields(object84, ['messages', 'moreLeftOut'], where83, problems);
          }
        }
        if ('mockNotApplied' in object72) {
          const where91 = at(path, 'mockNotApplied');
          const list92 = asArray(object72.mockNotApplied, where91, problems);
          if (list92) {
            list92.forEach((entry93, index94) => {
              const where95 = atIndex(where91, index94);
              const object96 = asObject(entry93, where95, problems);
              if (object96) {
                expectString(object96.module, at(where95, 'module'), problems);
                if ('why' in object96) {
                  expectLiteral(
                    object96.why,
                    'bundler-had-not-seen-it',
                    at(where95, 'why'),
                    problems
                  );
                }
                reportUnknownFields(object96, ['module', 'why'], where95, problems);
              }
            });
          }
        }
        if ('letThrough' in object72) {
          const where97 = at(path, 'letThrough');
          const list98 = asArray(object72.letThrough, where97, problems);
          if (list98) {
            list98.forEach((entry99, index100) => {
              readUnansweredRequest(entry99, atIndex(where97, index100), problems);
            });
          }
        }
        if ('phoneNotApplied' in object72) {
          const where101 = at(path, 'phoneNotApplied');
          const list102 = asArray(object72.phoneNotApplied, where101, problems);
          if (list102) {
            list102.forEach((entry103, index104) => {
              readPhoneNotApplied(entry103, atIndex(where101, index104), problems);
            });
          }
        }
        if ('crashCause' in object72) {
          const where105 = at(path, 'crashCause');
          const object106 = asObject(object72.crashCause, where105, problems);
          if (object106) {
            expectString(object106.dataPath, at(where105, 'dataPath'), problems);
            expectString(object106.gave, at(where105, 'gave'), problems);
            expectString(object106.appExpects, at(where105, 'appExpects'), problems);
            reportUnknownFields(object106, ['dataPath', 'gave', 'appExpects'], where105, problems);
          }
        }
        if ('lastRun' in object72) {
          readLastRun(object72.lastRun, at(path, 'lastRun'), problems);
        }
        if ('screen' in object72) {
          const where107 = at(path, 'screen');
          const object108 = asObject(object72.screen, where107, problems);
          if (object108) {
            expectStringArray(object108.words, at(where107, 'words'), problems);
            expectNumber(object108.views, at(where107, 'views'), problems);
            reportUnknownFields(object108, ['words', 'views'], where107, problems);
          }
        }
        if ('endedEarly' in object72) {
          const where109 = at(path, 'endedEarly');
          const object110 = asObject(object72.endedEarly, where109, problems);
          if (object110) {
            expectNumber(object110.afterMs, at(where109, 'afterMs'), problems);
            expectOneOf(
              object110.stuckOn,
              ['consent', 'sign-in'],
              at(where109, 'stuckOn'),
              problems
            );
            if ('button' in object110) {
              expectString(object110.button, at(where109, 'button'), problems);
            }
            reportUnknownFields(object110, ['afterMs', 'stuckOn', 'button'], where109, problems);
          }
        }
        reportUnknownFields(
          object72,
          [
            'scenes',
            'ready',
            'stayedOn',
            'stillReal',
            'unanswered',
            'threw',
            'answerFindings',
            'loggedErrors',
            'mockNotApplied',
            'letThrough',
            'phoneNotApplied',
            'crashCause',
            'lastRun',
            'screen',
            'endedEarly',
          ],
          path,
          problems
        );
      }
    } else {
      const object111 = asObject(oneOf1, path, problems);
      if (object111) {
        expectStringArray(object111.stories, at(path, 'stories'), problems);
        const oneOf112 = object111.settled;
        const where113 = at(path, 'settled');
        if (oneOf112 === 'timed-out') {
          // the value is one of these
        } else if (isPlainObject(oneOf112)) {
          const object114 = asObject(oneOf112, where113, problems);
          if (object114) {
            expectNumber(object114.ms, at(where113, 'ms'), problems);
            expectNumber(object114.frames, at(where113, 'frames'), problems);
            reportUnknownFields(object114, ['ms', 'frames'], where113, problems);
          }
        } else {
          reportWrongShape(
            oneOf112,
            '`"timed-out"` or `{ ms: number; frames: number }`',
            where113,
            problems
          );
        }
        if ('changing' in object111) {
          expectStringArray(object111.changing, at(path, 'changing'), problems);
        }
        if ('stillReal' in object111) {
          expectStringArray(object111.stillReal, at(path, 'stillReal'), problems);
        }
        if ('unanswered' in object111) {
          const where115 = at(path, 'unanswered');
          const list116 = asArray(object111.unanswered, where115, problems);
          if (list116) {
            list116.forEach((entry117, index118) => {
              readUnansweredRequest(entry117, atIndex(where115, index118), problems);
            });
          }
        }
        if ('threw' in object111) {
          const where119 = at(path, 'threw');
          const object120 = asObject(object111.threw, where119, problems);
          if (object120) {
            expectString(object120.name, at(where119, 'name'), problems);
            expectString(object120.message, at(where119, 'message'), problems);
            reportUnknownFields(object120, ['name', 'message'], where119, problems);
          }
        }
        if ('parts' in object111) {
          expectNumber(object111.parts, at(path, 'parts'), problems);
        }
        if ('hasNetworkImage' in object111) {
          expectBoolean(object111.hasNetworkImage, at(path, 'hasNetworkImage'), problems);
        }
        readPosedView(object111.tree, at(path, 'tree'), problems);
        reportUnknownFields(
          object111,
          [
            'stories',
            'settled',
            'changing',
            'stillReal',
            'unanswered',
            'threw',
            'parts',
            'hasNetworkImage',
            'tree',
          ],
          path,
          problems
        );
      }
    }
  } else {
    reportWrongShape(
      oneOf1,
      "`\"no-bundler\"`, `\"no-app\"`, `{ stories: string[]; crashed: { name?: string; message?: string } }`, `{ stories: string[]; brokenFiles: BrokenStoryFile[] }`, `{ stories: string[]; settled: 'timed-out' | { ms: number; frames: number }; changing?: string[]; stillReal?: string[]; unanswered?: UnansweredRequest[]; threw?: { name: string; message: string }; parts?: number; hasNetworkImage?: boolean; tree: PosedView }`, `{ scenes: string[]; threwAtBoot: { name: string; message: string; file: string; line: number } }`, `{ scenes: string[]; bundleFailure: { kind: 'other' | 'syntax' | 'unresolved-import'; message: string; file?: string; line?: number; column?: number; frame?: string[]; importPath?: string; knownToTheTypeCheck?: string } }`, `{ scenes: string[]; route: string[]; bootMs: number; reachedMs: number; playDone: PosedPlayStep[]; targetMissing: { tap: string; limitMs: number } | { longPress: string; limitMs: number } | { type: string; limitMs: number } | { swipe: string; direction: 'left' | 'right' | 'up' | 'down'; limitMs: number } }`, `{ scenes: string[]; everyScene: PosedSceneRun[] }`, `{ scenes: string[]; route: string[]; bootMs: number; reachedMs: number; play: PosedPlayStep[]; settled: 'timed-out' | { ms: number; frames: number }; changing?: string[]; unanswered?: PosedRefused[]; tree: PosedView; threw?: { name: string; message: string; file?: string; line?: number }; answerFindings?: AnswerFinding[]; loggedErrors?: { messages: Array<{ message: string; times: number }>; moreLeftOut: number }; mockNotApplied?: Array<{ module: string; why?: 'bundler-had-not-seen-it' }>; letThrough?: UnansweredRequest[]; phoneNotApplied?: PhoneNotApplied[] }` or `{ scenes: string[]; ready: string; stayedOn: string[]; stillReal?: string[]; unanswered?: PosedRefused[]; threw?: { name: string; message: string; file?: string; line?: number }; answerFindings?: AnswerFinding[]; loggedErrors?: { messages: Array<{ message: string; times: number }>; moreLeftOut: number }; mockNotApplied?: Array<{ module: string; why?: 'bundler-had-not-seen-it' }>; letThrough?: UnansweredRequest[]; phoneNotApplied?: PhoneNotApplied[]; crashCause?: { dataPath: string; gave: string; appExpects: string }; lastRun?: LastRun; screen?: { words: string[]; views: number }; endedEarly?: { afterMs: number; stuckOn: 'consent' | 'sign-in'; button?: string } }`",
      path,
      problems
    );
  }
}

/** The shape of a `PosedCoverage`, as `contracts/pose.contract.ts` publishes it. */
function readPosedCoverage(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectNumber(object1.components, at(path, 'components'), problems);
    const where2 = at(path, 'gaps');
    const list3 = asArray(object1.gaps, where2, problems);
    if (list3) {
      list3.forEach((entry4, index5) => {
        const where6 = atIndex(where2, index5);
        const object7 = asObject(entry4, where6, problems);
        if (object7) {
          expectString(object7.name, at(where6, 'name'), problems);
          expectString(object7.file, at(where6, 'file'), problems);
          expectNumber(object7.importedBy, at(where6, 'importedBy'), problems);
          if ('excluded' in object7) {
            expectLiteral(object7.excluded, true, at(where6, 'excluded'), problems);
          }
          reportUnknownFields(
            object7,
            ['name', 'file', 'importedBy', 'excluded'],
            where6,
            problems
          );
        }
      });
    }
    if ('props' in object1) {
      const where8 = at(path, 'props');
      const object9 = asObject(object1.props, where8, problems);
      if (object9) {
        expectNumber(object9.storyFiles, at(where8, 'storyFiles'), problems);
        const where10 = at(where8, 'components');
        const list11 = asArray(object9.components, where10, problems);
        if (list11) {
          list11.forEach((entry12, index13) => {
            const where14 = atIndex(where10, index13);
            const object15 = asObject(entry12, where14, problems);
            if (object15) {
              expectString(object15.name, at(where14, 'name'), problems);
              expectString(object15.file, at(where14, 'file'), problems);
              const where16 = at(where14, 'props');
              const list17 = asArray(object15.props, where16, problems);
              if (list17) {
                list17.forEach((entry18, index19) => {
                  const where20 = atIndex(where16, index19);
                  const object21 = asObject(entry18, where20, problems);
                  if (object21) {
                    expectString(object21.prop, at(where20, 'prop'), problems);
                    expectNumber(object21.allowed, at(where20, 'allowed'), problems);
                    expectNumber(object21.set, at(where20, 'set'), problems);
                    if ('missing' in object21) {
                      expectStringArray(object21.missing, at(where20, 'missing'), problems);
                    }
                    reportUnknownFields(
                      object21,
                      ['prop', 'allowed', 'set', 'missing'],
                      where20,
                      problems
                    );
                  }
                });
              }
              reportUnknownFields(object15, ['name', 'file', 'props'], where14, problems);
            }
          });
        }
        reportUnknownFields(object9, ['storyFiles', 'components'], where8, problems);
      }
    }
    reportUnknownFields(object1, ['components', 'gaps', 'props'], path, problems);
  }
}

/** The shape of a `PosedBrowser`, as `contracts/pose.contract.ts` publishes it. */
function readPosedBrowser(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectBoolean(object1.opened, at(path, 'opened'), problems);
    reportUnknownFields(object1, ['opened'], path, problems);
  }
}

/** The shape of a `PosedLocalServer`, as `contracts/pose.contract.ts` publishes it. */
function readPosedLocalServer(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectNumber(object1.port, at(path, 'port'), problems);
    if ('watched' in object1) {
      expectBoolean(object1.watched, at(path, 'watched'), problems);
    }
    reportUnknownFields(object1, ['port', 'watched'], path, problems);
  }
}

/** The shape of a `PosedLogins`, as `contracts/pose.contract.ts` publishes it. */
function readPosedLogins(value: unknown, path: string, problems: string[]): void {
  const map1 = asObject(value, path, problems);
  if (map1) {
    for (const key2 of Object.keys(map1)) {
      const where3 = atKey(path, key2);
      const object4 = asObject(map1[key2], where3, problems);
      if (object4) {
        expectString(object4.email, at(where3, 'email'), problems);
        expectString(object4.token, at(where3, 'token'), problems);
        reportUnknownFields(object4, ['email', 'token'], where3, problems);
      }
    }
  }
}

/** The shape of a `ApiError`, as `contracts/pose.contract.ts` publishes it. */
function readApiError(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.error, at(path, 'error'), problems);
    if ('errorName' in object1) {
      expectOneOf(
        object1.errorName,
        [
          'TeamNotFoundError',
          'ListTeamsAuthError',
          'CreateTeamAuthError',
          'ListProjectsAuthError',
          'CreateProjectAuthError',
          'CreateProjectNameTooLongError',
        ],
        at(path, 'errorName'),
        problems
      );
    }
    if ('cause' in object1) {
      const where2 = at(path, 'cause');
      const object3 = asObject(object1.cause, where2, problems);
      if (object3) {
        expectString(object3.code, at(where2, 'code'), problems);
        reportUnknownFields(object3, ['code'], where2, problems);
      }
    }
    reportUnknownFields(object1, ['error', 'errorName', 'cause'], path, problems);
  }
}

/** The shape of a `BuildStatusAnswer`, as `contracts/pose.contract.ts` publishes it. */
function readBuildStatusAnswer(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectOneOf(
      object1.runStatus,
      ['canceled', 'error', 'finished', 'inProgress', 'queued', 'waiting'],
      at(path, 'runStatus'),
      problems
    );
    if ('showsOnlyBranchChanges' in object1) {
      expectBoolean(object1.showsOnlyBranchChanges, at(path, 'showsOnlyBranchChanges'), problems);
    }
    if ('status' in object1) {
      expectOneOf(
        object1.status,
        ['approved', 'noChanges', 'reported', 'unreviewed'],
        at(path, 'status'),
        problems
      );
    }
    if ('viewStatusesCount' in object1) {
      const where2 = at(path, 'viewStatusesCount');
      const object3 = asObject(object1.viewStatusesCount, where2, problems);
      if (object3) {
        expectNumber(object3.approved, at(where2, 'approved'), problems);
        expectNumber(object3.noChanges, at(where2, 'noChanges'), problems);
        expectNumber(object3.reported, at(where2, 'reported'), problems);
        expectNumber(object3.unreviewed, at(where2, 'unreviewed'), problems);
        reportUnknownFields(
          object3,
          ['approved', 'noChanges', 'reported', 'unreviewed'],
          where2,
          problems
        );
      }
    }
    if ('runError' in object1) {
      const oneOf4 = object1.runError;
      const where5 = at(path, 'runError');
      if (typeof oneOf4 === 'string' || oneOf4 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf4, 'a string or `null`', where5, problems);
      }
    }
    if ('runErrorPlatform' in object1) {
      const oneOf6 = object1.runErrorPlatform;
      const where7 = at(path, 'runErrorPlatform');
      if (oneOf6 === 'android' || oneOf6 === 'ios' || oneOf6 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf6, '`"android"`, `"ios"` or `null`', where7, problems);
      }
    }
    if ('runErrorReason' in object1) {
      const oneOf8 = object1.runErrorReason;
      const where9 = at(path, 'runErrorReason');
      if (oneOf8 === 'appFailedToStart' || oneOf8 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf8, '`"appFailedToStart"` or `null`', where9, problems);
      }
    }
    if ('runErrorMessage' in object1) {
      const oneOf10 = object1.runErrorMessage;
      const where11 = at(path, 'runErrorMessage');
      if (typeof oneOf10 === 'string' || oneOf10 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf10, 'a string or `null`', where11, problems);
      }
    }
    if ('diffScopeInfo' in object1) {
      const where12 = at(path, 'diffScopeInfo');
      const object13 = asObject(object1.diffScopeInfo, where12, problems);
      if (object13) {
        if ('capturedSnapshotCount' in object13) {
          expectNumber(
            object13.capturedSnapshotCount,
            at(where12, 'capturedSnapshotCount'),
            problems
          );
        }
        if ('inheritedSnapshotCount' in object13) {
          expectNumber(
            object13.inheritedSnapshotCount,
            at(where12, 'inheritedSnapshotCount'),
            problems
          );
        }
        if ('platforms' in object13) {
          const where14 = at(where12, 'platforms');
          const object15 = asObject(object13.platforms, where14, problems);
          if (object15) {
            if ('android' in object15) {
              const where16 = at(where14, 'android');
              const object17 = asObject(object15.android, where16, problems);
              if (object17) {
                if ('reason' in object17) {
                  expectString(object17.reason, at(where16, 'reason'), problems);
                }
                reportUnknownFields(object17, ['reason'], where16, problems);
              }
            }
            if ('ios' in object15) {
              const where18 = at(where14, 'ios');
              const object19 = asObject(object15.ios, where18, problems);
              if (object19) {
                if ('reason' in object19) {
                  expectString(object19.reason, at(where18, 'reason'), problems);
                }
                reportUnknownFields(object19, ['reason'], where18, problems);
              }
            }
            reportUnknownFields(object15, ['android', 'ios'], where14, problems);
          }
        }
        reportUnknownFields(
          object13,
          ['capturedSnapshotCount', 'inheritedSnapshotCount', 'platforms'],
          where12,
          problems
        );
      }
    }
    if ('gitInfo' in object1) {
      const where20 = at(path, 'gitInfo');
      const object21 = asObject(object1.gitInfo, where20, problems);
      if (object21) {
        expectString(object21.branchName, at(where20, 'branchName'), problems);
        expectString(object21.commitHash, at(where20, 'commitHash'), problems);
        if ('isDirty' in object21) {
          const oneOf22 = object21.isDirty;
          const where23 = at(where20, 'isDirty');
          if (typeof oneOf22 === 'boolean' || oneOf22 === null) {
            // the value is one of these
          } else {
            reportWrongShape(oneOf22, 'true/false or `null`', where23, problems);
          }
        }
        reportUnknownFields(object21, ['branchName', 'commitHash', 'isDirty'], where20, problems);
      }
    }
    if ('mainBranch' in object1) {
      const oneOf24 = object1.mainBranch;
      const where25 = at(path, 'mainBranch');
      if (typeof oneOf24 === 'string' || oneOf24 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf24, 'a string or `null`', where25, problems);
      }
    }
    if ('ciRun' in object1) {
      const oneOf26 = object1.ciRun;
      const where27 = at(path, 'ciRun');
      if (oneOf26 === null) {
        // the value is one of these
      } else if (isPlainObject(oneOf26)) {
        const object28 = asObject(oneOf26, where27, problems);
        if (object28) {
          expectString(object28.provider, at(where27, 'provider'), problems);
          expectString(object28.runId, at(where27, 'runId'), problems);
          reportUnknownFields(object28, ['provider', 'runId'], where27, problems);
        }
      } else {
        reportWrongShape(
          oneOf26,
          '`{ provider: string; runId: string }` or `null`',
          where27,
          problems
        );
      }
    }
    if ('devices' in object1) {
      const oneOf29 = object1.devices;
      const where30 = at(path, 'devices');
      if (oneOf29 === null) {
        // the value is one of these
      } else if (Array.isArray(oneOf29)) {
        const list31 = asArray(oneOf29, where30, problems);
        if (list31) {
          list31.forEach((entry32, index33) => {
            const where34 = atIndex(where30, index33);
            const object35 = asObject(entry32, where34, problems);
            if (object35) {
              expectString(object35.id, at(where34, 'id'), problems);
              expectString(object35.osVersion, at(where34, 'osVersion'), problems);
              expectOneOf(
                object35.platform,
                ['android', 'ios', 'web'],
                at(where34, 'platform'),
                problems
              );
              reportUnknownFields(object35, ['id', 'osVersion', 'platform'], where34, problems);
            }
          });
        }
      } else {
        reportWrongShape(
          oneOf29,
          "`Array<{ id: string; osVersion: string; platform: 'android' | 'ios' | 'web' }>` or `null`",
          where30,
          problems
        );
      }
    }
    if ('platforms' in object1) {
      const oneOf36 = object1.platforms;
      const where37 = at(path, 'platforms');
      if (oneOf36 === null) {
        // the value is one of these
      } else if (isPlainObject(oneOf36)) {
        const object38 = asObject(oneOf36, where37, problems);
        if (object38) {
          if ('android' in object38) {
            const oneOf39 = object38.android;
            const where40 = at(where37, 'android');
            if (oneOf39 === null) {
              // the value is one of these
            } else if (isPlainObject(oneOf39)) {
              readBuildStatusPlatform(oneOf39, where40, problems);
            } else {
              reportWrongShape(oneOf39, '`BuildStatusPlatform` or `null`', where40, problems);
            }
          }
          if ('ios' in object38) {
            const oneOf41 = object38.ios;
            const where42 = at(where37, 'ios');
            if (oneOf41 === null) {
              // the value is one of these
            } else if (isPlainObject(oneOf41)) {
              readBuildStatusPlatform(oneOf41, where42, problems);
            } else {
              reportWrongShape(oneOf41, '`BuildStatusPlatform` or `null`', where42, problems);
            }
          }
          if ('web' in object38) {
            const oneOf43 = object38.web;
            const where44 = at(where37, 'web');
            if (oneOf43 === null) {
              // the value is one of these
            } else if (isPlainObject(oneOf43)) {
              readBuildStatusPlatform(oneOf43, where44, problems);
            } else {
              reportWrongShape(oneOf43, '`BuildStatusPlatform` or `null`', where44, problems);
            }
          }
          reportUnknownFields(object38, ['android', 'ios', 'web'], where37, problems);
        }
      } else {
        reportWrongShape(
          oneOf36,
          '`{ android?: BuildStatusPlatform | null; ios?: BuildStatusPlatform | null; web?: BuildStatusPlatform | null }` or `null`',
          where37,
          problems
        );
      }
    }
    if ('stories' in object1) {
      const oneOf45 = object1.stories;
      const where46 = at(path, 'stories');
      if (oneOf45 === null) {
        // the value is one of these
      } else if (Array.isArray(oneOf45)) {
        const list47 = asArray(oneOf45, where46, problems);
        if (list47) {
          list47.forEach((entry48, index49) => {
            const where50 = atIndex(where46, index49);
            const object51 = asObject(entry48, where50, problems);
            if (object51) {
              expectString(object51.name, at(where50, 'name'), problems);
              expectString(object51.status, at(where50, 'status'), problems);
              const oneOf52 = object51.baseline;
              const where53 = at(where50, 'baseline');
              if (oneOf52 === null) {
                // the value is one of these
              } else if (isPlainObject(oneOf52)) {
                const object54 = asObject(oneOf52, where53, problems);
                if (object54) {
                  expectNumber(object54.buildIndex, at(where53, 'buildIndex'), problems);
                  reportUnknownFields(object54, ['buildIndex'], where53, problems);
                }
              } else {
                reportWrongShape(oneOf52, '`{ buildIndex: number }` or `null`', where53, problems);
              }
              if ('reason' in object51) {
                const oneOf55 = object51.reason;
                const where56 = at(where50, 'reason');
                if (typeof oneOf55 === 'string' || oneOf55 === null) {
                  // the value is one of these
                } else {
                  reportWrongShape(oneOf55, 'a string or `null`', where56, problems);
                }
              }
              if ('candidates' in object51) {
                const oneOf57 = object51.candidates;
                const where58 = at(where50, 'candidates');
                if (oneOf57 === null) {
                  // the value is one of these
                } else if (Array.isArray(oneOf57)) {
                  const list59 = asArray(oneOf57, where58, problems);
                  if (list59) {
                    list59.forEach((entry60, index61) => {
                      const where62 = atIndex(where58, index61);
                      const object63 = asObject(entry60, where62, problems);
                      if (object63) {
                        expectNumber(object63.buildIndex, at(where62, 'buildIndex'), problems);
                        reportUnknownFields(object63, ['buildIndex'], where62, problems);
                      }
                    });
                  }
                } else {
                  reportWrongShape(
                    oneOf57,
                    '`Array<{ buildIndex: number }>` or `null`',
                    where58,
                    problems
                  );
                }
              }
              reportUnknownFields(
                object51,
                ['name', 'status', 'baseline', 'reason', 'candidates'],
                where50,
                problems
              );
            }
          });
        }
      } else {
        reportWrongShape(
          oneOf45,
          '`Array<{ name: string; status: string; baseline: { buildIndex: number } | null; reason?: string | null; candidates?: Array<{ buildIndex: number }> | null }>` or `null`',
          where46,
          problems
        );
      }
    }
    if ('diffScope' in object1) {
      const where64 = at(path, 'diffScope');
      const object65 = asObject(object1.diffScope, where64, problems);
      if (object65) {
        expectString(object65.reason, at(where64, 'reason'), problems);
        expectStringArray(object65.captured, at(where64, 'captured'), problems);
        expectStringArray(object65.inherited, at(where64, 'inherited'), problems);
        const oneOf66 = object65.ancestorBuildIndex;
        const where67 = at(where64, 'ancestorBuildIndex');
        if (typeof oneOf66 === 'number' || oneOf66 === null) {
          // the value is one of these
        } else {
          reportWrongShape(oneOf66, 'a number or `null`', where67, problems);
        }
        reportUnknownFields(
          object65,
          ['reason', 'captured', 'inherited', 'ancestorBuildIndex'],
          where64,
          problems
        );
      }
    }
    if ('noPicture' in object1) {
      const where68 = at(path, 'noPicture');
      const list69 = asArray(object1.noPicture, where68, problems);
      if (list69) {
        list69.forEach((entry70, index71) => {
          const where72 = atIndex(where68, index71);
          const object73 = asObject(entry70, where72, problems);
          if (object73) {
            expectOneOf(object73.kind, ['scene', 'story'], at(where72, 'kind'), problems);
            expectString(object73.name, at(where72, 'name'), problems);
            expectString(object73.device, at(where72, 'device'), problems);
            expectString(object73.reason, at(where72, 'reason'), problems);
            reportUnknownFields(object73, ['kind', 'name', 'device', 'reason'], where72, problems);
          }
        });
      }
    }
    if ('runFailure' in object1) {
      const where74 = at(path, 'runFailure');
      const object75 = asObject(object1.runFailure, where74, problems);
      if (object75) {
        const oneOf76 = object75.stage;
        const where77 = at(where74, 'stage');
        if (typeof oneOf76 === 'string' || oneOf76 === null) {
          // the value is one of these
        } else {
          reportWrongShape(oneOf76, 'a string or `null`', where77, problems);
        }
        const oneOf78 = object75.device;
        const where79 = at(where74, 'device');
        if (typeof oneOf78 === 'string' || oneOf78 === null) {
          // the value is one of these
        } else {
          reportWrongShape(oneOf78, 'a string or `null`', where79, problems);
        }
        expectString(object75.cause, at(where74, 'cause'), problems);
        expectString(object75.reference, at(where74, 'reference'), problems);
        expectBoolean(object75.retried, at(where74, 'retried'), problems);
        reportUnknownFields(
          object75,
          ['stage', 'device', 'cause', 'reference', 'retried'],
          where74,
          problems
        );
      }
    }
    reportUnknownFields(
      object1,
      [
        'runStatus',
        'showsOnlyBranchChanges',
        'status',
        'viewStatusesCount',
        'runError',
        'runErrorPlatform',
        'runErrorReason',
        'runErrorMessage',
        'diffScopeInfo',
        'gitInfo',
        'mainBranch',
        'ciRun',
        'devices',
        'platforms',
        'stories',
        'diffScope',
        'noPicture',
        'runFailure',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `PushFacts`, as `contracts/pose.contract.ts` publishes it. */
function readPushFacts(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    const where2 = at(path, 'platforms');
    const object3 = asObject(object1.platforms, where2, problems);
    if (object3) {
      if ('android' in object3) {
        readPushFactsPlatform(object3.android, at(where2, 'android'), problems);
      }
      if ('ios' in object3) {
        readPushFactsPlatform(object3.ios, at(where2, 'ios'), problems);
      }
      reportUnknownFields(object3, ['android', 'ios'], where2, problems);
    }
    if ('ciRun' in object1) {
      const where4 = at(path, 'ciRun');
      const object5 = asObject(object1.ciRun, where4, problems);
      if (object5) {
        expectString(object5.provider, at(where4, 'provider'), problems);
        expectString(object5.runId, at(where4, 'runId'), problems);
        reportUnknownFields(object5, ['provider', 'runId'], where4, problems);
      }
    }
    reportUnknownFields(object1, ['platforms', 'ciRun'], path, problems);
  }
}

/** The shape of a `PosedCaptureDecision`, as `contracts/pose.contract.ts` publishes it. */
function readPosedCaptureDecision(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    const where2 = at(path, 'platforms');
    const map3 = asObject(object1.platforms, where2, problems);
    if (map3) {
      for (const key4 of Object.keys(map3)) {
        readPosedPlatformCaptureDecision(map3[key4], atKey(where2, key4), problems);
      }
    }
    if ('fullCaptureTriggerReason' in object1) {
      expectString(
        object1.fullCaptureTriggerReason,
        at(path, 'fullCaptureTriggerReason'),
        problems
      );
    }
    if ('ancestorBuildIndex' in object1) {
      expectNumber(object1.ancestorBuildIndex, at(path, 'ancestorBuildIndex'), problems);
    }
    if ('capturedSnapshotCount' in object1) {
      expectNumber(object1.capturedSnapshotCount, at(path, 'capturedSnapshotCount'), problems);
    }
    if ('inheritedSnapshotCount' in object1) {
      expectNumber(object1.inheritedSnapshotCount, at(path, 'inheritedSnapshotCount'), problems);
    }
    reportUnknownFields(
      object1,
      [
        'platforms',
        'fullCaptureTriggerReason',
        'ancestorBuildIndex',
        'capturedSnapshotCount',
        'inheritedSnapshotCount',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `PushFactsPlatform`, as `contracts/pose.contract.ts` publishes it. */
function readPushFactsPlatform(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    if ('madeBy' in object1) {
      expectOneOf(
        object1.madeBy,
        ['compiled', 'build-cache', 'command', 'eas'],
        at(path, 'madeBy'),
        problems
      );
    }
    if ('why' in object1) {
      expectOneOf(object1.why, ['nothing-stored', 'native-changed'], at(path, 'why'), problems);
    }
    if ('nativeChanges' in object1) {
      expectStringArray(object1.nativeChanges, at(path, 'nativeChanges'), problems);
    }
    if ('storiesInBundle' in object1) {
      expectNumber(object1.storiesInBundle, at(path, 'storiesInBundle'), problems);
    }
    if ('scenesInBundle' in object1) {
      expectNumber(object1.scenesInBundle, at(path, 'scenesInBundle'), problems);
    }
    if ('abis' in object1) {
      expectStringArray(object1.abis, at(path, 'abis'), problems);
    }
    reportUnknownFields(
      object1,
      ['madeBy', 'why', 'nativeChanges', 'storiesInBundle', 'scenesInBundle', 'abis'],
      path,
      problems
    );
  }
}

/** The shape of a `StartedRun`, as `contracts/pose.contract.ts` publishes it. */
function readStartedRun(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    const where2 = at(path, 'devices');
    const list3 = asArray(object1.devices, where2, problems);
    if (list3) {
      list3.forEach((entry4, index5) => {
        const where6 = atIndex(where2, index5);
        const object7 = asObject(entry4, where6, problems);
        if (object7) {
          expectOneOf(
            object7.id,
            [
              'ipad.10.gen',
              'ipad.9.gen',
              'ipad.air.11.m2',
              'ipad.air.13.m2',
              'ipad.air.5.gen',
              'ipad.mini.6.gen',
              'ipad.pro.11.4.gen',
              'ipad.pro.11.m4',
              'ipad.pro.12.9.6.gen',
              'ipad.pro.13.m4',
              'iphone.13',
              'iphone.13.mini',
              'iphone.13.pro',
              'iphone.13.pro.max',
              'iphone.14',
              'iphone.14.plus',
              'iphone.14.pro',
              'iphone.14.pro.max',
              'iphone.15',
              'iphone.15.plus',
              'iphone.15.pro',
              'iphone.15.pro.max',
              'iphone.se.3.gen',
              'pixel.4',
              'pixel.4.xl',
              'pixel.4a',
              'pixel.5',
              'pixel.6',
              'pixel.6.pro',
              'pixel.6a',
              'pixel.7',
              'pixel.7.pro',
              'pixel.7a',
              'pixel.8',
              'pixel.8.pro',
              'pixel.tablet',
              'web.agent',
              'web.desktop',
              'web.mobile',
              'web.person',
            ],
            at(where6, 'id'),
            problems
          );
          expectString(object7.osVersion, at(where6, 'osVersion'), problems);
          expectOneOf(object7.theme, ['light', 'dark'], at(where6, 'theme'), problems);
          expectString(object7.locale, at(where6, 'locale'), problems);
          expectString(object7.fontScale, at(where6, 'fontScale'), problems);
          reportUnknownFields(
            object7,
            ['id', 'osVersion', 'theme', 'locale', 'fontScale'],
            where6,
            problems
          );
        }
      });
    }
    const where8 = at(path, 'capture');
    const list9 = asArray(object1.capture, where8, problems);
    if (list9) {
      list9.forEach((entry10, index11) => {
        const where12 = atIndex(where8, index11);
        const object13 = asObject(entry10, where12, problems);
        if (object13) {
          expectOneOf(
            object13.platform,
            ['android', 'ios', 'web'],
            at(where12, 'platform'),
            problems
          );
          expectBoolean(object13.full, at(where12, 'full'), problems);
          expectNumber(object13.capturedStories, at(where12, 'capturedStories'), problems);
          if ('capturedScenes' in object13) {
            expectNumber(object13.capturedScenes, at(where12, 'capturedScenes'), problems);
          }
          if ('storiesInBundle' in object13) {
            expectNumber(object13.storiesInBundle, at(where12, 'storiesInBundle'), problems);
          }
          if ('scenesInBundle' in object13) {
            expectNumber(object13.scenesInBundle, at(where12, 'scenesInBundle'), problems);
          }
          if ('reason' in object13) {
            expectString(object13.reason, at(where12, 'reason'), problems);
          }
          if ('diffScope' in object13) {
            readPlatformDiffScope(object13.diffScope, at(where12, 'diffScope'), problems);
          }
          if ('storyFiles' in object13) {
            expectStringArray(object13.storyFiles, at(where12, 'storyFiles'), problems);
          }
          if ('newStoryFiles' in object13) {
            expectStringArray(object13.newStoryFiles, at(where12, 'newStoryFiles'), problems);
          }
          if ('changedStoryFiles' in object13) {
            expectStringArray(
              object13.changedStoryFiles,
              at(where12, 'changedStoryFiles'),
              problems
            );
          }
          if ('storyTitles' in object13) {
            const where14 = at(where12, 'storyTitles');
            const list15 = asArray(object13.storyTitles, where14, problems);
            if (list15) {
              list15.forEach((entry16, index17) => {
                const where18 = atIndex(where14, index17);
                const object19 = asObject(entry16, where18, problems);
                if (object19) {
                  expectString(object19.storyFile, at(where18, 'storyFile'), problems);
                  if ('title' in object19) {
                    expectString(object19.title, at(where18, 'title'), problems);
                  }
                  if ('stories' in object19) {
                    expectNumber(object19.stories, at(where18, 'stories'), problems);
                  }
                  reportUnknownFields(
                    object19,
                    ['storyFile', 'title', 'stories'],
                    where18,
                    problems
                  );
                }
              });
            }
          }
          reportUnknownFields(
            object13,
            [
              'platform',
              'full',
              'capturedStories',
              'capturedScenes',
              'storiesInBundle',
              'scenesInBundle',
              'reason',
              'diffScope',
              'storyFiles',
              'newStoryFiles',
              'changedStoryFiles',
              'storyTitles',
            ],
            where12,
            problems
          );
        }
      });
    }
    reportUnknownFields(object1, ['devices', 'capture'], path, problems);
  }
}

/** The shape of a `NextBuildInfoAnswer`, as `contracts/pose.contract.ts` publishes it. */
function readNextBuildInfoAnswer(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectNumber(object1.nextBuildIndex, at(path, 'nextBuildIndex'), problems);
    const where2 = at(path, 'binaries');
    const map3 = asObject(object1.binaries, where2, problems);
    if (map3) {
      for (const key4 of Object.keys(map3)) {
        const oneOf5 = map3[key4];
        const where6 = atKey(where2, key4);
        if (isPlainObject(oneOf5)) {
          if ('upload' in oneOf5) {
            const object7 = asObject(oneOf5, where6, problems);
            if (object7) {
              expectLiteral(object7.upload, true, at(where6, 'upload'), problems);
              reportUnknownFields(object7, ['upload'], where6, problems);
            }
          } else if ('reuse' in oneOf5) {
            const object8 = asObject(oneOf5, where6, problems);
            if (object8) {
              const where9 = at(where6, 'reuse');
              const object10 = asObject(object8.reuse, where9, problems);
              if (object10) {
                expectNumber(object10.buildIndex, at(where9, 'buildIndex'), problems);
                expectString(object10.createdAt, at(where9, 'createdAt'), problems);
                reportUnknownFields(object10, ['buildIndex', 'createdAt'], where9, problems);
              }
              reportUnknownFields(object8, ['reuse'], where6, problems);
            }
          } else {
            reportWrongShape(
              oneOf5,
              '`{ upload: true }` or `{ reuse: { buildIndex: number; createdAt: string } }`',
              where6,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf5,
            '`{ upload: true }` or `{ reuse: { buildIndex: number; createdAt: string } }`',
            where6,
            problems
          );
        }
      }
    }
    reportUnknownFields(object1, ['nextBuildIndex', 'binaries'], path, problems);
  }
}

/** The shape of a `StagedGateAnswer`, as `contracts/pose.contract.ts` publishes it. */
function readStagedGateAnswer(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectOneOf(
      object1.outcome,
      ['fast', 'full-build-needed', 'not-stageable'],
      at(path, 'outcome'),
      problems
    );
    const where2 = at(path, 'diff');
    const list3 = asArray(object1.diff, where2, problems);
    if (list3) {
      list3.forEach((entry4, index5) => {
        expectOneOf(
          entry4,
          [
            'engineClass',
            'assetInventory',
            'expoUpdatesEnabled',
            'sdkProtocolVersion',
            'buildMetadata',
            'bundleFormat',
          ],
          atIndex(where2, index5),
          problems
        );
      });
    }
    if ('storedBase' in object1) {
      readStoredBaseSources(object1.storedBase, at(path, 'storedBase'), problems);
    }
    if ('storedBuildIndex' in object1) {
      expectNumber(object1.storedBuildIndex, at(path, 'storedBuildIndex'), problems);
    }
    if ('sameCodeBuildIndex' in object1) {
      expectNumber(object1.sameCodeBuildIndex, at(path, 'sameCodeBuildIndex'), problems);
    }
    if ('buildReason' in object1) {
      expectOneOf(
        object1.buildReason,
        ['nothing-stored', 'native-changed'],
        at(path, 'buildReason'),
        problems
      );
    }
    if ('refusalReasons' in object1) {
      const where6 = at(path, 'refusalReasons');
      const list7 = asArray(object1.refusalReasons, where6, problems);
      if (list7) {
        list7.forEach((entry8, index9) => {
          const oneOf10 = entry8;
          const where11 = atIndex(where6, index9);
          if (isPlainObject(oneOf10)) {
            if (oneOf10.kind === 'identity-diff') {
              const object12 = asObject(oneOf10, where11, problems);
              if (object12) {
                expectOneOf(
                  object12.dimension,
                  [
                    'engineClass',
                    'assetInventory',
                    'expoUpdatesEnabled',
                    'sdkProtocolVersion',
                    'buildMetadata',
                    'bundleFormat',
                  ],
                  at(where11, 'dimension'),
                  problems
                );
                expectOneOf(
                  object12.incomingDerivation,
                  ['binary', 'none', 'source'],
                  at(where11, 'incomingDerivation'),
                  problems
                );
                expectLiteral(object12.kind, 'identity-diff', at(where11, 'kind'), problems);
                expectOneOf(
                  object12.storedDerivation,
                  ['binary', 'none', 'source'],
                  at(where11, 'storedDerivation'),
                  problems
                );
                reportUnknownFields(
                  object12,
                  ['dimension', 'incomingDerivation', 'kind', 'storedDerivation'],
                  where11,
                  problems
                );
              }
            } else if (oneOf10.kind === 'compatibility') {
              const object13 = asObject(oneOf10, where11, problems);
              if (object13) {
                expectLiteral(
                  object13.code,
                  'sdk-protocol-incompatible',
                  at(where11, 'code'),
                  problems
                );
                expectLiteral(object13.kind, 'compatibility', at(where11, 'kind'), problems);
                reportUnknownFields(object13, ['code', 'kind'], where11, problems);
              }
            } else if (oneOf10.kind === 'base-file-missing') {
              const object14 = asObject(oneOf10, where11, problems);
              if (object14) {
                expectLiteral(object14.kind, 'base-file-missing', at(where11, 'kind'), problems);
                reportUnknownFields(object14, ['kind'], where11, problems);
              }
            } else {
              reportUnknownName(
                oneOf10.kind,
                ['identity-diff', 'compatibility', 'base-file-missing'],
                at(where11, 'kind'),
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf10,
              "`{ dimension: 'engineClass' | 'assetInventory' | 'expoUpdatesEnabled' | 'sdkProtocolVersion' | 'buildMetadata' | 'bundleFormat'; incomingDerivation: 'binary' | 'none' | 'source'; kind: 'identity-diff'; storedDerivation: 'binary' | 'none' | 'source' }`, `{ code: 'sdk-protocol-incompatible'; kind: 'compatibility' }` or `{ kind: 'base-file-missing' }`",
              where11,
              problems
            );
          }
        });
      }
    }
    reportUnknownFields(
      object1,
      [
        'outcome',
        'diff',
        'storedBase',
        'storedBuildIndex',
        'sameCodeBuildIndex',
        'buildReason',
        'refusalReasons',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `PosedBinary`, as `contracts/pose.contract.ts` publishes it. */
function readPosedBinary(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.hash, at(path, 'hash'), problems);
    expectString(object1.sizeMb, at(path, 'sizeMb'), problems);
    const oneOf2 = object1.sdkVersion;
    const where3 = at(path, 'sdkVersion');
    if (typeof oneOf2 === 'string' || oneOf2 === null) {
      // the value is one of these
    } else {
      reportWrongShape(oneOf2, 'a string or `null`', where3, problems);
    }
    expectBoolean(object1.hasEmbeddedBundle, at(path, 'hasEmbeddedBundle'), problems);
    expectOneOf(
      object1.bundleFormat,
      ['plain-js', 'hermes-bytecode', 'ram'],
      at(path, 'bundleFormat'),
      problems
    );
    expectBoolean(object1.expoUpdatesEnabled, at(path, 'expoUpdatesEnabled'), problems);
    expectBoolean(object1.hasExpoDevClient, at(path, 'hasExpoDevClient'), problems);
    if ('expoSdkVersion' in object1) {
      expectString(object1.expoSdkVersion, at(path, 'expoSdkVersion'), problems);
    }
    if ('androidAbis' in object1) {
      expectStringArray(object1.androidAbis, at(path, 'androidAbis'), problems);
    }
    reportUnknownFields(
      object1,
      [
        'hash',
        'sizeMb',
        'sdkVersion',
        'hasEmbeddedBundle',
        'bundleFormat',
        'expoUpdatesEnabled',
        'hasExpoDevClient',
        'expoSdkVersion',
        'androidAbis',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `BuildTool`, as `contracts/pose.contract.ts` publishes it. */
function readBuildTool(value: unknown, path: string, problems: string[]): void {
  expectOneOf(value, ['android-sdk', 'xcode'], path, problems);
}

/** The shape of a `PosedPlatformBuild`, as `contracts/pose.contract.ts` publishes it. */
function readPosedPlatformBuild(value: unknown, path: string, problems: string[]): void {
  const oneOf1 = value;
  if (isPlainObject(oneOf1)) {
    if ('cached' in oneOf1) {
      const object2 = asObject(oneOf1, path, problems);
      if (object2) {
        expectString(object2.cached, at(path, 'cached'), problems);
        reportUnknownFields(object2, ['cached'], path, problems);
      }
    } else if ('built' in oneOf1) {
      const object3 = asObject(oneOf1, path, problems);
      if (object3) {
        expectString(object3.built, at(path, 'built'), problems);
        expectString(object3.sizeMb, at(path, 'sizeMb'), problems);
        expectNumber(object3.seconds, at(path, 'seconds'), problems);
        if ('podFilesChanged' in object3) {
          expectStringArray(object3.podFilesChanged, at(path, 'podFilesChanged'), problems);
        }
        if ('podInstallSkipped' in object3) {
          expectLiteral(object3.podInstallSkipped, true, at(path, 'podInstallSkipped'), problems);
        }
        reportUnknownFields(
          object3,
          ['built', 'sizeMb', 'seconds', 'podFilesChanged', 'podInstallSkipped'],
          path,
          problems
        );
      }
    } else if ('failed' in oneOf1) {
      const object4 = asObject(oneOf1, path, problems);
      if (object4) {
        const where5 = at(path, 'failed');
        const object6 = asObject(object4.failed, where5, problems);
        if (object6) {
          expectNumber(object6.seconds, at(where5, 'seconds'), problems);
          expectStringArray(object6.lastLines, at(where5, 'lastLines'), problems);
          reportUnknownFields(object6, ['seconds', 'lastLines'], where5, problems);
        }
        reportUnknownFields(object4, ['failed'], path, problems);
      }
    } else if ('easBuild' in oneOf1) {
      const object7 = asObject(oneOf1, path, problems);
      if (object7) {
        expectString(object7.easBuild, at(path, 'easBuild'), problems);
        reportUnknownFields(object7, ['easBuild'], path, problems);
      }
    } else {
      reportWrongShape(
        oneOf1,
        '`{ cached: string }`, `{ built: string; sizeMb: string; seconds: number; podFilesChanged?: string[]; podInstallSkipped?: true }`, `{ failed: { seconds: number; lastLines: string[] } }` or `{ easBuild: string }`',
        path,
        problems
      );
    }
  } else {
    reportWrongShape(
      oneOf1,
      '`{ cached: string }`, `{ built: string; sizeMb: string; seconds: number; podFilesChanged?: string[]; podInstallSkipped?: true }`, `{ failed: { seconds: number; lastLines: string[] } }` or `{ easBuild: string }`',
      path,
      problems
    );
  }
}

/** The shape of a `BrokenStoryFile`, as `contracts/pose.contract.ts` publishes it. */
function readBrokenStoryFile(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.file, at(path, 'file'), problems);
    readAppError(object1.error, at(path, 'error'), problems);
    reportUnknownFields(object1, ['file', 'error'], path, problems);
  }
}

/** The shape of a `UnansweredRequest`, as `contracts/pose.contract.ts` publishes it. */
function readUnansweredRequest(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.method, at(path, 'method'), problems);
    expectString(object1.url, at(path, 'url'), problems);
    if ('contentType' in object1) {
      expectString(object1.contentType, at(path, 'contentType'), problems);
    }
    if ('operation' in object1) {
      expectString(object1.operation, at(path, 'operation'), problems);
    }
    if ('bodyExcerpt' in object1) {
      expectString(object1.bodyExcerpt, at(path, 'bodyExcerpt'), problems);
    }
    if ('scope' in object1) {
      expectOneOf(object1.scope, ['background', 'screen'], at(path, 'scope'), problems);
    }
    if ('rule' in object1) {
      expectOneOf(
        object1.rule,
        ['emulator-proxy', 'fake-refused', 'native-android', 'native-ios', 'no-fake-matched'],
        at(path, 'rule'),
        problems
      );
    }
    if ('fakeAt' in object1) {
      expectString(object1.fakeAt, at(path, 'fakeAt'), problems);
    }
    if ('stack' in object1) {
      expectString(object1.stack, at(path, 'stack'), problems);
    }
    if ('library' in object1) {
      expectString(object1.library, at(path, 'library'), problems);
    }
    if ('codeNames' in object1) {
      expectString(object1.codeNames, at(path, 'codeNames'), problems);
    }
    reportUnknownFields(
      object1,
      [
        'method',
        'url',
        'contentType',
        'operation',
        'bodyExcerpt',
        'scope',
        'rule',
        'fakeAt',
        'stack',
        'library',
        'codeNames',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `PosedView`, as `contracts/pose.contract.ts` publishes it. */
function readPosedView(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.primitive, at(path, 'primitive'), problems);
    if ('components' in object1) {
      expectStringArray(object1.components, at(path, 'components'), problems);
    }
    if ('text' in object1) {
      expectString(object1.text, at(path, 'text'), problems);
    }
    if ('size' in object1) {
      const where2 = at(path, 'size');
      const object3 = asObject(object1.size, where2, problems);
      if (object3) {
        expectNumber(object3.width, at(where2, 'width'), problems);
        expectNumber(object3.height, at(where2, 'height'), problems);
        reportUnknownFields(object3, ['width', 'height'], where2, problems);
      }
    }
    if ('style' in object1) {
      asObject(object1.style, at(path, 'style'), problems);
    }
    if ('props' in object1) {
      const where4 = at(path, 'props');
      const map5 = asObject(object1.props, where4, problems);
      if (map5) {
        for (const key6 of Object.keys(map5)) {
          const oneOf7 = map5[key6];
          const where8 = atKey(where4, key6);
          if (
            typeof oneOf7 === 'string' ||
            typeof oneOf7 === 'number' ||
            typeof oneOf7 === 'boolean'
          ) {
            // the value is one of these
          } else {
            reportWrongShape(oneOf7, 'a string, a number or true/false', where8, problems);
          }
        }
      }
    }
    if ('children' in object1) {
      const where9 = at(path, 'children');
      const list10 = asArray(object1.children, where9, problems);
      if (list10) {
        list10.forEach((entry11, index12) => {
          readPosedView(entry11, atIndex(where9, index12), problems);
        });
      }
    }
    reportUnknownFields(
      object1,
      ['primitive', 'components', 'text', 'size', 'style', 'props', 'children'],
      path,
      problems
    );
  }
}

/** The shape of a `PosedPlayStep`, as `contracts/pose.contract.ts` publishes it. */
function readPosedPlayStep(value: unknown, path: string, problems: string[]): void {
  const oneOf1 = value;
  if (isPlainObject(oneOf1)) {
    if ('tap' in oneOf1) {
      const object2 = asObject(oneOf1, path, problems);
      if (object2) {
        expectString(object2.tap, at(path, 'tap'), problems);
        reportUnknownFields(object2, ['tap'], path, problems);
      }
    } else if ('longPress' in oneOf1) {
      const object3 = asObject(oneOf1, path, problems);
      if (object3) {
        expectString(object3.longPress, at(path, 'longPress'), problems);
        reportUnknownFields(object3, ['longPress'], path, problems);
      }
    } else if ('type' in oneOf1) {
      const object4 = asObject(oneOf1, path, problems);
      if (object4) {
        expectString(object4.type, at(path, 'type'), problems);
        reportUnknownFields(object4, ['type'], path, problems);
      }
    } else if ('swipe' in oneOf1) {
      const object5 = asObject(oneOf1, path, problems);
      if (object5) {
        expectString(object5.swipe, at(path, 'swipe'), problems);
        expectOneOf(
          object5.direction,
          ['left', 'right', 'up', 'down'],
          at(path, 'direction'),
          problems
        );
        reportUnknownFields(object5, ['swipe', 'direction'], path, problems);
      }
    } else if ('open' in oneOf1) {
      const object6 = asObject(oneOf1, path, problems);
      if (object6) {
        expectString(object6.open, at(path, 'open'), problems);
        reportUnknownFields(object6, ['open'], path, problems);
      }
    } else {
      reportWrongShape(
        oneOf1,
        "`{ tap: string }`, `{ longPress: string }`, `{ type: string }`, `{ swipe: string; direction: 'left' | 'right' | 'up' | 'down' }` or `{ open: string }`",
        path,
        problems
      );
    }
  } else {
    reportWrongShape(
      oneOf1,
      "`{ tap: string }`, `{ longPress: string }`, `{ type: string }`, `{ swipe: string; direction: 'left' | 'right' | 'up' | 'down' }` or `{ open: string }`",
      path,
      problems
    );
  }
}

/** The shape of a `PosedSceneRun`, as `contracts/pose.contract.ts` publishes it. */
function readPosedSceneRun(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.sceneId, at(path, 'sceneId'), problems);
    expectOneOf(
      object1.ending,
      ['captured', 'never-settled', 'never-reached', 'crashed-at-boot'],
      at(path, 'ending'),
      problems
    );
    if ('bootMs' in object1) {
      expectNumber(object1.bootMs, at(path, 'bootMs'), problems);
    }
    if ('settledMs' in object1) {
      expectNumber(object1.settledMs, at(path, 'settledMs'), problems);
    }
    if ('reachedMs' in object1) {
      expectNumber(object1.reachedMs, at(path, 'reachedMs'), problems);
    }
    if ('changing' in object1) {
      expectStringArray(object1.changing, at(path, 'changing'), problems);
    }
    if ('ready' in object1) {
      expectString(object1.ready, at(path, 'ready'), problems);
    }
    if ('unanswered' in object1) {
      const where2 = at(path, 'unanswered');
      const list3 = asArray(object1.unanswered, where2, problems);
      if (list3) {
        list3.forEach((entry4, index5) => {
          readPosedRefused(entry4, atIndex(where2, index5), problems);
        });
      }
    }
    reportUnknownFields(
      object1,
      ['sceneId', 'ending', 'bootMs', 'settledMs', 'reachedMs', 'changing', 'ready', 'unanswered'],
      path,
      problems
    );
  }
}

/** The shape of a `PosedRefused`, as `contracts/pose.contract.ts` publishes it. */
function readPosedRefused(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.method, at(path, 'method'), problems);
    expectString(object1.url, at(path, 'url'), problems);
    if ('library' in object1) {
      expectString(object1.library, at(path, 'library'), problems);
    }
    if ('operation' in object1) {
      expectString(object1.operation, at(path, 'operation'), problems);
    }
    if ('times' in object1) {
      expectNumber(object1.times, at(path, 'times'), problems);
    }
    reportUnknownFields(
      object1,
      ['method', 'url', 'library', 'operation', 'times'],
      path,
      problems
    );
  }
}

/** The shape of a `AnswerFinding`, as `contracts/pose.contract.ts` publishes it. */
function readAnswerFinding(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectOneOf(
      object1.kind,
      [
        'field-missing',
        'typename-missing',
        'typename-matches-no-fragment',
        'no-query-text',
        'field-extra',
        'field-wrong-type',
      ],
      at(path, 'kind'),
      problems
    );
    if ('operation' in object1) {
      expectString(object1.operation, at(path, 'operation'), problems);
    }
    if ('path' in object1) {
      expectString(object1.path, at(path, 'path'), problems);
    }
    if ('expected' in object1) {
      expectString(object1.expected, at(path, 'expected'), problems);
    }
    reportUnknownFields(object1, ['kind', 'operation', 'path', 'expected'], path, problems);
  }
}

/** The shape of a `PhoneNotApplied`, as `contracts/pose.contract.ts` publishes it. */
function readPhoneNotApplied(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.setting, at(path, 'setting'), problems);
    expectString(object1.wanted, at(path, 'wanted'), problems);
    expectOneOf(object1.why, ['app-not-installed', 'phone-refused'], at(path, 'why'), problems);
    reportUnknownFields(object1, ['setting', 'wanted', 'why'], path, problems);
  }
}

/** The shape of a `LastRun`, as `contracts/pose.contract.ts` publishes it. */
function readLastRun(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectOneOf(
      object1.ending,
      ['captured', 'never-reached', 'never-settled'],
      at(path, 'ending'),
      problems
    );
    expectStringArray(object1.route, at(path, 'route'), problems);
    expectNumber(object1.refused, at(path, 'refused'), problems);
    reportUnknownFields(object1, ['ending', 'route', 'refused'], path, problems);
  }
}

/** The shape of a `BuildStatusPlatform`, as `contracts/pose.contract.ts` publishes it. */
function readBuildStatusPlatform(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectBoolean(object1.arrived, at(path, 'arrived'), problems);
    if ('capture' in object1) {
      const oneOf2 = object1.capture;
      const where3 = at(path, 'capture');
      if (oneOf2 === null) {
        // the value is one of these
      } else if (isPlainObject(oneOf2)) {
        const object4 = asObject(oneOf2, where3, problems);
        if (object4) {
          expectBoolean(object4.full, at(where3, 'full'), problems);
          const oneOf5 = object4.reason;
          const where6 = at(where3, 'reason');
          if (typeof oneOf5 === 'string' || oneOf5 === null) {
            // the value is one of these
          } else {
            reportWrongShape(oneOf5, 'a string or `null`', where6, problems);
          }
          expectStringArray(object4.storyFiles, at(where3, 'storyFiles'), problems);
          if ('storiesChecked' in object4) {
            const oneOf7 = object4.storiesChecked;
            const where8 = at(where3, 'storiesChecked');
            if (typeof oneOf7 === 'number' || oneOf7 === null) {
              // the value is one of these
            } else {
              reportWrongShape(oneOf7, 'a number or `null`', where8, problems);
            }
          }
          if ('storiesLookDifferent' in object4) {
            const oneOf9 = object4.storiesLookDifferent;
            const where10 = at(where3, 'storiesLookDifferent');
            if (typeof oneOf9 === 'number' || oneOf9 === null) {
              // the value is one of these
            } else {
              reportWrongShape(oneOf9, 'a number or `null`', where10, problems);
            }
          }
          if ('storiesCouldNotBeChecked' in object4) {
            const oneOf11 = object4.storiesCouldNotBeChecked;
            const where12 = at(where3, 'storiesCouldNotBeChecked');
            if (typeof oneOf11 === 'number' || oneOf11 === null) {
              // the value is one of these
            } else {
              reportWrongShape(oneOf11, 'a number or `null`', where12, problems);
            }
          }
          if ('storiesCaptured' in object4) {
            const oneOf13 = object4.storiesCaptured;
            const where14 = at(where3, 'storiesCaptured');
            if (typeof oneOf13 === 'number' || oneOf13 === null) {
              // the value is one of these
            } else {
              reportWrongShape(oneOf13, 'a number or `null`', where14, problems);
            }
          }
          if ('storiesReused' in object4) {
            const oneOf15 = object4.storiesReused;
            const where16 = at(where3, 'storiesReused');
            if (typeof oneOf15 === 'number' || oneOf15 === null) {
              // the value is one of these
            } else {
              reportWrongShape(oneOf15, 'a number or `null`', where16, problems);
            }
          }
          if ('changedFiles' in object4) {
            expectStringArray(object4.changedFiles, at(where3, 'changedFiles'), problems);
          }
          if ('quickCheck' in object4) {
            expectOneOf(
              object4.quickCheck,
              ['NOT_NEEDED', 'RUNNING', 'FINISHED', 'FAILED'],
              at(where3, 'quickCheck'),
              problems
            );
          }
          if ('quickCheckFault' in object4) {
            expectString(object4.quickCheckFault, at(where3, 'quickCheckFault'), problems);
          }
          reportUnknownFields(
            object4,
            [
              'full',
              'reason',
              'storyFiles',
              'storiesChecked',
              'storiesLookDifferent',
              'storiesCouldNotBeChecked',
              'storiesCaptured',
              'storiesReused',
              'changedFiles',
              'quickCheck',
              'quickCheckFault',
            ],
            where3,
            problems
          );
        }
      } else {
        reportWrongShape(
          oneOf2,
          "`{ full: boolean; reason: string | null; storyFiles: string[]; storiesChecked?: number | null; storiesLookDifferent?: number | null; storiesCouldNotBeChecked?: number | null; storiesCaptured?: number | null; storiesReused?: number | null; changedFiles?: string[]; quickCheck?: 'NOT_NEEDED' | 'RUNNING' | 'FINISHED' | 'FAILED'; quickCheckFault?: string }` or `null`",
          where3,
          problems
        );
      }
    }
    if ('appBuild' in object1) {
      const oneOf17 = object1.appBuild;
      const where18 = at(path, 'appBuild');
      if (oneOf17 === null) {
        // the value is one of these
      } else if (isPlainObject(oneOf17)) {
        const object19 = asObject(oneOf17, where18, problems);
        if (object19) {
          expectOneOf(object19.from, ['uploaded', 'stored'], at(where18, 'from'), problems);
          if ('storedFromTest' in object19) {
            const oneOf20 = object19.storedFromTest;
            const where21 = at(where18, 'storedFromTest');
            if (typeof oneOf20 === 'number' || oneOf20 === null) {
              // the value is one of these
            } else {
              reportWrongShape(oneOf20, 'a number or `null`', where21, problems);
            }
          }
          if ('madeBy' in object19) {
            const oneOf22 = object19.madeBy;
            const where23 = at(where18, 'madeBy');
            if (
              oneOf22 === 'compiled' ||
              oneOf22 === 'build-cache' ||
              oneOf22 === 'command' ||
              oneOf22 === 'eas' ||
              oneOf22 === null
            ) {
              // the value is one of these
            } else {
              reportWrongShape(
                oneOf22,
                '`"compiled"`, `"build-cache"`, `"command"`, `"eas"` or `null`',
                where23,
                problems
              );
            }
          }
          if ('why' in object19) {
            const oneOf24 = object19.why;
            const where25 = at(where18, 'why');
            if (oneOf24 === 'nothing-stored' || oneOf24 === 'native-changed' || oneOf24 === null) {
              // the value is one of these
            } else {
              reportWrongShape(
                oneOf24,
                '`"nothing-stored"`, `"native-changed"` or `null`',
                where25,
                problems
              );
            }
          }
          if ('nativeChanges' in object19) {
            const oneOf26 = object19.nativeChanges;
            const where27 = at(where18, 'nativeChanges');
            if (oneOf26 === null) {
              // the value is one of these
            } else if (Array.isArray(oneOf26)) {
              expectStringArray(oneOf26, where27, problems);
            } else {
              reportWrongShape(oneOf26, 'an array of strings or `null`', where27, problems);
            }
          }
          reportUnknownFields(
            object19,
            ['from', 'storedFromTest', 'madeBy', 'why', 'nativeChanges'],
            where18,
            problems
          );
        }
      } else {
        reportWrongShape(
          oneOf17,
          "`{ from: 'uploaded' | 'stored'; storedFromTest?: number | null; madeBy?: 'compiled' | 'build-cache' | 'command' | 'eas' | null; why?: 'nothing-stored' | 'native-changed' | null; nativeChanges?: string[] | null }` or `null`",
          where18,
          problems
        );
      }
    }
    if ('storiesInBundle' in object1) {
      const oneOf28 = object1.storiesInBundle;
      const where29 = at(path, 'storiesInBundle');
      if (typeof oneOf28 === 'number' || oneOf28 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf28, 'a number or `null`', where29, problems);
      }
    }
    if ('scenesInBundle' in object1) {
      const oneOf30 = object1.scenesInBundle;
      const where31 = at(path, 'scenesInBundle');
      if (typeof oneOf30 === 'number' || oneOf30 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf30, 'a number or `null`', where31, problems);
      }
    }
    reportUnknownFields(
      object1,
      ['arrived', 'capture', 'appBuild', 'storiesInBundle', 'scenesInBundle'],
      path,
      problems
    );
  }
}

/** The shape of a `PosedPlatformCaptureDecision`, as `contracts/pose.contract.ts` publishes it. */
function readPosedPlatformCaptureDecision(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    if ('changedStoryFilePaths' in object1) {
      expectStringArray(object1.changedStoryFilePaths, at(path, 'changedStoryFilePaths'), problems);
    }
    if ('newStoryFilePaths' in object1) {
      expectStringArray(object1.newStoryFilePaths, at(path, 'newStoryFilePaths'), problems);
    }
    expectBoolean(object1.full, at(path, 'full'), problems);
    if ('storyFilePaths' in object1) {
      expectStringArray(object1.storyFilePaths, at(path, 'storyFilePaths'), problems);
    }
    if ('reason' in object1) {
      expectString(object1.reason, at(path, 'reason'), problems);
    }
    if ('diffScope' in object1) {
      readDiffScopeNumbers(object1.diffScope, at(path, 'diffScope'), problems);
    }
    reportUnknownFields(
      object1,
      [
        'changedStoryFilePaths',
        'newStoryFilePaths',
        'full',
        'storyFilePaths',
        'reason',
        'diffScope',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `PlatformDiffScope`, as `contracts/pose.contract.ts` publishes it. */
function readPlatformDiffScope(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    if ('storiesChecked' in object1) {
      const oneOf2 = object1.storiesChecked;
      const where3 = at(path, 'storiesChecked');
      if (typeof oneOf2 === 'number' || oneOf2 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf2, 'a number or `null`', where3, problems);
      }
    }
    if ('storiesLookDifferent' in object1) {
      const oneOf4 = object1.storiesLookDifferent;
      const where5 = at(path, 'storiesLookDifferent');
      if (typeof oneOf4 === 'number' || oneOf4 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf4, 'a number or `null`', where5, problems);
      }
    }
    if ('storiesCouldNotBeChecked' in object1) {
      const oneOf6 = object1.storiesCouldNotBeChecked;
      const where7 = at(path, 'storiesCouldNotBeChecked');
      if (typeof oneOf6 === 'number' || oneOf6 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf6, 'a number or `null`', where7, problems);
      }
    }
    if ('storiesCaptured' in object1) {
      const oneOf8 = object1.storiesCaptured;
      const where9 = at(path, 'storiesCaptured');
      if (typeof oneOf8 === 'number' || oneOf8 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf8, 'a number or `null`', where9, problems);
      }
    }
    if ('storiesReused' in object1) {
      const oneOf10 = object1.storiesReused;
      const where11 = at(path, 'storiesReused');
      if (typeof oneOf10 === 'number' || oneOf10 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf10, 'a number or `null`', where11, problems);
      }
    }
    if ('changedFiles' in object1) {
      expectStringArray(object1.changedFiles, at(path, 'changedFiles'), problems);
    }
    if ('quickCheck' in object1) {
      expectOneOf(
        object1.quickCheck,
        ['NOT_NEEDED', 'RUNNING', 'FINISHED', 'FAILED'],
        at(path, 'quickCheck'),
        problems
      );
    }
    if ('quickCheckFault' in object1) {
      expectString(object1.quickCheckFault, at(path, 'quickCheckFault'), problems);
    }
    if ('reason' in object1) {
      expectString(object1.reason, at(path, 'reason'), problems);
    }
    if ('isFullCapture' in object1) {
      expectBoolean(object1.isFullCapture, at(path, 'isFullCapture'), problems);
    }
    if ('capturedStoryFilePaths' in object1) {
      const oneOf12 = object1.capturedStoryFilePaths;
      const where13 = at(path, 'capturedStoryFilePaths');
      if (oneOf12 === null) {
        // the value is one of these
      } else if (Array.isArray(oneOf12)) {
        expectStringArray(oneOf12, where13, problems);
      } else {
        reportWrongShape(oneOf12, 'an array of strings or `null`', where13, problems);
      }
    }
    reportUnknownFields(
      object1,
      [
        'storiesChecked',
        'storiesLookDifferent',
        'storiesCouldNotBeChecked',
        'storiesCaptured',
        'storiesReused',
        'changedFiles',
        'quickCheck',
        'quickCheckFault',
        'reason',
        'isFullCapture',
        'capturedStoryFilePaths',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `StoredBaseSources`, as `contracts/pose.contract.ts` publishes it. */
function readStoredBaseSources(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectNumber(object1.buildIndex, at(path, 'buildIndex'), problems);
    const where2 = at(path, 'sources');
    const list3 = asArray(object1.sources, where2, problems);
    if (list3) {
      list3.forEach((entry4, index5) => {
        readStoredBaseSource(entry4, atIndex(where2, index5), problems);
      });
    }
    const where6 = at(path, 'modules');
    const list7 = asArray(object1.modules, where6, problems);
    if (list7) {
      list7.forEach((entry8, index9) => {
        const where10 = atIndex(where6, index9);
        const object11 = asObject(entry8, where10, problems);
        if (object11) {
          expectString(object11.name, at(where10, 'name'), problems);
          expectString(object11.version, at(where10, 'version'), problems);
          reportUnknownFields(object11, ['name', 'version'], where10, problems);
        }
      });
    }
    reportUnknownFields(object1, ['buildIndex', 'sources', 'modules'], path, problems);
  }
}

/** The shape of a `AppError`, as `contracts/pose.contract.ts` publishes it. */
function readAppError(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.name, at(path, 'name'), problems);
    expectString(object1.message, at(path, 'message'), problems);
    if ('componentStack' in object1) {
      expectString(object1.componentStack, at(path, 'componentStack'), problems);
    }
    if ('topFrames' in object1) {
      expectStringArray(object1.topFrames, at(path, 'topFrames'), problems);
    }
    if ('file' in object1) {
      expectString(object1.file, at(path, 'file'), problems);
    }
    if ('line' in object1) {
      expectNumber(object1.line, at(path, 'line'), problems);
    }
    if ('dataPath' in object1) {
      expectString(object1.dataPath, at(path, 'dataPath'), problems);
    }
    reportUnknownFields(
      object1,
      ['name', 'message', 'componentStack', 'topFrames', 'file', 'line', 'dataPath'],
      path,
      problems
    );
  }
}

/** The shape of a `DiffScopeNumbers`, as `contracts/pose.contract.ts` publishes it. */
function readDiffScopeNumbers(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    if ('storiesChecked' in object1) {
      const oneOf2 = object1.storiesChecked;
      const where3 = at(path, 'storiesChecked');
      if (typeof oneOf2 === 'number' || oneOf2 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf2, 'a number or `null`', where3, problems);
      }
    }
    if ('storiesLookDifferent' in object1) {
      const oneOf4 = object1.storiesLookDifferent;
      const where5 = at(path, 'storiesLookDifferent');
      if (typeof oneOf4 === 'number' || oneOf4 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf4, 'a number or `null`', where5, problems);
      }
    }
    if ('storiesCouldNotBeChecked' in object1) {
      const oneOf6 = object1.storiesCouldNotBeChecked;
      const where7 = at(path, 'storiesCouldNotBeChecked');
      if (typeof oneOf6 === 'number' || oneOf6 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf6, 'a number or `null`', where7, problems);
      }
    }
    if ('storiesCaptured' in object1) {
      const oneOf8 = object1.storiesCaptured;
      const where9 = at(path, 'storiesCaptured');
      if (typeof oneOf8 === 'number' || oneOf8 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf8, 'a number or `null`', where9, problems);
      }
    }
    if ('storiesReused' in object1) {
      const oneOf10 = object1.storiesReused;
      const where11 = at(path, 'storiesReused');
      if (typeof oneOf10 === 'number' || oneOf10 === null) {
        // the value is one of these
      } else {
        reportWrongShape(oneOf10, 'a number or `null`', where11, problems);
      }
    }
    if ('changedFiles' in object1) {
      expectStringArray(object1.changedFiles, at(path, 'changedFiles'), problems);
    }
    if ('quickCheck' in object1) {
      expectOneOf(
        object1.quickCheck,
        ['NOT_NEEDED', 'RUNNING', 'FINISHED', 'FAILED'],
        at(path, 'quickCheck'),
        problems
      );
    }
    if ('quickCheckFault' in object1) {
      expectString(object1.quickCheckFault, at(path, 'quickCheckFault'), problems);
    }
    reportUnknownFields(
      object1,
      [
        'storiesChecked',
        'storiesLookDifferent',
        'storiesCouldNotBeChecked',
        'storiesCaptured',
        'storiesReused',
        'changedFiles',
        'quickCheck',
        'quickCheckFault',
      ],
      path,
      problems
    );
  }
}

/** The shape of a `StoredBaseSource`, as `contracts/pose.contract.ts` publishes it. */
function readStoredBaseSource(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.path, at(path, 'path'), problems);
    const oneOf2 = object1.hash;
    const where3 = at(path, 'hash');
    if (typeof oneOf2 === 'string' || oneOf2 === null) {
      // the value is one of these
    } else {
      reportWrongShape(oneOf2, 'a string or `null`', where3, problems);
    }
    expectString(object1.kind, at(path, 'kind'), problems);
    if ('files' in object1) {
      const where4 = at(path, 'files');
      const list5 = asArray(object1.files, where4, problems);
      if (list5) {
        list5.forEach((entry6, index7) => {
          readNativeFolderFile(entry6, atIndex(where4, index7), problems);
        });
      }
    }
    reportUnknownFields(object1, ['path', 'hash', 'kind', 'files'], path, problems);
  }
}

/** The shape of a `NativeFolderFile`, as `contracts/pose.contract.ts` publishes it. */
function readNativeFolderFile(value: unknown, path: string, problems: string[]): void {
  const object1 = asObject(value, path, problems);
  if (object1) {
    expectString(object1.path, at(path, 'path'), problems);
    expectString(object1.hash, at(path, 'hash'), problems);
    reportUnknownFields(object1, ['path', 'hash'], path, problems);
  }
}
