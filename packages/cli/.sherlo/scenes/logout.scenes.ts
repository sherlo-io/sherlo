import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    LoggedOut: poseScene('logout/ended'),
    NotLoggedIn: poseScene('logout/not-logged-in'),
  },
});
