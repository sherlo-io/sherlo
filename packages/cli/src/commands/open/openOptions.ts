/** What `sherlo open` is given, whichever of its roads it takes. */
import {
  JSON_OPTION,
  PORT_OPTION,
  SCENE_OPTION,
  STORY_OPTION,
  TIMEOUT_OPTION,
  WAIT_OPTION,
} from '../../constants';

export type OpenOptions = {
  [STORY_OPTION]?: string;
  [SCENE_OPTION]?: string;
  [JSON_OPTION]?: boolean;
  [WAIT_OPTION]?: boolean;
  [PORT_OPTION]?: string;
  [TIMEOUT_OPTION]?: string;
};
