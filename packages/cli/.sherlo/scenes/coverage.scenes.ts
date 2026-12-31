import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    Gaps: poseScene('coverage/gaps'),
    Props: poseScene('coverage/props'),
  },
});
