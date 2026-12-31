import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    FirstBuild: poseScene('test/push-android-first-build-review-required'),
    NothingChanged: poseScene('test/push-android-same-binary-again-no-changes'),
    BothPlatforms: poseScene('test/build-both-then-push'),
    AppFailedToStart: poseScene('test/app-failed-to-start'),
    TokenMissing: poseScene('test/refusal-token-missing'),
  },
});
