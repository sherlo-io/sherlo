import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    LoggedIn: poseScene('login/logged-in'),
    AlreadyLoggedIn: poseScene('login/already-logged-in'),
    LinkExpired: poseScene('login/expired'),
    NoBrowser: poseScene('login/no-browser'),
  },
});
