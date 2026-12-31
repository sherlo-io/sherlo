import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    FirstSetup: poseScene('init/first-setup'),
    WebAppFirstSetup: poseScene('init/web-app-first-setup'),
    SeveralTeams: poseScene('init/several-teams'),
    NoAccessToProject: poseScene('init/no-access-to-project'),
    StorybookTooOld: poseScene('init/storybook-too-old'),
    NotInAnApp: poseScene('init/not-in-an-app'),
  },
});
