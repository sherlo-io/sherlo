import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME } from '../../../../constants';

const projectRoot = vi.hoisted(() => ({ path: '' }));
const workstationAnswers = vi.hoisted(() => ({
  addPackage: vi.fn(),
  sherloVersion: () => '3.0.1',
}));

vi.mock('../../../../seams/getCwd', () => ({ default: () => projectRoot.path }));
vi.mock('../../../../helpers/reporting', () => ({ default: { captureException: vi.fn() } }));
vi.mock('../../../../helpers/spinner', () => ({
  default: () => {
    const spinner = { start: () => spinner, fail: () => spinner, stop: () => spinner };
    return spinner;
  },
}));
vi.mock('../../../../seams/workstation', () => ({ workstation: () => workstationAnswers }));

import { versionOfSpecifier } from '../../../../helpers/lockfilePackages';
import { sherloSdkPackageSpec, sherloSdkVersionRange } from '../installCommands';
import installSherlo from '../installSherlo';

const PKG = SHERLO_REACT_NATIVE_STORYBOOK_PACKAGE_NAME;

describe('installSherlo packageSpec derivation', () => {
  it('uses file: protocol when SHERLO_SDK_PATH ends with .tgz', () => {
    const spec = sherloSdkPackageSpec('/tmp/sdk-1.0.0.tgz', undefined, '3.0.1');
    expect(spec).toBe(`${PKG}@file:/tmp/sdk-1.0.0.tgz`);
  });

  it('uses portal: protocol when SHERLO_SDK_PATH is a directory', () => {
    const spec = sherloSdkPackageSpec('/path/to/sdk-dir', undefined, '3.0.1');
    expect(spec).toBe(`${PKG}@portal:/path/to/sdk-dir`);
  });

  it('uses npm version when only SHERLO_SDK_VERSION is set', () => {
    const spec = sherloSdkPackageSpec(undefined, '1.2.3', '3.0.1');
    expect(spec).toBe(`${PKG}@1.2.3`);
  });

  it('SHERLO_SDK_PATH takes precedence over SHERLO_SDK_VERSION', () => {
    const spec = sherloSdkPackageSpec('/tmp/sdk.tgz', '9.9.9', '3.0.1');
    expect(spec).toBe(`${PKG}@file:/tmp/sdk.tgz`);
  });
});

describe('the version in a package spec', () => {
  it('cuts the version off a package spec the same way everywhere', () => {
    expect(versionOfSpecifier(`${PKG}@^3`)).toBe('^3');
    expect(versionOfSpecifier(`${PKG}@file:/tmp/sdk.tgz`)).toBe('file:/tmp/sdk.tgz');
    expect(versionOfSpecifier('storybook@11.0.1')).toBe('11.0.1');
    expect(versionOfSpecifier(PKG)).toBe('');
  });
});

describe('the SDK versions a CLI version asks for', () => {
  it('a released CLI asks for a range on its major version', () => {
    expect(sherloSdkVersionRange('3.0.1')).toBe('^3');
    expect(sherloSdkVersionRange('12.4.0')).toBe('^12');
  });

  it('a prerelease CLI asks for its exact version, which a ^ range never matches', () => {
    expect(sherloSdkVersionRange('3.0.0-alpha.0')).toBe('3.0.0-alpha.0');
    expect(sherloSdkVersionRange('3.1.0-beta.2')).toBe('3.1.0-beta.2');
  });
});

describe('installSherlo into an app with no SDK', () => {
  beforeEach(() => {
    vi.stubEnv('SHERLO_SDK_PATH', undefined);
    vi.stubEnv('SHERLO_SDK_VERSION', undefined);
    workstationAnswers.addPackage.mockReset();
    projectRoot.path = fs.mkdtempSync(path.join(os.tmpdir(), 'install-sherlo-new-'));
    // npm's lock file: setup installs with the package manager it can tell, never a guessed one.
    fs.writeFileSync(path.join(projectRoot.path, 'package-lock.json'), '{}');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    fs.rmSync(projectRoot.path, { recursive: true, force: true });
  });

  it('a new install by CLI 3.0.1 asks for ^3, never its exact version', async () => {
    fs.writeFileSync(
      path.join(projectRoot.path, 'package.json'),
      JSON.stringify({ devDependencies: { typescript: '^5.0.0' } })
    );

    await installSherlo();

    expect(workstationAnswers.addPackage).toHaveBeenCalledTimes(1);
    const [{ packageSpec, command }] = workstationAnswers.addPackage.mock.calls[0];
    expect(packageSpec).toBe(`${PKG}@^3`);
    expect(command).toBe(`npm i ${PKG}@^3`);
  });

  it('an install that leaves no node_modules names the range that was asked for', async () => {
    fs.writeFileSync(
      path.join(projectRoot.path, 'package.json'),
      JSON.stringify({ devDependencies: { typescript: '^5.0.0' } })
    );
    const printed = vi.spyOn(console, 'log').mockImplementation(() => {});

    await installSherlo();

    expect(printed.mock.calls.flat().join('\n')).toContain('^3');
    printed.mockRestore();
  });

  it('a Yarn 2+ app has its install command end with --json', async () => {
    fs.rmSync(path.join(projectRoot.path, 'package-lock.json'));
    fs.writeFileSync(path.join(projectRoot.path, 'yarn.lock'), '__metadata:\n  version: 8\n');
    fs.writeFileSync(
      path.join(projectRoot.path, 'package.json'),
      '{"packageManager":"yarn@4.1.0"}'
    );

    await installSherlo();

    const [{ command }] = workstationAnswers.addPackage.mock.calls[0];
    expect(command).toBe(`yarn add ${PKG}@^3 --json`);
  });
});
