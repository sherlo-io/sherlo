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
                                  reportUnknownFields(object55, ['cause'], where54, problems);
                                }
                              });
                            }
                          } else {
                            reportWrongShape(
                              oneOf49,
                              '`Array<{ cause: string }>` or `null`',
                              where50,
                              problems
                            );
                          }
                        }
                        if ('outcome' in object25) {
                          const oneOf56 = object25.outcome;
                          const where57 = at(where24, 'outcome');
                          if (typeof oneOf56 === 'string' || oneOf56 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf56, 'a string or `null`', where57, problems);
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
                        if ('unansweredReads' in object25) {
                          const oneOf60 = object25.unansweredReads;
                          const where61 = at(where24, 'unansweredReads');
                          if (oneOf60 === null) {
                            // the value is one of these
                          } else if (Array.isArray(oneOf60)) {
                            const list62 = asArray(oneOf60, where61, problems);
                            if (list62) {
                              list62.forEach((entry63, index64) => {
                                const where65 = atIndex(where61, index64);
                                const object66 = asObject(entry63, where65, problems);
                                if (object66) {
                                  expectNumber(object66.count, at(where65, 'count'), problems);
                                  expectString(object66.kind, at(where65, 'kind'), problems);
                                  reportUnknownFields(
                                    object66,
                                    ['count', 'kind'],
                                    where65,
                                    problems
                                  );
                                }
                              });
                            }
                          } else {
                            reportWrongShape(
                              oneOf60,
                              '`Array<{ count: number; kind: string }>` or `null`',
                              where61,
                              problems
                            );
                          }
                        }
                        if ('verdictCause' in object25) {
                          const oneOf67 = object25.verdictCause;
                          const where68 = at(where24, 'verdictCause');
                          if (typeof oneOf67 === 'string' || oneOf67 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf67, 'a string or `null`', where68, problems);
                          }
                        }
                        if ('wholeTestFile' in object25) {
                          const oneOf69 = object25.wholeTestFile;
                          const where70 = at(where24, 'wholeTestFile');
                          if (typeof oneOf69 === 'string' || oneOf69 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf69, 'a string or `null`', where70, problems);
                          }
                        }
                        if ('wholeTestReason' in object25) {
                          const oneOf71 = object25.wholeTestReason;
                          const where72 = at(where24, 'wholeTestReason');
                          if (typeof oneOf71 === 'string' || oneOf71 === null) {
                            // the value is one of these
                          } else {
                            reportWrongShape(oneOf71, 'a string or `null`', where72, problems);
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
                            'outcome',
                            'reachedThrough',
                            'unansweredReads',
                            'verdictCause',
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
                        '`{ checks: Array<{ answer: string; name: string; tone: string; count?: number | null; isDeciding?: boolean | null }>; reason: string; test: number; changedFiles?: string[] | null; comparedWithTest?: number | null; drawnLines?: Array<{ kind: string; number: number; text: string }> | null; drawnStoryPastRetention?: boolean | null; obstacles?: Array<{ cause: string }> | null; outcome?: string | null; reachedThrough?: string[] | null; unansweredReads?: Array<{ count: number; kind: string }> | null; verdictCause?: string | null; wholeTestFile?: string | null; wholeTestReason?: string | null }` or `null`',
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
              "`ApiError` or `{ isCut: boolean; nextAfter?: string | null; quickCheck?: 'NOT_NEEDED' | 'RUNNING' | 'FINISHED' | 'FAILED' | null; stories: Array<{ storyId: string; deviceId: string; hasDiffScopeData: boolean; state: string; record: { checks: Array<{ answer: string; name: string; tone: string; count?: number | null; isDeciding?: boolean | null }>; reason: string; test: number; changedFiles?: string[] | null; comparedWithTest?: number | null; drawnLines?: Array<{ kind: string; number: number; text: string }> | null; drawnStoryPastRetention?: boolean | null; obstacles?: Array<{ cause: string }> | null; outcome?: string | null; reachedThrough?: string[] | null; unansweredReads?: Array<{ count: number; kind: string }> | null; verdictCause?: string | null; wholeTestFile?: string | null; wholeTestReason?: string | null } | null }> }`",
              where11,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf10,
            "`ApiError`, `{ isCut: boolean; nextAfter?: string | null; quickCheck?: 'NOT_NEEDED' | 'RUNNING' | 'FINISHED' | 'FAILED' | null; stories: Array<{ storyId: string; deviceId: string; hasDiffScopeData: boolean; state: string; record: { checks: Array<{ answer: string; name: string; tone: string; count?: number | null; isDeciding?: boolean | null }>; reason: string; test: number; changedFiles?: string[] | null; comparedWithTest?: number | null; drawnLines?: Array<{ kind: string; number: number; text: string }> | null; drawnStoryPastRetention?: boolean | null; obstacles?: Array<{ cause: string }> | null; outcome?: string | null; reachedThrough?: string[] | null; unansweredReads?: Array<{ count: number; kind: string }> | null; verdictCause?: string | null; wholeTestFile?: string | null; wholeTestReason?: string | null } | null }> }` or `null`",
            where11,
            problems
          );
        }
        reportUnknownFields(object7, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'createProject') {
      const object73 = asObject(oneOf1, path, problems);
      if (object73) {
        expectLiteral(object73.call, 'createProject', at(path, 'call'), problems);
        const where74 = at(path, 'with');
        const object75 = asObject(object73.with, where74, problems);
        if (object75) {
          expectString(object75.teamId, at(where74, 'teamId'), problems);
          expectString(object75.name, at(where74, 'name'), problems);
          reportUnknownFields(object75, ['teamId', 'name'], where74, problems);
        }
        const oneOf76 = object73.answer;
        const where77 = at(path, 'answer');
        if (isPlainObject(oneOf76)) {
          if ('error' in oneOf76) {
            readApiError(oneOf76, where77, problems);
          } else if ('name' in oneOf76) {
            const object78 = asObject(oneOf76, where77, problems);
            if (object78) {
              expectString(object78.name, at(where77, 'name'), problems);
              expectNumber(object78.index, at(where77, 'index'), problems);
              if ('projectToken' in object78) {
                expectString(object78.projectToken, at(where77, 'projectToken'), problems);
              }
              reportUnknownFields(object78, ['name', 'index', 'projectToken'], where77, problems);
            }
          } else {
            reportWrongShape(
              oneOf76,
              '`ApiError` or `{ name: string; index: number; projectToken?: string }`',
              where77,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf76,
            '`ApiError` or `{ name: string; index: number; projectToken?: string }`',
            where77,
            problems
          );
        }
        reportUnknownFields(object73, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'createTeam') {
      const object79 = asObject(oneOf1, path, problems);
      if (object79) {
        expectLiteral(object79.call, 'createTeam', at(path, 'call'), problems);
        const where80 = at(path, 'with');
        const object81 = asObject(object79.with, where80, problems);
        if (object81) {
          expectString(object81.name, at(where80, 'name'), problems);
          reportUnknownFields(object81, ['name'], where80, problems);
        }
        const oneOf82 = object79.answer;
        const where83 = at(path, 'answer');
        if (isPlainObject(oneOf82)) {
          if ('error' in oneOf82) {
            readApiError(oneOf82, where83, problems);
          } else if ('id' in oneOf82) {
            const object84 = asObject(oneOf82, where83, problems);
            if (object84) {
              expectString(object84.id, at(where83, 'id'), problems);
              expectString(object84.name, at(where83, 'name'), problems);
              reportUnknownFields(object84, ['id', 'name'], where83, problems);
            }
          } else {
            reportWrongShape(
              oneOf82,
              '`ApiError` or `{ id: string; name: string }`',
              where83,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf82,
            '`ApiError` or `{ id: string; name: string }`',
            where83,
            problems
          );
        }
        reportUnknownFields(object79, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'listTeams') {
      const object85 = asObject(oneOf1, path, problems);
      if (object85) {
        expectLiteral(object85.call, 'listTeams', at(path, 'call'), problems);
        const where86 = at(path, 'with');
        const map87 = asObject(object85.with, where86, problems);
        if (map87) {
          reportUnknownFields(map87, [], where86, problems);
        }
        const oneOf88 = object85.answer;
        const where89 = at(path, 'answer');
        if (isPlainObject(oneOf88)) {
          if ('error' in oneOf88) {
            readApiError(oneOf88, where89, problems);
          } else if ('teams' in oneOf88) {
            const object90 = asObject(oneOf88, where89, problems);
            if (object90) {
              const where91 = at(where89, 'teams');
              const list92 = asArray(object90.teams, where91, problems);
              if (list92) {
                list92.forEach((entry93, index94) => {
                  const where95 = atIndex(where91, index94);
                  const object96 = asObject(entry93, where95, problems);
                  if (object96) {
                    expectString(object96.id, at(where95, 'id'), problems);
                    expectString(object96.name, at(where95, 'name'), problems);
                    expectNumber(object96.projectCount, at(where95, 'projectCount'), problems);
                    const oneOf97 = object96.role;
                    const where98 = at(where95, 'role');
                    if (typeof oneOf97 === 'string' || oneOf97 === null) {
                      // the value is one of these
                    } else {
                      reportWrongShape(oneOf97, 'a string or `null`', where98, problems);
                    }
                    if ('featureFlags' in object96) {
                      const where99 = at(where95, 'featureFlags');
                      const object100 = asObject(object96.featureFlags, where99, problems);
                      if (object100) {
                        if ('scenes' in object100) {
                          expectBoolean(object100.scenes, at(where99, 'scenes'), problems);
                        }
                        if ('agentSkills' in object100) {
                          expectBoolean(
                            object100.agentSkills,
                            at(where99, 'agentSkills'),
                            problems
                          );
                        }
                        reportUnknownFields(
                          object100,
                          ['scenes', 'agentSkills'],
                          where99,
                          problems
                        );
                      }
                    }
                    reportUnknownFields(
                      object96,
                      ['id', 'name', 'projectCount', 'role', 'featureFlags'],
                      where95,
                      problems
                    );
                  }
                });
              }
              reportUnknownFields(object90, ['teams'], where89, problems);
            }
          } else {
            reportWrongShape(
              oneOf88,
              '`ApiError` or `{ teams: Array<{ id: string; name: string; projectCount: number; role: string | null; featureFlags?: { scenes?: boolean; agentSkills?: boolean } }> }`',
              where89,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf88,
            '`ApiError` or `{ teams: Array<{ id: string; name: string; projectCount: number; role: string | null; featureFlags?: { scenes?: boolean; agentSkills?: boolean } }> }`',
            where89,
            problems
          );
        }
        reportUnknownFields(object85, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'whoAmI') {
      const object101 = asObject(oneOf1, path, problems);
      if (object101) {
        expectLiteral(object101.call, 'whoAmI', at(path, 'call'), problems);
        const where102 = at(path, 'with');
        const map103 = asObject(object101.with, where102, problems);
        if (map103) {
          reportUnknownFields(map103, [], where102, problems);
        }
        const oneOf104 = object101.answer;
        const where105 = at(path, 'answer');
        if (isPlainObject(oneOf104)) {
          if ('error' in oneOf104) {
            readApiError(oneOf104, where105, problems);
          } else if ('name' in oneOf104) {
            const object106 = asObject(oneOf104, where105, problems);
            if (object106) {
              expectString(object106.name, at(where105, 'name'), problems);
              expectString(object106.email, at(where105, 'email'), problems);
              reportUnknownFields(object106, ['name', 'email'], where105, problems);
            }
          } else {
            reportWrongShape(
              oneOf104,
              '`ApiError` or `{ name: string; email: string }`',
              where105,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf104,
            '`ApiError` or `{ name: string; email: string }`',
            where105,
            problems
          );
        }
        reportUnknownFields(object101, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'listProjects') {
      const object107 = asObject(oneOf1, path, problems);
      if (object107) {
        expectLiteral(object107.call, 'listProjects', at(path, 'call'), problems);
        const where108 = at(path, 'with');
        const object109 = asObject(object107.with, where108, problems);
        if (object109) {
          expectString(object109.teamId, at(where108, 'teamId'), problems);
          reportUnknownFields(object109, ['teamId'], where108, problems);
        }
        const oneOf110 = object107.answer;
        const where111 = at(path, 'answer');
        if (isPlainObject(oneOf110)) {
          if ('error' in oneOf110) {
            readApiError(oneOf110, where111, problems);
          } else if ('team' in oneOf110) {
            const object112 = asObject(oneOf110, where111, problems);
            if (object112) {
              const where113 = at(where111, 'team');
              const object114 = asObject(object112.team, where113, problems);
              if (object114) {
                expectString(object114.name, at(where113, 'name'), problems);
                expectString(object114.id, at(where113, 'id'), problems);
                reportUnknownFields(object114, ['name', 'id'], where113, problems);
              }
              const where115 = at(where111, 'projects');
              const list116 = asArray(object112.projects, where115, problems);
              if (list116) {
                list116.forEach((entry117, index118) => {
                  const where119 = atIndex(where115, index118);
                  const object120 = asObject(entry117, where119, problems);
                  if (object120) {
                    expectNumber(object120.index, at(where119, 'index'), problems);
                    expectString(object120.name, at(where119, 'name'), problems);
                    expectNumber(object120.buildCount, at(where119, 'buildCount'), problems);
                    const oneOf121 = object120.mainBranch;
                    const where122 = at(where119, 'mainBranch');
                    if (typeof oneOf121 === 'string' || oneOf121 === null) {
                      // the value is one of these
                    } else {
                      reportWrongShape(oneOf121, 'a string or `null`', where122, problems);
                    }
                    reportUnknownFields(
                      object120,
                      ['index', 'name', 'buildCount', 'mainBranch'],
                      where119,
                      problems
                    );
                  }
                });
              }
              reportUnknownFields(object112, ['team', 'projects'], where111, problems);
            }
          } else {
            reportWrongShape(
              oneOf110,
              '`ApiError` or `{ team: { name: string; id: string }; projects: Array<{ index: number; name: string; buildCount: number; mainBranch: string | null }> }`',
              where111,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf110,
            '`ApiError` or `{ team: { name: string; id: string }; projects: Array<{ index: number; name: string; buildCount: number; mainBranch: string | null }> }`',
            where111,
            problems
          );
        }
        reportUnknownFields(object107, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'openBuild') {
      const object123 = asObject(oneOf1, path, problems);
      if (object123) {
        expectLiteral(object123.call, 'openBuild', at(path, 'call'), problems);
        const where124 = at(path, 'with');
        const object125 = asObject(object123.with, where124, problems);
        if (object125) {
          expectStringArray(object125.platforms, at(where124, 'platforms'), problems);
          if ('pushFacts' in object125) {
            readPushFacts(object125.pushFacts, at(where124, 'pushFacts'), problems);
          }
          reportUnknownFields(object125, ['platforms', 'pushFacts'], where124, problems);
        }
        const oneOf126 = object123.answer;
        const where127 = at(path, 'answer');
        if (isPlainObject(oneOf126)) {
          if ('error' in oneOf126) {
            readApiError(oneOf126, where127, problems);
          } else if ('buildIndex' in oneOf126) {
            const object128 = asObject(oneOf126, where127, problems);
            if (object128) {
              expectNumber(object128.buildIndex, at(where127, 'buildIndex'), problems);
              expectString(object128.url, at(where127, 'url'), problems);
              if ('captureDecision' in object128) {
                readPosedCaptureDecision(
                  object128.captureDecision,
                  at(where127, 'captureDecision'),
                  problems
                );
              }
              if ('hasCiToken' in object128) {
                expectBoolean(object128.hasCiToken, at(where127, 'hasCiToken'), problems);
              }
              if ('buildTicket' in object128) {
                expectString(object128.buildTicket, at(where127, 'buildTicket'), problems);
              }
              reportUnknownFields(
                object128,
                ['buildIndex', 'url', 'captureDecision', 'hasCiToken', 'buildTicket'],
                where127,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf126,
              '`ApiError` or `{ buildIndex: number; url: string; captureDecision?: PosedCaptureDecision; hasCiToken?: boolean; buildTicket?: string }`',
              where127,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf126,
            '`ApiError` or `{ buildIndex: number; url: string; captureDecision?: PosedCaptureDecision; hasCiToken?: boolean; buildTicket?: string }`',
            where127,
            problems
          );
        }
        reportUnknownFields(object123, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'joinBuild') {
      const object129 = asObject(oneOf1, path, problems);
      if (object129) {
        expectLiteral(object129.call, 'joinBuild', at(path, 'call'), problems);
        const where130 = at(path, 'with');
        const object131 = asObject(object129.with, where130, problems);
        if (object131) {
          expectString(object131.joinKey, at(where130, 'joinKey'), problems);
          expectString(object131.platform, at(where130, 'platform'), problems);
          if ('pushFacts' in object131) {
            readPushFactsPlatform(object131.pushFacts, at(where130, 'pushFacts'), problems);
          }
          reportUnknownFields(object131, ['joinKey', 'platform', 'pushFacts'], where130, problems);
        }
        const oneOf132 = object129.answer;
        const where133 = at(path, 'answer');
        if (isPlainObject(oneOf132)) {
          if ('error' in oneOf132) {
            readApiError(oneOf132, where133, problems);
          } else if ('buildIndex' in oneOf132) {
            const object134 = asObject(oneOf132, where133, problems);
            if (object134) {
              expectNumber(object134.buildIndex, at(where133, 'buildIndex'), problems);
              expectStringArray(object134.waitingFor, at(where133, 'waitingFor'), problems);
              if ('startedRun' in object134) {
                readStartedRun(object134.startedRun, at(where133, 'startedRun'), problems);
              }
              reportUnknownFields(
                object134,
                ['buildIndex', 'waitingFor', 'startedRun'],
                where133,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf132,
              '`ApiError` or `{ buildIndex: number; waitingFor: string[]; startedRun?: StartedRun }`',
              where133,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf132,
            '`ApiError` or `{ buildIndex: number; waitingFor: string[]; startedRun?: StartedRun }`',
            where133,
            problems
          );
        }
        reportUnknownFields(object129, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'asyncUpload') {
      const object135 = asObject(oneOf1, path, problems);
      if (object135) {
        expectLiteral(object135.call, 'asyncUpload', at(path, 'call'), problems);
        const where136 = at(path, 'with');
        const object137 = asObject(object135.with, where136, problems);
        if (object137) {
          expectNumber(object137.buildIndex, at(where136, 'buildIndex'), problems);
          expectString(object137.platform, at(where136, 'platform'), problems);
          if ('pushFacts' in object137) {
            readPushFactsPlatform(object137.pushFacts, at(where136, 'pushFacts'), problems);
          }
          reportUnknownFields(
            object137,
            ['buildIndex', 'platform', 'pushFacts'],
            where136,
            problems
          );
        }
        const oneOf138 = object135.answer;
        const where139 = at(path, 'answer');
        if (isPlainObject(oneOf138)) {
          if ('error' in oneOf138) {
            readApiError(oneOf138, where139, problems);
          } else if ('couldRunThisBuildRightNow' in oneOf138) {
            const object140 = asObject(oneOf138, where139, problems);
            if (object140) {
              expectBoolean(
                object140.couldRunThisBuildRightNow,
                at(where139, 'couldRunThisBuildRightNow'),
                problems
              );
              if ('startedRun' in object140) {
                readStartedRun(object140.startedRun, at(where139, 'startedRun'), problems);
              }
              reportUnknownFields(
                object140,
                ['couldRunThisBuildRightNow', 'startedRun'],
                where139,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf138,
              '`ApiError` or `{ couldRunThisBuildRightNow: boolean; startedRun?: StartedRun }`',
              where139,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf138,
            '`ApiError` or `{ couldRunThisBuildRightNow: boolean; startedRun?: StartedRun }`',
            where139,
            problems
          );
        }
        reportUnknownFields(object135, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'closeBuild') {
      const object141 = asObject(oneOf1, path, problems);
      if (object141) {
        expectLiteral(object141.call, 'closeBuild', at(path, 'call'), problems);
        const where142 = at(path, 'with');
        const object143 = asObject(object141.with, where142, problems);
        if (object143) {
          expectNumber(object143.buildIndex, at(where142, 'buildIndex'), problems);
          expectString(object143.runError, at(where142, 'runError'), problems);
          reportUnknownFields(object143, ['buildIndex', 'runError'], where142, problems);
        }
        const oneOf144 = object141.answer;
        const where145 = at(path, 'answer');
        if (isPlainObject(oneOf144)) {
          if ('error' in oneOf144) {
            readApiError(oneOf144, where145, problems);
          } else {
            const map146 = asObject(oneOf144, where145, problems);
            if (map146) {
              reportUnknownFields(map146, [], where145, problems);
            }
          }
        } else {
          reportWrongShape(oneOf144, '`ApiError` or an object', where145, problems);
        }
        reportUnknownFields(object141, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'getNextBuildInfo') {
      const object147 = asObject(oneOf1, path, problems);
      if (object147) {
        expectLiteral(object147.call, 'getNextBuildInfo', at(path, 'call'), problems);
        const where148 = at(path, 'with');
        const object149 = asObject(object147.with, where148, problems);
        if (object149) {
          expectStringArray(object149.platforms, at(where148, 'platforms'), problems);
          reportUnknownFields(object149, ['platforms'], where148, problems);
        }
        const oneOf150 = object147.answer;
        const where151 = at(path, 'answer');
        if (isPlainObject(oneOf150)) {
          if ('error' in oneOf150) {
            readApiError(oneOf150, where151, problems);
          } else if ('nextBuildIndex' in oneOf150) {
            readNextBuildInfoAnswer(oneOf150, where151, problems);
          } else {
            reportWrongShape(oneOf150, '`ApiError` or `NextBuildInfoAnswer`', where151, problems);
          }
        } else {
          reportWrongShape(oneOf150, '`ApiError` or `NextBuildInfoAnswer`', where151, problems);
        }
        reportUnknownFields(object147, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'getStagedUploadUrls') {
      const object152 = asObject(oneOf1, path, problems);
      if (object152) {
        expectLiteral(object152.call, 'getStagedUploadUrls', at(path, 'call'), problems);
        const where153 = at(path, 'with');
        const object154 = asObject(object152.with, where153, problems);
        if (object154) {
          expectStringArray(object154.platforms, at(where153, 'platforms'), problems);
          reportUnknownFields(object154, ['platforms'], where153, problems);
        }
        const oneOf155 = object152.answer;
        const where156 = at(path, 'answer');
        if (isPlainObject(oneOf155)) {
          if ('error' in oneOf155) {
            readApiError(oneOf155, where156, problems);
          } else {
            const map157 = asObject(oneOf155, where156, problems);
            if (map157) {
              reportUnknownFields(map157, [], where156, problems);
            }
          }
        } else {
          reportWrongShape(oneOf155, '`ApiError` or an object', where156, problems);
        }
        reportUnknownFields(object152, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'checkStagedGate') {
      const object158 = asObject(oneOf1, path, problems);
      if (object158) {
        expectLiteral(object158.call, 'checkStagedGate', at(path, 'call'), problems);
        const where159 = at(path, 'with');
        const object160 = asObject(object158.with, where159, problems);
        if (object160) {
          expectString(object160.platform, at(where159, 'platform'), problems);
          expectString(object160.baseFingerprint, at(where159, 'baseFingerprint'), problems);
          reportUnknownFields(object160, ['platform', 'baseFingerprint'], where159, problems);
        }
        const oneOf161 = object158.answer;
        const where162 = at(path, 'answer');
        if (isPlainObject(oneOf161)) {
          if ('error' in oneOf161) {
            readApiError(oneOf161, where162, problems);
          } else if ('outcome' in oneOf161) {
            readStagedGateAnswer(oneOf161, where162, problems);
          } else {
            reportWrongShape(oneOf161, '`ApiError` or `StagedGateAnswer`', where162, problems);
          }
        } else {
          reportWrongShape(oneOf161, '`ApiError` or `StagedGateAnswer`', where162, problems);
        }
        reportUnknownFields(object158, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'trackCliInit') {
      const object163 = asObject(oneOf1, path, problems);
      if (object163) {
        expectLiteral(object163.call, 'trackCliInit', at(path, 'call'), problems);
        const where164 = at(path, 'with');
        const object165 = asObject(object163.with, where164, problems);
        if (object165) {
          expectString(object165.event, at(where164, 'event'), problems);
          reportUnknownFields(object165, ['event'], where164, problems);
        }
        const oneOf166 = object163.answer;
        const where167 = at(path, 'answer');
        if (isPlainObject(oneOf166)) {
          if ('error' in oneOf166) {
            readApiError(oneOf166, where167, problems);
          } else if ('sessionId' in oneOf166) {
            const object168 = asObject(oneOf166, where167, problems);
            if (object168) {
              expectString(object168.sessionId, at(where167, 'sessionId'), problems);
              reportUnknownFields(object168, ['sessionId'], where167, problems);
            }
          } else {
            reportWrongShape(oneOf166, '`ApiError` or `{ sessionId: string }`', where167, problems);
          }
        } else {
          reportWrongShape(oneOf166, '`ApiError` or `{ sessionId: string }`', where167, problems);
        }
        reportUnknownFields(object163, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'startCliLogin') {
      const object169 = asObject(oneOf1, path, problems);
      if (object169) {
        expectLiteral(object169.call, 'startCliLogin', at(path, 'call'), problems);
        const where170 = at(path, 'with');
        const map171 = asObject(object169.with, where170, problems);
        if (map171) {
          reportUnknownFields(map171, [], where170, problems);
        }
        const oneOf172 = object169.answer;
        const where173 = at(path, 'answer');
        if (isPlainObject(oneOf172)) {
          if ('error' in oneOf172) {
            readApiError(oneOf172, where173, problems);
          } else if ('loginId' in oneOf172) {
            const object174 = asObject(oneOf172, where173, problems);
            if (object174) {
              expectString(object174.loginId, at(where173, 'loginId'), problems);
              expectString(object174.authorizeUrl, at(where173, 'authorizeUrl'), problems);
              expectString(object174.expiresAt, at(where173, 'expiresAt'), problems);
              reportUnknownFields(
                object174,
                ['loginId', 'authorizeUrl', 'expiresAt'],
                where173,
                problems
              );
            }
          } else {
            reportWrongShape(
              oneOf172,
              '`ApiError` or `{ loginId: string; authorizeUrl: string; expiresAt: string }`',
              where173,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf172,
            '`ApiError` or `{ loginId: string; authorizeUrl: string; expiresAt: string }`',
            where173,
            problems
          );
        }
        reportUnknownFields(object169, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'pollCliLogin') {
      const object175 = asObject(oneOf1, path, problems);
      if (object175) {
        expectLiteral(object175.call, 'pollCliLogin', at(path, 'call'), problems);
        const where176 = at(path, 'with');
        const object177 = asObject(object175.with, where176, problems);
        if (object177) {
          expectString(object177.loginId, at(where176, 'loginId'), problems);
          reportUnknownFields(object177, ['loginId'], where176, problems);
        }
        const oneOf178 = object175.answer;
        const where179 = at(path, 'answer');
        if (isPlainObject(oneOf178)) {
          if ('error' in oneOf178) {
            readApiError(oneOf178, where179, problems);
          } else if ('email' in oneOf178) {
            const object180 = asObject(oneOf178, where179, problems);
            if (object180) {
              expectLiteral(object180.status, 'approved', at(where179, 'status'), problems);
              expectString(object180.email, at(where179, 'email'), problems);
              expectString(object180.token, at(where179, 'token'), problems);
              reportUnknownFields(object180, ['status', 'email', 'token'], where179, problems);
            }
          } else {
            const object181 = asObject(oneOf178, where179, problems);
            if (object181) {
              expectOneOf(
                object181.status,
                ['pending', 'cancelled', 'expired', 'used'],
                at(where179, 'status'),
                problems
              );
              reportUnknownFields(object181, ['status'], where179, problems);
            }
          }
        } else {
          reportWrongShape(
            oneOf178,
            "`ApiError`, `{ status: 'pending' | 'cancelled' | 'expired' | 'used' }` or `{ status: 'approved'; email: string; token: string }`",
            where179,
            problems
          );
        }
        reportUnknownFields(object175, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'logOutCli') {
      const object182 = asObject(oneOf1, path, problems);
      if (object182) {
        expectLiteral(object182.call, 'logOutCli', at(path, 'call'), problems);
        const where183 = at(path, 'with');
        const map184 = asObject(object182.with, where183, problems);
        if (map184) {
          reportUnknownFields(map184, [], where183, problems);
        }
        const oneOf185 = object182.answer;
        const where186 = at(path, 'answer');
        if (isPlainObject(oneOf185)) {
          if ('error' in oneOf185) {
            readApiError(oneOf185, where186, problems);
          } else {
            const map187 = asObject(oneOf185, where186, problems);
            if (map187) {
              reportUnknownFields(map187, [], where186, problems);
            }
          }
        } else {
          reportWrongShape(oneOf185, '`ApiError` or an object', where186, problems);
        }
        reportUnknownFields(object182, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'sendFeedback') {
      const object188 = asObject(oneOf1, path, problems);
      if (object188) {
        expectLiteral(object188.call, 'sendFeedback', at(path, 'call'), problems);
        const where189 = at(path, 'with');
        const object190 = asObject(object188.with, where189, problems);
        if (object190) {
          expectOneOf(
            object190.kind,
            ['bug', 'missing', 'unclear', 'other'],
            at(where189, 'kind'),
            problems
          );
          expectString(object190.report, at(where189, 'report'), problems);
          reportUnknownFields(object190, ['kind', 'report'], where189, problems);
        }
        const oneOf191 = object188.answer;
        const where192 = at(path, 'answer');
        if (isPlainObject(oneOf191)) {
          if ('error' in oneOf191) {
            readApiError(oneOf191, where192, problems);
          } else if ('reference' in oneOf191) {
            const object193 = asObject(oneOf191, where192, problems);
            if (object193) {
              expectString(object193.reference, at(where192, 'reference'), problems);
              reportUnknownFields(object193, ['reference'], where192, problems);
            }
          } else {
            reportWrongShape(oneOf191, '`ApiError` or `{ reference: string }`', where192, problems);
          }
        } else {
          reportWrongShape(oneOf191, '`ApiError` or `{ reference: string }`', where192, problems);
        }
        reportUnknownFields(object188, ['call', 'with', 'answer'], path, problems);
      }
    } else if (oneOf1.call === 'tradeGitHubIdToken') {
      const object194 = asObject(oneOf1, path, problems);
      if (object194) {
        expectLiteral(object194.call, 'tradeGitHubIdToken', at(path, 'call'), problems);
        const where195 = at(path, 'with');
        const object196 = asObject(object194.with, where195, problems);
        if (object196) {
          expectString(object196.repository, at(where195, 'repository'), problems);
          expectString(object196.teamId, at(where195, 'teamId'), problems);
          reportUnknownFields(object196, ['repository', 'teamId'], where195, problems);
        }
        const oneOf197 = object194.answer;
        const where198 = at(path, 'answer');
        if (isPlainObject(oneOf197)) {
          if ('error' in oneOf197) {
            readApiError(oneOf197, where198, problems);
          } else if ('token' in oneOf197) {
            const object199 = asObject(oneOf197, where198, problems);
            if (object199) {
              expectLiteral(object199.status, 'signed-in', at(where198, 'status'), problems);
              expectString(object199.token, at(where198, 'token'), problems);
              reportUnknownFields(object199, ['status', 'token'], where198, problems);
            }
          } else if ('teamName' in oneOf197) {
            const object200 = asObject(oneOf197, where198, problems);
            if (object200) {
              expectLiteral(object200.status, 'not-connected', at(where198, 'status'), problems);
              expectString(object200.teamName, at(where198, 'teamName'), problems);
              reportUnknownFields(object200, ['status', 'teamName'], where198, problems);
            }
          } else {
            reportWrongShape(
              oneOf197,
              "`ApiError`, `{ status: 'signed-in'; token: string }` or `{ status: 'not-connected'; teamName: string }`",
              where198,
              problems
            );
          }
        } else {
          reportWrongShape(
            oneOf197,
            "`ApiError`, `{ status: 'signed-in'; token: string }` or `{ status: 'not-connected'; teamName: string }`",
            where198,
            problems
          );
        }
        reportUnknownFields(object194, ['call', 'with', 'answer'], path, problems);
      }
    } else {
      reportUnknownName(
        oneOf1.call,
        [
          'getBuildStatus',
          'getStoriesDiffScope',
          'createProject',
          'createTeam',
          'listTeams',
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
      "`{ call: 'getBuildStatus'; with: { buildIndex: number }; answer: ApiError | BuildStatusAnswer | null }`, `{ call: 'getStoriesDiffScope'; with: { buildIndex: number; platform: 'android' | 'ios'; after?: string }; answer: ApiError | { isCut: boolean; nextAfter?: string | null; quickCheck?: 'NOT_NEEDED' | 'RUNNING' | 'FINISHED' | 'FAILED' | null; stories: Array<{ storyId: string; deviceId: string; hasDiffScopeData: boolean; state: string; record: { checks: Array<{ answer: string; name: string; tone: string; count?: number | null; isDeciding?: boolean | null }>; reason: string; test: number; changedFiles?: string[] | null; comparedWithTest?: number | null; drawnLines?: Array<{ kind: string; number: number; text: string }> | null; drawnStoryPastRetention?: boolean | null; obstacles?: Array<{ cause: string }> | null; outcome?: string | null; reachedThrough?: string[] | null; unansweredReads?: Array<{ count: number; kind: string }> | null; verdictCause?: string | null; wholeTestFile?: string | null; wholeTestReason?: string | null } | null }> } | null }`, `{ call: 'createProject'; with: { teamId: string; name: string }; answer: ApiError | { name: string; index: number; projectToken?: string } }`, `{ call: 'createTeam'; with: { name: string }; answer: ApiError | { id: string; name: string } }`, `{ call: 'listTeams'; with: Record<string, never>; answer: ApiError | { teams: Array<{ id: string; name: string; projectCount: number; role: string | null; featureFlags?: { scenes?: boolean; agentSkills?: boolean } }> } }`, `{ call: 'whoAmI'; with: Record<string, never>; answer: ApiError | { name: string; email: string } }`, `{ call: 'listProjects'; with: { teamId: string }; answer: ApiError | { team: { name: string; id: string }; projects: Array<{ index: number; name: string; buildCount: number; mainBranch: string | null }> } }`, `{ call: 'openBuild'; with: { platforms: string[]; pushFacts?: PushFacts }; answer: ApiError | { buildIndex: number; url: string; captureDecision?: PosedCaptureDecision; hasCiToken?: boolean; buildTicket?: string } }`, `{ call: 'joinBuild'; with: { joinKey: string; platform: string; pushFacts?: PushFactsPlatform }; answer: ApiError | { buildIndex: number; waitingFor: string[]; startedRun?: StartedRun } }`, `{ call: 'asyncUpload'; with: { buildIndex: number; platform: string; pushFacts?: PushFactsPlatform }; answer: ApiError | { couldRunThisBuildRightNow: boolean; startedRun?: StartedRun } }`, `{ call: 'closeBuild'; with: { buildIndex: number; runError: string }; answer: ApiError | Record<string, never> }`, `{ call: 'getNextBuildInfo'; with: { platforms: string[] }; answer: ApiError | NextBuildInfoAnswer }`, `{ call: 'getStagedUploadUrls'; with: { platforms: string[] }; answer: ApiError | Record<string, never> }`, `{ call: 'checkStagedGate'; with: { platform: string; baseFingerprint: string }; answer: ApiError | StagedGateAnswer }`, `{ call: 'trackCliInit'; with: { event: string }; answer: ApiError | { sessionId: string } }`, `{ call: 'startCliLogin'; with: Record<string, never>; answer: ApiError | { loginId: string; authorizeUrl: string; expiresAt: string } }`, `{ call: 'pollCliLogin'; with: { loginId: string }; answer: ApiError | { status: 'pending' | 'cancelled' | 'expired' | 'used' } | { status: 'approved'; email: string; token: string } }`, `{ call: 'logOutCli'; with: Record<string, never>; answer: ApiError | Record<string, never> }`, `{ call: 'sendFeedback'; with: { kind: 'bug' | 'missing' | 'unclear' | 'other'; report: string }; answer: ApiError | { reference: string } }` or `{ call: 'tradeGitHubIdToken'; with: { repository: string; teamId: string }; answer: ApiError | { status: 'signed-in'; token: string } | { status: 'not-connected'; teamName: string } }`",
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
    if ('pods' in object1) {
      expectOneOf(object1.pods, ['installed', 'current'], at(path, 'pods'), problems);
    }
    if ('scenes' in object1) {
      expectOneOf(object1.scenes, ['on', 'off'], at(path, 'scenes'), problems);
    }
    if ('podInstall' in object1) {
      const where10 = at(path, 'podInstall');
      const object11 = asObject(object1.podInstall, where10, problems);
      if (object11) {
        expectLiteral(object11.through, 'bundler', at(where10, 'through'), problems);
        expectLiteral(object11.sherloBuild, 'unset', at(where10, 'sherloBuild'), problems);
        reportUnknownFields(object11, ['through', 'sherloBuild'], where10, problems);
      }
    }
    if ('enter' in object1) {
      expectOneOf(object1.enter, ['pressed', 'closed', 'nobody'], at(path, 'enter'), problems);
    }
    if ('sshHostNames' in object1) {
      const where12 = at(path, 'sshHostNames');
      const map13 = asObject(object1.sshHostNames, where12, problems);
      if (map13) {
        for (const key14 of Object.keys(map13)) {
          const oneOf15 = map13[key14];
          const where16 = atKey(where12, key14);
          if (typeof oneOf15 === 'string' || oneOf15 === null) {
            // the value is one of these
          } else {
            reportWrongShape(oneOf15, 'a string or `null`', where16, problems);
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
        'pods',
        'scenes',
        'podInstall',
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
          const where107 = at(path, 'lastRun');
          const object108 = asObject(object72.lastRun, where107, problems);
          if (object108) {
            expectOneOf(
              object108.ending,
              ['captured', 'never-reached', 'never-settled'],
              at(where107, 'ending'),
              problems
            );
            expectStringArray(object108.route, at(where107, 'route'), problems);
            expectNumber(object108.refused, at(where107, 'refused'), problems);
            reportUnknownFields(object108, ['ending', 'route', 'refused'], where107, problems);
          }
        }
        if ('screen' in object72) {
          const where109 = at(path, 'screen');
          const object110 = asObject(object72.screen, where109, problems);
          if (object110) {
            expectStringArray(object110.words, at(where109, 'words'), problems);
            expectNumber(object110.views, at(where109, 'views'), problems);
            reportUnknownFields(object110, ['words', 'views'], where109, problems);
          }
        }
        if ('endedEarly' in object72) {
          const where111 = at(path, 'endedEarly');
          const object112 = asObject(object72.endedEarly, where111, problems);
          if (object112) {
            expectNumber(object112.afterMs, at(where111, 'afterMs'), problems);
            expectOneOf(
              object112.stuckOn,
              ['consent', 'sign-in'],
              at(where111, 'stuckOn'),
              problems
            );
            if ('button' in object112) {
              expectString(object112.button, at(where111, 'button'), problems);
            }
            reportUnknownFields(object112, ['afterMs', 'stuckOn', 'button'], where111, problems);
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
      const object113 = asObject(oneOf1, path, problems);
      if (object113) {
        expectStringArray(object113.stories, at(path, 'stories'), problems);
        const oneOf114 = object113.settled;
        const where115 = at(path, 'settled');
        if (oneOf114 === 'timed-out') {
          // the value is one of these
        } else if (isPlainObject(oneOf114)) {
          const object116 = asObject(oneOf114, where115, problems);
          if (object116) {
            expectNumber(object116.ms, at(where115, 'ms'), problems);
            expectNumber(object116.frames, at(where115, 'frames'), problems);
            reportUnknownFields(object116, ['ms', 'frames'], where115, problems);
          }
        } else {
          reportWrongShape(
            oneOf114,
            '`"timed-out"` or `{ ms: number; frames: number }`',
            where115,
            problems
          );
        }
        if ('changing' in object113) {
          expectStringArray(object113.changing, at(path, 'changing'), problems);
        }
        if ('stillReal' in object113) {
          expectStringArray(object113.stillReal, at(path, 'stillReal'), problems);
        }
        if ('unanswered' in object113) {
          const where117 = at(path, 'unanswered');
          const list118 = asArray(object113.unanswered, where117, problems);
          if (list118) {
            list118.forEach((entry119, index120) => {
              readUnansweredRequest(entry119, atIndex(where117, index120), problems);
            });
          }
        }
        if ('threw' in object113) {
          const where121 = at(path, 'threw');
          const object122 = asObject(object113.threw, where121, problems);
          if (object122) {
            expectString(object122.name, at(where121, 'name'), problems);
            expectString(object122.message, at(where121, 'message'), problems);
            reportUnknownFields(object122, ['name', 'message'], where121, problems);
          }
        }
        if ('parts' in object113) {
          expectNumber(object113.parts, at(path, 'parts'), problems);
        }
        if ('hasNetworkImage' in object113) {
          expectBoolean(object113.hasNetworkImage, at(path, 'hasNetworkImage'), problems);
        }
        readPosedView(object113.tree, at(path, 'tree'), problems);
        reportUnknownFields(
          object113,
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
      "`\"no-bundler\"`, `\"no-app\"`, `{ stories: string[]; crashed: { name?: string; message?: string } }`, `{ stories: string[]; brokenFiles: BrokenStoryFile[] }`, `{ stories: string[]; settled: 'timed-out' | { ms: number; frames: number }; changing?: string[]; stillReal?: string[]; unanswered?: UnansweredRequest[]; threw?: { name: string; message: string }; parts?: number; hasNetworkImage?: boolean; tree: PosedView }`, `{ scenes: string[]; threwAtBoot: { name: string; message: string; file: string; line: number } }`, `{ scenes: string[]; bundleFailure: { kind: 'other' | 'syntax' | 'unresolved-import'; message: string; file?: string; line?: number; column?: number; frame?: string[]; importPath?: string; knownToTheTypeCheck?: string } }`, `{ scenes: string[]; route: string[]; bootMs: number; reachedMs: number; playDone: PosedPlayStep[]; targetMissing: { tap: string; limitMs: number } | { longPress: string; limitMs: number } | { type: string; limitMs: number } | { swipe: string; direction: 'left' | 'right' | 'up' | 'down'; limitMs: number } }`, `{ scenes: string[]; everyScene: PosedSceneRun[] }`, `{ scenes: string[]; route: string[]; bootMs: number; reachedMs: number; play: PosedPlayStep[]; settled: 'timed-out' | { ms: number; frames: number }; changing?: string[]; unanswered?: PosedRefused[]; tree: PosedView; threw?: { name: string; message: string; file?: string; line?: number }; answerFindings?: AnswerFinding[]; loggedErrors?: { messages: Array<{ message: string; times: number }>; moreLeftOut: number }; mockNotApplied?: Array<{ module: string; why?: 'bundler-had-not-seen-it' }>; letThrough?: UnansweredRequest[]; phoneNotApplied?: PhoneNotApplied[] }` or `{ scenes: string[]; ready: string; stayedOn: string[]; stillReal?: string[]; unanswered?: PosedRefused[]; threw?: { name: string; message: string; file?: string; line?: number }; answerFindings?: AnswerFinding[]; loggedErrors?: { messages: Array<{ message: string; times: number }>; moreLeftOut: number }; mockNotApplied?: Array<{ module: string; why?: 'bundler-had-not-seen-it' }>; letThrough?: UnansweredRequest[]; phoneNotApplied?: PhoneNotApplied[]; crashCause?: { dataPath: string; gave: string; appExpects: string }; lastRun?: { ending: 'captured' | 'never-reached' | 'never-settled'; route: string[]; refused: number }; screen?: { words: string[]; views: number }; endedEarly?: { afterMs: number; stuckOn: 'consent' | 'sign-in'; button?: string } }`",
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
              expectOneOf(object35.platform, ['android', 'ios'], at(where34, 'platform'), problems);
              reportUnknownFields(object35, ['id', 'osVersion', 'platform'], where34, problems);
            }
          });
        }
      } else {
        reportWrongShape(
          oneOf29,
          "`Array<{ id: string; osVersion: string; platform: 'android' | 'ios' }>` or `null`",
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
            readBuildStatusPlatform(object38.android, at(where37, 'android'), problems);
          }
          if ('ios' in object38) {
            readBuildStatusPlatform(object38.ios, at(where37, 'ios'), problems);
          }
          reportUnknownFields(object38, ['android', 'ios'], where37, problems);
        }
      } else {
        reportWrongShape(
          oneOf36,
          '`{ android?: BuildStatusPlatform; ios?: BuildStatusPlatform }` or `null`',
          where37,
          problems
        );
      }
    }
    if ('stories' in object1) {
      const oneOf39 = object1.stories;
      const where40 = at(path, 'stories');
      if (oneOf39 === null) {
        // the value is one of these
      } else if (Array.isArray(oneOf39)) {
        const list41 = asArray(oneOf39, where40, problems);
        if (list41) {
          list41.forEach((entry42, index43) => {
            const where44 = atIndex(where40, index43);
            const object45 = asObject(entry42, where44, problems);
            if (object45) {
              expectString(object45.name, at(where44, 'name'), problems);
              expectString(object45.status, at(where44, 'status'), problems);
              const oneOf46 = object45.baseline;
              const where47 = at(where44, 'baseline');
              if (oneOf46 === null) {
                // the value is one of these
              } else if (isPlainObject(oneOf46)) {
                const object48 = asObject(oneOf46, where47, problems);
                if (object48) {
                  expectNumber(object48.buildIndex, at(where47, 'buildIndex'), problems);
                  reportUnknownFields(object48, ['buildIndex'], where47, problems);
                }
              } else {
                reportWrongShape(oneOf46, '`{ buildIndex: number }` or `null`', where47, problems);
              }
              if ('reason' in object45) {
                const oneOf49 = object45.reason;
                const where50 = at(where44, 'reason');
                if (typeof oneOf49 === 'string' || oneOf49 === null) {
                  // the value is one of these
                } else {
                  reportWrongShape(oneOf49, 'a string or `null`', where50, problems);
                }
              }
              if ('candidates' in object45) {
                const oneOf51 = object45.candidates;
                const where52 = at(where44, 'candidates');
                if (oneOf51 === null) {
                  // the value is one of these
                } else if (Array.isArray(oneOf51)) {
                  const list53 = asArray(oneOf51, where52, problems);
                  if (list53) {
                    list53.forEach((entry54, index55) => {
                      const where56 = atIndex(where52, index55);
                      const object57 = asObject(entry54, where56, problems);
                      if (object57) {
                        expectNumber(object57.buildIndex, at(where56, 'buildIndex'), problems);
                        reportUnknownFields(object57, ['buildIndex'], where56, problems);
                      }
                    });
                  }
                } else {
                  reportWrongShape(
                    oneOf51,
                    '`Array<{ buildIndex: number }>` or `null`',
                    where52,
                    problems
                  );
                }
              }
              reportUnknownFields(
                object45,
                ['name', 'status', 'baseline', 'reason', 'candidates'],
                where44,
                problems
              );
            }
          });
        }
      } else {
        reportWrongShape(
          oneOf39,
          '`Array<{ name: string; status: string; baseline: { buildIndex: number } | null; reason?: string | null; candidates?: Array<{ buildIndex: number }> | null }>` or `null`',
          where40,
          problems
        );
      }
    }
    if ('diffScope' in object1) {
      const where58 = at(path, 'diffScope');
      const object59 = asObject(object1.diffScope, where58, problems);
      if (object59) {
        expectString(object59.reason, at(where58, 'reason'), problems);
        expectStringArray(object59.captured, at(where58, 'captured'), problems);
        expectStringArray(object59.inherited, at(where58, 'inherited'), problems);
        const oneOf60 = object59.ancestorBuildIndex;
        const where61 = at(where58, 'ancestorBuildIndex');
        if (typeof oneOf60 === 'number' || oneOf60 === null) {
          // the value is one of these
        } else {
          reportWrongShape(oneOf60, 'a number or `null`', where61, problems);
        }
        reportUnknownFields(
          object59,
          ['reason', 'captured', 'inherited', 'ancestorBuildIndex'],
          where58,
          problems
        );
      }
    }
    if ('noPicture' in object1) {
      const where62 = at(path, 'noPicture');
      const list63 = asArray(object1.noPicture, where62, problems);
      if (list63) {
        list63.forEach((entry64, index65) => {
          const where66 = atIndex(where62, index65);
          const object67 = asObject(entry64, where66, problems);
          if (object67) {
            expectOneOf(object67.kind, ['scene', 'story'], at(where66, 'kind'), problems);
            expectString(object67.name, at(where66, 'name'), problems);
            expectString(object67.device, at(where66, 'device'), problems);
            expectString(object67.reason, at(where66, 'reason'), problems);
            reportUnknownFields(object67, ['kind', 'name', 'device', 'reason'], where66, problems);
          }
        });
      }
    }
    if ('runFailure' in object1) {
      const where68 = at(path, 'runFailure');
      const object69 = asObject(object1.runFailure, where68, problems);
      if (object69) {
        const oneOf70 = object69.stage;
        const where71 = at(where68, 'stage');
        if (typeof oneOf70 === 'string' || oneOf70 === null) {
          // the value is one of these
        } else {
          reportWrongShape(oneOf70, 'a string or `null`', where71, problems);
        }
        const oneOf72 = object69.device;
        const where73 = at(where68, 'device');
        if (typeof oneOf72 === 'string' || oneOf72 === null) {
          // the value is one of these
        } else {
          reportWrongShape(oneOf72, 'a string or `null`', where73, problems);
        }
        expectString(object69.cause, at(where68, 'cause'), problems);
        expectString(object69.reference, at(where68, 'reference'), problems);
        expectBoolean(object69.retried, at(where68, 'retried'), problems);
        reportUnknownFields(
          object69,
          ['stage', 'device', 'cause', 'reference', 'retried'],
          where68,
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
            ],
            at(where6, 'id'),
            problems
          );
          expectString(object7.osVersion, at(where6, 'osVersion'), problems);
          expectOneOf(object7.theme, ['dark', 'light'], at(where6, 'theme'), problems);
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
          expectOneOf(object13.platform, ['android', 'ios'], at(where12, 'platform'), problems);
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
