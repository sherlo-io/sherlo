import { scenes } from '@sherlo/web/scenes';
import { poseScene } from './poseScene';

export default scenes({
  scenes: {
    NeedsReview: poseScene('view/finished-needs-review'),
    StoriesTable: poseScene('view/finished-with-stories-table'),
    StillRunning: poseScene('view/still-running'),
    NotFound: poseScene('view/build-not-found'),
    ReviewedInPart: poseScene('view/reviewed-in-part'),
    Approved: poseScene('view/approved'),
  },
});
