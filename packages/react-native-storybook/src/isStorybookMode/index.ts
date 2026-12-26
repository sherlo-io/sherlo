import SherloModule from '../SherloModule';
import { launchNamesABundledScene } from '../captureLaunch';

const isStorybookMode =
  ['storybook', 'testing'].includes(SherloModule.getMode()) && !launchNamesABundledScene();

export default isStorybookMode;
