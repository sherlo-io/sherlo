import { Platform } from '@sherlo/api-types';
import { DEFAULT_PROJECT_ROOT, EAS_BUILD_ON_COMPLETE_COMMAND } from '../../../../constants';
import { BinariesInfo, Command, CommandParams } from '../../../../types';
import handleClientError from '../../../shared/handleClientError';
import reporting from '../../../../helpers/reporting';
import { nativeBuild } from '../../../../seams/nativeBuild';
import { serverCalls } from '../../../../seams/serverCalls';
import validateBinariesInfo from '../validateBinariesInfo';
import getBinaryInfo from './getBinaryInfo';

type Params = EasBuildOnCompleteCommandParams | OtherCommandParams;

type EasBuildOnCompleteCommandParams = BaseParams & {
  command: EAS_BUILD_ON_COMPLETE_COMMAND;
};
type OtherCommandParams = BaseParams & {
  command: OTHER_COMMAND;
  commandParams: CommandParams<OTHER_COMMAND>;
};

type BaseParams = {
  /** The token the push spends - the seam builds its own sdk client from it (../../../../seams/serverCalls). */
  token: string;
  platforms: Platform[];
  projectIndex: number;
  teamId: string;
  android?: string;
  ios?: string;
  /** The configuration `sherlo test` compiled the iOS app with, named when Sherlo is missing from it. */
  iosConfiguration?: string;
};

type EAS_BUILD_ON_COMPLETE_COMMAND = typeof EAS_BUILD_ON_COMPLETE_COMMAND;
type OTHER_COMMAND = Exclude<Command, EAS_BUILD_ON_COMPLETE_COMMAND>;

async function getBinariesInfoAndNextBuildIndex(
  params: Params
): Promise<{ binariesInfo: BinariesInfo; nextBuildIndex: number; androidAbis?: string[] }> {
  const { command, token, platforms, projectIndex, teamId, android, ios, iosConfiguration } =
    params;

  // The binaries IN FORCE - a posed run answers these reads from its `push` (../../../../seams/nativeBuild).
  const localBinariesInfo = await nativeBuild().readBinaries({
    paths: { android, ios },
    platforms,
    projectRoot:
      command === EAS_BUILD_ON_COMPLETE_COMMAND
        ? DEFAULT_PROJECT_ROOT
        : params.commandParams.projectRoot,
  });

  // Validate local binary data before making API call - fail fast on wrong build type,
  // missing Sherlo, outdated SDK, etc. without wasting time on a network round-trip
  validateBinariesInfo({
    binariesInfo: {
      android: localBinariesInfo.android ? { ...localBinariesInfo.android, s3Key: '' } : undefined,
      ios: localBinariesInfo.ios ? { ...localBinariesInfo.ios, s3Key: '' } : undefined,
    },
    command,
    iosConfiguration,
  });

  reporting.addBreadcrumb({
    category: 'api',
    message: 'Calling getNextBuildInfo API',
    data: { command, teamId, projectIndex, platforms },
    level: 'info',
  });

  const { binariesInfo: remoteBinariesInfoOrUploadInfo, nextBuildIndex } = await serverCalls()
    .getNextBuildInfo({
      token,
      binaryHashes: { android: localBinariesInfo.android?.hash, ios: localBinariesInfo.ios?.hash },
      platforms,
      projectIndex,
      teamId,
      binaryReuseMode: 'requireHashMatch',
    })
    .catch((error) => handleClientError(error, token));

  const binariesInfo = {
    android: getBinaryInfo({
      platform: 'android',
      platforms,
      localBinariesInfo,
      remoteBinariesInfoOrUploadInfo,
    }),
    ios: getBinaryInfo({
      platform: 'ios',
      platforms,
      localBinariesInfo,
      remoteBinariesInfoOrUploadInfo,
    }),
  };

  // The processor types read from the Android app, carried on for the push facts.
  return { binariesInfo, nextBuildIndex, androidAbis: localBinariesInfo.android?.androidAbis };
}

export default getBinariesInfoAndNextBuildIndex;
