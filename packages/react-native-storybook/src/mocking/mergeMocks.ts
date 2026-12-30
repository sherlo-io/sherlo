import type { MockDeclaration, StoryMocks } from '../interface';

// Precedence: story > meta > global. For any module, the fakes of the levels that name it merge
// part by part, recursively for nested objects: the most specific level that names a part wins
// that part, and a part it leaves out still comes from an outer level. A factory, or a part that
// is a function or a class, is the more specific one whole. Modules an inner level leaves
// untouched still come through from whichever outer level declared them.
//
// The engine runs one list in which a later fake of a module merges over an earlier one, so
// concatenating the levels, the project's first, IS the precedence rule.
//
// NETWORK RULES CARRY THE SAME PRECEDENCE. A request is answered by the LAST rule that matches
// it, so the story's rules win over its file's, and its file's over the project's. A rule an outer
// level declared for the same matcher is still there, and still answers every request the inner
// levels left alone - which is what "added to" means for a level that declares rules of its own.
//
// A SCENE'S `given` LIST USES THE SAME RULE WITH THE LIST'S ORDER AS THE LEVELS (activateSceneMocks,
// in ../storyMocks).
export function mergeStoryMocks(
  global: StoryMocks = {},
  meta: StoryMocks = {},
  story: StoryMocks = {}
): MockDeclaration[] {
  return [global, meta, story].flatMap(declarationsOf);
}

/** The mocks of one level as a list: the object form declares one fake for each module it names. */
export function declarationsOf(mocks: StoryMocks): MockDeclaration[] {
  if (Array.isArray(mocks)) return mocks;
  return Object.entries(mocks).map(([moduleKey, definition]) => ({
    kind: 'module',
    moduleKey,
    fakes: definition as Record<string, unknown>,
  }));
}
