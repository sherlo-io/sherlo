import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    SentAfterAFailedTest: poseScene('feedback/sent-after-a-failed-test'),
    NoWords: poseScene('feedback/no-words'),
    MissingSections: poseScene('feedback/missing-sections'),
  },
});
