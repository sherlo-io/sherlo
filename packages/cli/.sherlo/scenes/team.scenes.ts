import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    Created: poseScene('team/create'),
    TwoTeams: poseScene('team/list-two-teams'),
    NoTeams: poseScene('team/list-empty'),
    NotLoggedIn: poseScene('team/list-no-credential'),
    OneTeam: poseScene('team/list-one-team'),
    ProjectToken: poseScene('team/list-project-token-only'),
  },
});
