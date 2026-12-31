import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    Captured: poseScene('capture/captured'),
    SceneCaptured: poseScene('capture/scene-captured'),
    NoApp: poseScene('capture/no-app'),
  },
});
