import { describe, expect, it } from 'vitest';
import { APP_SCENES, devServer } from './fixtures/signedInApp.js';
import { ADD_ONE, edit, NO_RULE, open, project, until } from './liveProject.js';

describe.concurrent('a scene held open on a dev server', { timeout: 20_000 }, () => {
  it('runs on the dev server, tells each gap once a drawing and plays again after a reload', async () => {
    const server = await devServer();
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: server.url } }),
      'App.scenes.ts': APP_SCENES,
    });
    const live = await open(cwd, 'app--signed-in');
    const seen = () => server.asked.filter((each) => each.startsWith('GET /seen'));
    expect(seen()).toEqual(['GET /seen?fake|who=me|1|Ada|Plum']);
    expect(live.shown()).toBe(1);
    expect(live.said('problem')).toEqual([]);
    // With no built site, all that the page fetches of the dev server is told.
    const gaps = [
      `${NO_RULE} GET ${server.url}/reload${ADD_ONE}`,
      `${NO_RULE} POST ${server.url}/api/save${ADD_ONE}`,
      `${NO_RULE} GET https://other.test/x${ADD_ONE}`,
      `${NO_RULE} GET ${server.url}/seen?fake%7Cwho%3Dme%7C1%7CAda%7CPlum${ADD_ONE}`,
    ];
    expect(live.said('gap')).toEqual(gaps);
    expect(server.asked.filter((each) => each.startsWith('POST'))).toEqual([]);

    server.state.reload = 'reload';
    // With the problems, so that a drawing that failed says why.
    await until(() => expect([live.shown(), live.said('problem')]).toEqual([2, []]));
    expect(seen()[1]).toBe('GET /seen?fake|who=me|1|Ada|Plum');
    // The page forgets them when told of the scene anew, so they are told again after it.
    expect(live.said('gap')).toEqual([...gaps, ...gaps]);

    // Sent to its own address by its own script, the page loads and nothing is played.
    const loads = () => server.asked.filter((each) => each === 'GET /home').length;
    const before = loads();
    server.state.reload = 'href';
    await until(() => expect(loads()).toBe(before + 1));
    server.state.reload = 'reload';
    await until(() => expect(live.shown()).toBe(3));
    expect(seen()).toHaveLength(3);
  });

  it('draws again on an edit of a file its scene imports', async () => {
    const server = await devServer();
    const scenes = APP_SCENES.replace("name: 'Ada'", 'name: who');
    const cwd = await project({
      'sherlo.config.json': JSON.stringify({ web: { devServer: server.url } }),
      'who.ts': `export const who = 'Ada';`,
      'App.scenes.ts': "import { who } from './who';\n" + scenes,
    });
    const live = await open(cwd, 'app--signed-in');
    expect(live.shown()).toBe(1);

    await edit(cwd, 'who.ts', `export const who = 'Bo';`, () => expect(live.shown()).toBe(2));
    expect(server.asked).toContain('GET /seen?fake|who=me|1|Bo|Plum');
  });
});
