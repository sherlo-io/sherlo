import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    Created: poseScene('team/create'),
    TwoTeams: poseScene('team/list-two-teams'),
    NoTeams: poseScene('team/list-empty'),
    NotLoggedIn: poseScene('team/list-no-credential'),
  },
});
