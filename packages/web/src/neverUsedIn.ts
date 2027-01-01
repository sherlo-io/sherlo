// The Differences of a scene its page never used: a picture fails on them, a page held open warns.
import type { WebMockRun } from '../mocking-engine/web.js';
import { neverUsed, neverUsedDifferences } from './builtIn/scenes/index.js';
import type { PagePart } from './packedParts.js';

/** A Difference, and the places of its parts in the packed `given`. */
export type PackedDifference = { name: string; parts: number[] };

/** One sentence for each Difference nothing of which was used. Ask once the scene is ready. */
export function neverUsedIn(
  scene: { name: string; differences?: PackedDifference[] },
  /** The unpacked `given`, whole and in order. */
  parts: PagePart[],
  mocks: Pick<WebMockRun, 'findings'>
): string[] {
  return neverUsedDifferences(
    (scene.differences ?? []).map(({ name, parts: places }) => ({
      name,
      held: places.map((place) => parts[place]),
    })),
    {
      declared: parts,
      unmatchedRules: mocks
        .findings()
        .flatMap((finding) => (finding.kind === 'unmatched-rule' ? [finding.rule] : [])),
    }
  ).map((name) => neverUsed(scene.name, name));
}
