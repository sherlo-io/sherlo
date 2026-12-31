import { describe, expect, it } from 'vitest';
import { captureRig } from './fixtures/captureRig.js';

const { capture } = captureRig();

describe('what a drawn web scene tells of its page', () => {
  it('is drawn with a sentence for each thing to mend', async () => {
    const { kind, warnings } = await capture('two-twins');
    expect(kind).toBe('scene');
    expect(warnings).toHaveLength(2);
    expect(warnings!.join(' ')).toContain('the topmost was taken');
    expect(warnings!.join(' ')).toContain('was already ready before step 1 of 1');
  });

  it('tells the errors the page threw', async () => {
    expect(await capture('broken')).toMatchObject({ kind: 'scene', pageErrors: ['boom'] });
  });
});
