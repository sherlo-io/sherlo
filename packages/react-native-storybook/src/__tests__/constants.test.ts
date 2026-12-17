import { VERIFICATION_TEST_ID, DUMMY_STORY_ID } from '../constants';
import { SDK_TESTING_SCREEN_TEST_ID } from '../sealedCore/seam';

describe('SDK constants', () => {
  it("VERIFICATION_TEST_ID is the seam's testing screen testID, sherlo-getStorybook-verification", () => {
    expect(SDK_TESTING_SCREEN_TEST_ID).toBe('sherlo-getStorybook-verification');
    expect(VERIFICATION_TEST_ID).toBe(SDK_TESTING_SCREEN_TEST_ID);
  });

  it('DUMMY_STORY_ID follows StoryId format (contains --)', () => {
    expect(DUMMY_STORY_ID).toContain('--');
    expect(DUMMY_STORY_ID).toBe('SherloInitialTestingDummyStory--SherloDummyStory');
  });

  it('DUMMY_STORY_ID is a valid StoryId pattern', () => {
    // StoryId = `${string}--${string}`
    const parts = DUMMY_STORY_ID.split('--');
    expect(parts).toHaveLength(2);
    expect(parts[0].length).toBeGreaterThan(0);
    expect(parts[1].length).toBeGreaterThan(0);
  });
});
