import { describe, expect, it } from 'vitest';
import { captureRig } from './fixtures/captureRig.js';

const { capture } = captureRig();

describe('the text tree of a captured web scene', () => {
  it('is of the whole page, a typed text hidden also as the tree words it', async () => {
    const { textTree } = await capture('typed-note', {});
    expect(textTree).toContain('- heading "First slide" [level=1]');
    expect(textTree).toContain('- textbox: "<typed>"');
    expect(textTree).not.toContain('iban');
  });

  it('is of the one element a test id names, or says there is none', async () => {
    const one = await capture('broken', { area: 'break' });
    expect(one.textTree).toBe('- button "Break"');
    const dashed = await capture('broken', { area: 'title' });
    expect(dashed.textTree).toBe('- heading "First slide" [level=1]');
    const none = await capture('broken', { area: 'nowhere' });
    expect(none.kind).toBe('scene');
    expect(none.textTreeProblem).toBe('No element on the screen has the test id "nowhere".');
    expect(none).not.toHaveProperty('textTree');
  });

  it('is there for a scene that failed too', async () => {
    const failed = await capture('never-there', {});
    expect(failed.kind).not.toBe('scene');
    expect(failed.textTree).toContain('- heading "First slide" [level=1]');
  });
});
