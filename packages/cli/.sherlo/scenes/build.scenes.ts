import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    BothPlatforms: poseScene('build/both-saved-to-cache'),
    AlreadyDone: poseScene('build/android-already-in-cache'),
    BuildFails: poseScene('build/android-build-fails'),
  },
});
