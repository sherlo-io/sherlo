/**
 * WHAT TO TEST NEXT - pure, no file system, no git: the app's source files and the git signals
 * in, a ranked list out.
 *
 * ZERO CONFIG. Every signal comes from the code or from `git log`, and every threshold is a rank
 * within this app, never a fixed number. ./screenGraph tells what each component file is and which
 * files draw it, ./placedScenes which scenes show it; this file makes items of them and ranks them.
 *
 *   entry     a component that draws but is never rendered as a JSX tag: nobody imports its file
 *             (Expo Router's `app/`) and it has a default export, or it is only passed as a value
 *             (`component={X}`). In a web app a route is one even as a tag (`element={<Home />}`).
 *             Never a file of a workspace package. An entry is a scene, or a story when the team
 *             has scenes off; any other component is a story.
 *   owned     a file only one entry reaches through JSX tags. It is part of that entry's item,
 *             not an item of its own.
 *   wrapper   renders `{children}` and has no drawing condition: its look never changes.
 *   shown     a scene opens its address or draws it, or a story file imports it. An entry that is
 *             shown stays in the list, with what its scenes leave out; another component only when
 *             its stories miss a variant.
 *
 * Rules that settle what the graph alone gets wrong (the cheap misclassifications):
 *   - a file drawn around the routes (Expo Router's `_layout`, Next's `_app`) is never a screen;
 *   - a file-based route is named by its route path (`series/[id]`, `login`);
 *   - a thin file (one app component beside wrappers, no drawing condition, nothing that opens) is
 *     not the screen: the component it renders is, and so on down, so a `*.container.tsx` is named
 *     by the screen it renders;
 *   - an entry that is no route, is not loaded lazily by a route map and has no scene is marked
 *     `unsure`, with the reason the rules cannot tell.
 */
import { isOfPackage } from './appFiles';
import { makeNeverGiven } from './givenValues';
import { openingsInNoScene, placeScenes } from './placedScenes';
import type { ScreenGraph } from './screenGraph';
import type { WrittenScenes } from './writtenScenes';

/** What git says about one file over the window. */
export type FileHistory = {
  changes: number;
  /** Lines rewritten within 21 days of being written. */
  rework: number;
  reverts: number;
  /** Commits whose subject is a Conventional Commits `fix`. */
  fixes: number;
};

export type SuggestItem = {
  kind: 'scene' | 'story';
  /** A route file's route path (`series/[id]`), else the component's name. */
  name: string;
  /** The real screen: behind a thin route file, the one component it renders. */
  file: string;
  /** The thin route file in front of `file`, when there is one. */
  routeFile?: string;
  reason: string;
  /** How many scenes, and how many story files, show it already. */
  scenes: number;
  stories: number;
  /** How many things it may open, and how many of them no scene names. */
  opens: number;
  opensInNoScene: number;
  /**
   * How many values its code compares a field to, in a condition that decides what is drawn, and the
   * scenes never give a field of that name (./givenValues).
   */
  valuesNeverGiven: number;
  /** `test`: a story or scene already tells it; `rule`: the rules settled it; `unsure`: they could not. */
  source: 'test' | 'rule' | 'unsure';
  /** Why the rules could not settle whether this is a screen; the agent decides. */
  unsure?: string;
  score: number;
};

type Suggestion = {
  items: SuggestItem[];
  wrappers: number;
  /** The parts left out of the list: a story or a scene shows them, and no variant is missing. */
  shownParts: number;
  entries: number;
  /** The ids of the scenes the code ties to no screen. */
  scenesOfNoScreen: string[];
};

/**
 * The ranked suggestions for an app. `variants` maps a story-covered file to the variant it lacks.
 * `scenes`: the scenes the project has; undefined when scenes are off for the project's team, and a
 * screen is then offered as a story too.
 */
