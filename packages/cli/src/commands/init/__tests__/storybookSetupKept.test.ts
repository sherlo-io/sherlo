import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { describe, expect, it } from 'vitest';

/**
 * A STORYBOOK SETUP INSTALLS IS STORYBOOK'S OWN. D16, "LEAVE IT AS IT IS BY DEFAULT!!": the index
 * Storybook's installer writes keeps its root registration, so Storybook opens as its default
 * setup does and the next steps never ask the reader to make it open. Q54, "54 A": the index keeps
 * Storybook's AsyncStorage storage, so async-storage stays in package.json. Every committed init
 * pose whose run installed Storybook is read: the files it wrote, and the screen it printed.
 */

const POSES = path.join(__dirname, '../../../../poses/init');
const ASYNC_STORAGE = '@react-native-async-storage/async-storage';
const OPEN_STORYBOOK_STEP = 'Let Sherlo open Storybook';

type PackageJson = {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

/** Every committed init pose that installed Storybook, with what it wrote and what it printed. */
function setupsThatInstalledStorybook(): {
  name: string;
  wrote: Record<string, unknown>;
  screen: string;
}[] {
  return fs
    .readdirSync(POSES)
    .filter((file) => file.endsWith('.pose.json'))
    .flatMap((file) => {
      const pose = JSON.parse(fs.readFileSync(path.join(POSES, file), 'utf8')) as {
        workstation?: { storybook?: { wrote?: Record<string, unknown> } };
      };
      const wrote = pose.workstation?.storybook?.wrote;
      if (!wrote) return [];
      const name = file.replace(/\.pose\.json$/, '');
      const screen = stripVTControlCharacters(
        fs.readFileSync(path.join(POSES, `${name}.txt`), 'utf8')
      );
      return [{ name, wrote, screen }];
    });
}

/** Each app folder the install wrote a Storybook index into, with its index and package.json. */
function appsOf(wrote: Record<string, unknown>): {
  folder: string;
  index: string;
  packageJson: PackageJson;
}[] {
  return Object.keys(wrote)
    .filter((file) => file.endsWith('.rnstorybook/index.ts'))
    .map((file) => {
      const folder = file.replace(/\.rnstorybook\/index\.ts$/, '');
      return {
        folder: folder || '.',
        index: wrote[file] as string,
        packageJson: wrote[`${folder}package.json`] as PackageJson,
      };
    });
}

describe("a Storybook setup installs is Storybook's own", () => {
  const setups = setupsThatInstalledStorybook();

  it('the poses that install Storybook are read', () => {
    expect(setups.length).toBeGreaterThan(0);
  });

  it("D16 LEAVE IT AS IT IS BY DEFAULT: the index keeps Storybook's root registration, and no next step asks to open Storybook", () => {
    const withoutRegistration = setups.flatMap(({ name, wrote }) =>
      appsOf(wrote)
        .filter(
          ({ index }) =>
            !/\bregisterRootComponent\(StorybookUIRoot\)/.test(index) &&
            !/\bAppRegistry\.registerComponent\(appName, \(\) => StorybookUIRoot\)/.test(index)
        )
        .map(({ folder }) => `${name}: ${folder}`)
    );
    expect(withoutRegistration).toEqual([]);

    const askingToOpen = setups
      .filter(({ screen }) => screen.includes('Installed Storybook'))
      .filter(({ screen }) => screen.includes(OPEN_STORYBOOK_STEP))
      .map(({ name }) => name);
    expect(askingToOpen).toEqual([]);
  });

  it("Q54 54 A: the index keeps Storybook's AsyncStorage storage, and package.json names async-storage", () => {
    const withoutStorage = setups.flatMap(({ name, wrote }) =>
      appsOf(wrote)
        .filter(
          ({ index, packageJson }) =>
            !index.includes(`import AsyncStorage from '${ASYNC_STORAGE}';`) ||
            !index.includes('getItem: AsyncStorage.getItem') ||
            !(ASYNC_STORAGE in { ...packageJson.devDependencies, ...packageJson.dependencies })
        )
        .map(({ folder }) => `${name}: ${folder}`)
    );
    expect(withoutStorage).toEqual([]);
  });
});
