import { Platform } from '@sherlo/api-types';
import { EAS_BUILD_ON_COMPLETE_COMMAND } from '../../../constants';
import { Command, CommandParams, ValidatedBinariesInfo } from '../../../types';
import throwError from '../../../helpers/throwError';
import getBinariesInfoAndNextBuildIndex from './getBinariesInfoAndNextBuildIndex';

type Params = EasBuildOnCompleteCommandParams | OtherCommandParams;

type BaseParams = {
  /** The token the push spends - the seam builds its own sdk client from it (../../../seams/serverCalls). */
  token: string;
  projectIndex: number;
  teamId: string;
};

type EasBuildOnCompleteCommandParams = BaseParams & {
  command: EAS_BUILD_ON_COMPLETE_COMMAND;
  buildPath: string;
  platform: Platform;
};
type OtherCommandParams = BaseParams & {
  command: OTHER_COMMAND;
  commandParams: CommandParams<OTHER_COMMAND>;
  /** The app builds the push uploads, per platform: only these platforms' binaries are read. */
  appBuildPaths: Partial<Record<Platform, string>>;
  /** The configuration `sherlo test` compiled the iOS app with, when it compiled it. */
  iosConfiguration?: string;
};

type EAS_BUILD_ON_COMPLETE_COMMAND = typeof EAS_BUILD_ON_COMPLETE_COMMAND;
type OTHER_COMMAND = Exclude<Command, EAS_BUILD_ON_COMPLETE_COMMAND>;

async function getValidatedBinariesInfoAndNextBuildIndex(params: Params): Promise<{
  binariesInfo: ValidatedBinariesInfo;
  nextBuildIndex: number;
  androidAbis?: string[];
}> {
  const { command } = params;

  let platforms: Platform[];
  let android: string | undefined;
  let ios: string | undefined;

  if (command === EAS_BUILD_ON_COMPLETE_COMMAND) {
    platforms = [params.platform];
    android = params.platform === 'android' ? params.buildPath : undefined;
    ios = params.platform === 'ios' ? params.buildPath : undefined;
  } else {
    android = params.appBuildPaths.android;
    ios = params.appBuildPaths.ios;
    platforms = (['android', 'ios'] as const).filter((platform) => params.appBuildPaths[platform]);
  }

  const { binariesInfo, nextBuildIndex, androidAbis } = await getBinariesInfoAndNextBuildIndex({
    ...params,
    android,
    ios,
    platforms,
  });

  const sdkVersion = binariesInfo.android?.sdkVersion || binariesInfo.ios?.sdkVersion;
  if (!sdkVersion) {
    throwError({
      type: 'unexpected',
      error: new Error('SDK version is missing after validation'),
    });
  }

  return { binariesInfo: { ...binariesInfo, sdkVersion }, nextBuildIndex, androidAbis };
}

export default getValidatedBinariesInfoAndNextBuildIndex;
