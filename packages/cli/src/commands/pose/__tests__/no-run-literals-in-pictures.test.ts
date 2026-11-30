/**
 * A PICTURE STATES NOTHING ONE RUN PICKS.
 *
 * Asked for 30 Nov: "ok, i agree with your recommendation". The versions setup installs
 * for Storybook (async-storage, reanimated, worklets) and the address the run is signed in as differ
 * on every real run, so the tool's masker folds them on both sides: a picture states
 * <ASYNC_STORAGE_VERSION>, <REANIMATED_VERSION>, <WORKLETS_VERSION> and <RECIPIENT>, never the
 * literal. What a scenario chose on purpose - the team, the project, the device - stays literal.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { maskScreen } from '../maskScreen';
import { POSES_ROOT } from '../catalogue';

/** Every file under `dir` whose name ends with `suffix`. */
function filesUnder(dir: string, suffix: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const child = path.join(dir, entry.name);
    if (entry.isDirectory()) return filesUnder(child, suffix);
    return entry.name.endsWith(suffix) ? [child] : [];
  });
}

/** Every committed picture: the styled screen (`.txt`) and its plain log (`.log.txt`). */
const PICTURES = filesUnder(POSES_ROOT, '.txt');

/** The `email` values a pose document states anywhere: the logins it is signed in as. */
function addressesOfPose(poseFile: string): string[] {
  return [...fs.readFileSync(poseFile, 'utf8').matchAll(/"email":\s*"([^"]+)"/g)].map(
    (match) => match[1]
  );
}

/** The pose document a picture was rendered from. */
function poseOf(picture: string): string {
  return picture.replace(/(\.log)?\.txt$/, '.pose.json');
}

/** A package setup adds for Storybook, followed by a version number. */
const A_LITERAL_STORYBOOK_PEER_VERSION =
  /(@react-native-async-storage\/async-storage|react-native-reanimated|react-native-worklets)\s+[~^]?\d+\.\d+/;

describe('a picture states nothing one run picks', () => {
  it('finds the pictures', () => {
    expect(PICTURES.length).toBeGreaterThan(100);
  });

  it('states no literal async-storage, reanimated or worklets version on a setup picture', () => {
    // Setup's pictures only: a `sherlo view` picture states a build's dependency change the scenario
    // chose on purpose (view/json-branch-build), not a version an installer picked on the day.
    const setupPictures = PICTURES.filter((picture) =>
      path.relative(POSES_ROOT, picture).startsWith(`init${path.sep}`)
    );
    expect(setupPictures.length).toBeGreaterThan(50);
    const literal = setupPictures.flatMap((picture) =>
      fs
        .readFileSync(picture, 'utf8')
        .split('\n')
        .filter((line) => A_LITERAL_STORYBOOK_PEER_VERSION.test(line))
        .map((line) => `${path.relative(POSES_ROOT, picture)}: ${line}`)
    );
    expect(literal).toEqual([]);
  });

  it('states no literal address the run was signed in as', () => {
    const literal = PICTURES.flatMap((picture) => {
      const pose = poseOf(picture);
      if (!fs.existsSync(pose)) return [];
      const screen = fs.readFileSync(picture, 'utf8');
      return addressesOfPose(pose)
        .filter((address) => screen.includes(address))
        .map((address) => `${path.relative(POSES_ROOT, picture)}: ${address}`);
    });
    expect(literal).toEqual([]);
  });

  it('folds the versions and the signed-in address, and keeps the team, project and device literal', () => {
    const screen = [
      '✔ Added for Storybook    @react-native-async-storage/async-storage 2.2.0',
      '✔ Added for Storybook    react-native-reanimated 4.2.1',
      '✔ Added for Storybook    react-native-worklets 0.7.4',
      "ERROR: anna@example.com can't create projects in Storefront",
      '✔ Using team    Storefront',
      '✔ Created project    Acme Shop',
      '✔ Devices    Pixel 7 (Android 14)',
      '➜ Email: contact@sherlo.io',
    ].join('\n');

    const masked = maskScreen(screen, { signedInAddresses: ['anna@example.com'] });

    expect(masked).toContain('@react-native-async-storage/async-storage <ASYNC_STORAGE_VERSION>');
    expect(masked).toContain('react-native-reanimated <REANIMATED_VERSION>');
    expect(masked).toContain('react-native-worklets <WORKLETS_VERSION>');
    expect(masked).toContain("ERROR: <RECIPIENT> can't create projects in Storefront");
    expect(masked).toContain('Using team    Storefront');
    expect(masked).toContain('Created project    Acme Shop');
    expect(masked).toContain('Pixel 7 (Android 14)');
    expect(masked).toContain('contact@sherlo.io');
  });

  it('keeps an address the run was not signed in as', () => {
    const typed = 'Invited piotr@example.com to Storefront';
    expect(maskScreen(typed, { signedInAddresses: ['anna@example.com'] })).toBe(typed);
  });
});
