/**
 * STEP 7 - `sherlo.config.json`: the project setup settled, and one device. Never a token: the file
 * is committed.
 *
 * One Android phone, so the first test needs one build, on any machine: an iPhone needs a Mac.
 * An app whose lowest Android is above 13 gets an Android 14 phone instead.
 * A file that already names this project and has devices is left as it is.
 * A web app's config gets no device: a run in a browser has two fixed ones (../../test/webRun).
 */
import { DEFAULT_CONFIG_FILENAME } from '../../../constants';
import { renderConfigLine } from '../../../render';
import { InvalidatedConfig } from '../../../types';
import { printLines, refuseFileAccess, trackProgress } from '../helpers';
import { defaultDevicesFor, EVENT } from './constants';
import getConfigPath from './getConfigPath';
import hasConfigFile from './hasConfigFile';
import readConfig from './readConfig';
import writeConfig from './writeConfig';

async function config({
  sessionId,
  projectId,
  needsDevices = true,
}: {
  sessionId: string | null;
  /** The team id, a slash and the project's number. */
  projectId: string;
  /** False for a web app. */
  needsDevices?: boolean;
}): Promise<void> {
  try {
    const existingConfig: InvalidatedConfig | null = hasConfigFile() ? await readConfig() : null;
    const hasDevices = Array.isArray(existingConfig?.devices) && existingConfig!.devices.length > 0;

    const getsDefaultDevices = needsDevices && !hasDevices;

    if (existingConfig && existingConfig.projectId === projectId && !getsDefaultDevices) {
      // No project id: the team and project lines above already name them.
      printLines([
        renderConfigLine({
          outcome: 'already',
          existed: true,
          file: DEFAULT_CONFIG_FILENAME,
        }),
      ]);
      await trackProgress({ event: EVENT, params: { action: 'already_created' }, sessionId });
      return;
    }

    const newConfig = {
      ...existingConfig,
      projectId,
      ...(getsDefaultDevices && { devices: await defaultDevicesFor() }),
    };
    await writeConfig(newConfig).catch((error: unknown) =>
      refuseFileAccess({
        failedStep: existingConfig ? 'updating-config' : 'creating-config',
        access: 'write',
        file: getConfigPath(),
        error,
      })
    );

    printLines([
      renderConfigLine({
        outcome: 'done',
        existed: !!existingConfig,
        file: DEFAULT_CONFIG_FILENAME,
      }),
    ]);

    // A `token` an older setup wrote stays in the file (writeConfig) but is never reported.
    const configWithoutToken: Record<string, unknown> = { ...newConfig };
    delete configWithoutToken.token;
    await trackProgress({
      event: EVENT,
      params: { action: existingConfig ? 'updated' : 'created', configWithoutToken },
      sessionId,
    });
  } catch (error) {
    await trackProgress({ event: EVENT, params: { status: 'failed', error }, sessionId });
    throw error;
  }
}

export default config;
