import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    Created: poseScene('project/create-on-login'),
    TwoProjects: poseScene('project/list-two-projects'),
  },
});
