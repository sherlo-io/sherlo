import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    SceneOpened: poseScene('open/scene-opened'),
    PageOpened: poseScene('open/page-opened'),
    NoSuchStory: poseScene('open/no-such-story'),
    NoBundler: poseScene('open/no-bundler'),
  },
});
