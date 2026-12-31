import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    Waiting: poseScene('review/waiting'),
    Approved: poseScene('review/approve-all'),
  },
});