export function suggestItems(params: {
  graph: ScreenGraph;
  /** Undefined when git could not read it: the code alone ranks. */
  history: Map<string, FileHistory> | undefined;
  variants: Map<string, string>;
  scenes: WrittenScenes | undefined;
}): Suggestion {
  const { graph, scenes: written } = params;
  const { facts, components, wrappers, entries, passed, ownersOf, closure, labelOf } = graph;
  const { realScreenOf, lazyRouted, storiesOf, routes, opensIn, partsOf, valuesIn } = graph;
  const placed = placeScenes(graph, written?.scenes ?? []);

  const neverGiven = written && makeNeverGiven(graph, written.modules);

  type Draft = {
    kind: SuggestItem['kind'];
    file: string;
    history: FileHistory;
    states: number;
    reach: number;
    scenes: number;
    stories: number;
    opens: number;
    opensInNoScene: number;
    valuesNeverGiven: number;
    variant?: string;
    /** The real screen when it is not `file`. */
    screen?: string;
    routeName?: string;
    unsure?: string;
  };
  const drafts: Draft[] = [];
  let shownParts = 0;
  const none: FileHistory = { changes: 0, rework: 0, reverts: 0, fixes: 0 };
  const historyOf = (file: string) => params.history?.get(file) ?? none;

  for (const file of components) {
    if (wrappers.has(file)) continue;
    if (entries.has(file)) {
      const members = [
        file,
        ...[...closure.get(file)!].filter(
          (member) => ownersOf.get(member)?.size === 1 && !wrappers.has(member)
        ),
      ];
      const scenes = placed.byFile.get(file) ?? [];
      const opens = opensIn(file);
      const total = { changes: 0, rework: 0, reverts: 0, fixes: 0 };
      for (const member of members) {
        const value = historyOf(member);
        total.changes += value.changes;
        total.rework += value.rework;
        total.reverts += value.reverts;
        total.fixes += value.fixes;
      }
      drafts.push({
        kind: params.scenes ? 'scene' : 'story',
        file,
        history: total,
        // What a prop opens changes the look as a drawn condition does.
        states:
          members.reduce((sum, member) => sum + facts.get(member)!.states, 0) +
          opens.filter(({ when }) => when).length,
        reach: 0,
        scenes: scenes.length,
        stories: storiesOf.get(file)?.size ?? 0,
        opens: opens.length,
        opensInNoScene: openingsInNoScene(opens, scenes).length,
        valuesNeverGiven: neverGiven
          ? new Set(
              valuesIn(partsOf(file)).flatMap((field) =>
                neverGiven(field).map(({ is }) => `${field.name} ${is}`)
              )
            ).size
          : 0,
        variant: params.variants.get(file),
        screen: realScreenOf(file),
        routeName: routes.get(file)?.name,
        unsure:
          routes.has(file) || lazyRouted.has(file) || scenes.length > 0
            ? undefined
            : passed.has(file)
              ? 'passed as a value: a screen, or a list part such as a header or a separator?'
              : 'no file imports it and it is not a route: a lazy screen or home-made navigation?',
      });
    } else if (!isOfPackage(file)) {
      const variant = params.variants.get(file);
      const isShown = storiesOf.has(file) || placed.byFile.has(file);
      if (!variant && isShown) shownParts += 1;
      if (!variant && (isShown || ownersOf.get(file)?.size === 1)) continue;
      drafts.push({
        kind: 'story',
        file,
        history: historyOf(file),
        states: facts.get(file)!.states,
        reach: ownersOf.get(file)?.size ?? 0,
        scenes: placed.byFile.get(file)?.length ?? 0,
        stories: storiesOf.get(file)?.size ?? 0,
        opens: opensIn(file).length,
        opensInNoScene: 0,
        valuesNeverGiven: 0,
        variant,
      });
    }
  }

  // Ranks within this app: the share of items a value beats, a tie counting half.
  function percentiles(values: number[]): number[] {
    const sorted = [...values].sort((a, b) => a - b);
    return values.map((value) => {
      if (value <= 0) return 0;
      const below = sorted.filter((other) => other < value).length;
      const equal = sorted.filter((other) => other === value).length;
      return (below + equal / 2) / sorted.length;
    });
  }
  const signal = (pick: (draft: Draft) => number) => {
    const values = drafts.map(pick);
    return { values, ranks: percentiles(values), max: Math.max(0, ...values) };
  };
  const changes = signal((d) => d.history.changes);
  const rework = signal((d) => d.history.rework);
  const trouble = signal((d) => d.history.reverts + d.history.fixes);
  const states = signal((d) => d.states);
  const storyDrafts = drafts.filter((d) => d.kind === 'story');
  const storyReach = percentiles(storyDrafts.map((d) => d.reach));

  const items = drafts.map((draft, index): SuggestItem => {
    const reachRank = draft.kind === 'story' ? storyReach[storyDrafts.indexOf(draft)] : undefined;
    // The geometric mean of (1 + rank) over the signals the item has: a scene has no reach.
    const ranks = [
      changes.ranks[index],
      rework.ranks[index],
      trouble.ranks[index],
      states.ranks[index],
    ];
    if (reachRank !== undefined) ranks.push(reachRank);
    let score = Math.exp(ranks.reduce((sum, rank) => sum + Math.log(1 + rank), 0) / ranks.length);
    // It is shown already: only what its tests leave out is left to do, when there is any.
    const isShown = draft.scenes + draft.stories > 0;
    if (isShown) score *= draft.variant || draft.opensInNoScene > 0 ? 0.7 : 0.5;

    const phrases: { text: string; strength: number }[] = [];
    if (changes.values[index] > 0 && changes.ranks[index] >= 0.8) {
      phrases.push({
        text: changes.values[index] === changes.max ? 'changed most' : 'changed often',
        strength: changes.ranks[index],
      });
    }
    if (rework.values[index] > 0 && rework.ranks[index] >= 0.8) {
      phrases.push({ text: 'rewritten often', strength: rework.ranks[index] });
    }
    const { reverts, fixes } = draft.history;
    if (reverts > 0) {
      const times = reverts === 1 ? 'once' : reverts === 2 ? 'twice' : `${reverts} times`;
      phrases.push({ text: `reverted ${times}`, strength: 0.95 });
    }
    if (fixes > 0 && trouble.ranks[index] >= 0.8) {
      phrases.push({
        text: `${fixes} ${fixes === 1 ? 'fix' : 'fixes'}`,
        strength: trouble.ranks[index],
      });
    }
    if (draft.reach >= 3 && (reachRank ?? 0) >= 0.7) {
      phrases.push({ text: `on ${draft.reach} screens`, strength: reachRank ?? 0 });
    }
    if (draft.states >= 5 && states.ranks[index] >= 0.7) {
      phrases.push({ text: `${draft.states} states`, strength: states.ranks[index] });
    }
    phrases.sort((a, b) => b.strength - a.strength);
    let reason = phrases
      .slice(0, 2)
      .map((phrase) => phrase.text)
      .join(', ');
    if (!reason) {
      reason =
        draft.history.changes > 0
          ? `changed ${draft.history.changes} times`
          : draft.states > 0
            ? `${draft.states} states`
            : params.history
              ? 'no history yet'
              : 'no conditions found';
    }
    const { scenes, stories, opens, opensInNoScene, valuesNeverGiven, variant } = draft;
    if (isShown) {
      reason =
        scenes > 0
          ? `has ${scenes} ${scenes === 1 ? 'scene' : 'scenes'}`
          : `has ${stories} ${stories === 1 ? 'story file' : 'story files'}`;
    }
    if (variant) reason += `, add variant: ${variant}`;
    if (opens > 0) reason += `, ${opens} ${opens === 1 ? 'thing' : 'things'} may open`;
    if (scenes > 0 && draft.kind === 'scene') {
      if (opens > 0) reason += ` (${opensInNoScene} in no scene by name)`;
      if (valuesNeverGiven > 0) {
        const values = valuesNeverGiven === 1 ? 'value' : 'values';
        reason += `, ${valuesNeverGiven} ${values} never given by field name`;
      }
    }
    const screen = draft.screen ?? draft.file;
    return {
      kind: draft.kind,
      name: draft.routeName ?? labelOf(screen),
      file: screen,
      ...(screen !== draft.file && { routeFile: draft.file }),
      reason,
      scenes,
      stories,
      opens,
      opensInNoScene,
      valuesNeverGiven,
      source: draft.unsure ? 'unsure' : isShown ? 'test' : 'rule',
      ...(draft.unsure && { unsure: draft.unsure }),
      score,
    };
  });

  items.sort((a, b) => b.score - a.score || a.file.localeCompare(b.file));
  return {
    items,
    wrappers: [...wrappers].filter((file) => !isOfPackage(file)).length,
    shownParts,
    entries: entries.size,
    scenesOfNoScreen: placed.unplaced.map(({ id }) => id),
  };
}

/**
 * The first `count` items, holding at least one of each kind the list has: a kind missing from the
 * top takes the last place with its best item, so the next step can always be one of each.
 */
export function topOfEachKind(items: SuggestItem[], count: number): SuggestItem[] {
  const shown = items.slice(0, count);
  for (const kind of ['scene', 'story'] as const) {
    if (shown.length === 0 || shown.some((item) => item.kind === kind)) continue;
    const best = items.find((item) => item.kind === kind);
    if (!best) continue;
    const otherKind = kind === 'scene' ? 'story' : 'scene';
    const last = shown.map((item) => item.kind).lastIndexOf(otherKind);
    shown.splice(last, 1);
    shown.push(best);
  }
  return shown;
}
