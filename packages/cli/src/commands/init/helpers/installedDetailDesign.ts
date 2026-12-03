/**
 * PLAN CHOICE (init-for-agents Q77, open): the version of the Installed Storybook and Installed
 * Sherlo lines a pose draws, A to E, from its `env`; today's (D) when it names none. Goes once the
 * operator picks (../../../render/initSteps renderInstalledDetail).
 */
import { type InstalledDetailDesign } from '../../../render/initSteps';

function installedDetailDesign(): InstalledDetailDesign {
  const design = process.env.SHERLO_PLAN_INSTALLED_DETAIL;
  return design === 'A' || design === 'B' || design === 'C' || design === 'E' ? design : 'D';
}

export default installedDetailDesign;
