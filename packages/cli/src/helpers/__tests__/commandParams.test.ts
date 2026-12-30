/**
 * What `sherlo test` takes from the config file and the command line together.
 */
import {
  DEFAULT_DEVICE_OS_FONT_SCALE,
  DEFAULT_DEVICE_OS_LOCALE,
  DEFAULT_DEVICE_OS_THEME,
} from '@sherlo/shared';
import chalk from 'chalk';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openOutsideWorld, type OutsideWorld } from '../../__tests__/outsideWorld';
import getValidatedCommandParams from '../../commands/shared/getValidatedCommandParams';

chalk.level = 0;

const pixel = { id: 'pixel.7', osVersion: '13' };
const iphone = { id: 'iphone.15', osVersion: '17' };

const filledIn = {
  locale: DEFAULT_DEVICE_OS_LOCALE,
  theme: DEFAULT_DEVICE_OS_THEME,
  fontScale: DEFAULT_DEVICE_OS_FONT_SCALE,
};

let world: OutsideWorld;

beforeEach(async () => {
  world = await openOutsideWorld();
});

afterEach(async () => {
  await world.close();
});

/** What `sherlo test` makes of a config file and the flags typed beside it. */
async function read(config: object, flags: Record<string, unknown> = {}): Promise<any> {
  world.project({ 'sherlo.config.json': JSON.stringify(config) });

  return getValidatedCommandParams({
    command: 'test',
    passedOptions: flags as any,
    // The login is settled elsewhere, so none is looked for here.
    resolvedCredential: {} as any,
  });
}

describe('the config file and the command line', () => {
  const config = { include: ['FromConfig'], exclude: ['NotThis'], devices: [pixel] };
  const fromConfig = {
    include: ['FromConfig'],
    exclude: ['NotThis'],
    devices: [{ ...pixel, ...filledIn }],
  };

  it.each([
    ['no flag', config, {}, fromConfig],
    [
      '--include',
      config,
      { include: 'Button, Card' },
      { ...fromConfig, include: ['Button', 'Card'] },
    ],
    ['--exclude', config, { exclude: 'Card' }, { ...fromConfig, exclude: ['Card'] }],
    [
      '--devices',
      config,
      { devices: JSON.stringify([iphone]) },
      { ...fromConfig, devices: [{ ...iphone, ...filledIn }] },
    ],
    [
      'flags for lists the config has none of',
      {},
      { include: 'Button', devices: JSON.stringify([pixel]) },
      { include: ['Button'], exclude: undefined, devices: [{ ...pixel, ...filledIn }] },
    ],
  ])("device and filter options replace the config's lists: %s", async (_, file, flags, lists) => {
    const { include, exclude, devices } = await read(file, flags);

    expect({ include, exclude, devices }).toEqual(lists);
  });

  it('--platform narrows the platforms and keeps every device', async () => {
    const file = { devices: [pixel, iphone] };
    const both = [
      { ...pixel, ...filledIn },
      { ...iphone, ...filledIn },
    ];

    const ios = await read(file, { platform: 'ios' });
    expect(ios.devices).toEqual([both[1]]);
    expect(ios.testDevices).toEqual(both);

    expect((await read(file)).devices).toEqual(both);

    for (const platform of ['both', 'Android', '']) {
      await expect(read(file, { platform })).rejects.toThrow(
        `\`--platform\` takes \`android\` or \`ios\`, not \`${platform}\`.`
      );
    }
  });

  it.each([
    ['text that is not JSON', 'pixel.7', "`--devices` must be the config's devices as JSON"],
    ['an empty list', '[]', '`--devices` must be a non-empty array'],
    [
      'an unknown device',
      JSON.stringify([{ id: 'pixel.70', osVersion: '13' }]),
      'Unknown device ID in `--devices`: "pixel.70"',
    ],
    [
      'a device with no OS version',
      JSON.stringify([{ id: 'pixel.7' }]),
      'Each device in `--devices` must have required properties',
    ],
  ])('a bad --devices value is refused by name: %s', async (_, devices, refusal) => {
    await expect(read({ devices: [pixel] }, { devices })).rejects.toThrow(refusal);
  });

  it('names the config, not --devices, for the same bad device in the config file', async () => {
    await expect(read({ devices: [{ id: 'pixel.70', osVersion: '13' }] })).rejects.toThrow(
      'Unknown device ID in config: "pixel.70"'
    );
  });

  it('a removed config path is refused and an unknown key warns', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const warnings = () => log.mock.calls.map(([line]) => String(line)).filter((l) => /! /.test(l));

    for (const removed of [{ android: 'app.apk' }, { ios: 'app.tar.gz' }]) {
      await expect(read({ devices: [pixel], ...removed })).rejects.toThrow(
        'no longer takes `--android` or `--ios`, or `android` and `ios` paths in sherlo.config.json'
      );
    }

    await read({
      projectId: 'k3j9x2ab/4',
      devices: [pixel],
      include: ['a'],
      exclude: ['b'],
      simulation: 'world',
      build: { android: { command: './gradlew assembleDebug', output: 'app.apk' } },
    });
    expect(warnings()).toEqual([]);

    // `web` is known to a browser run alone (../../commands/test/__tests__/webRun.test.ts).
    await read({ devices: [pixel], staged: {}, bogus: true, web: { site: 'out' } });
    expect(warnings()).toEqual([
      expect.stringContaining('Unsupported property `staged` in config file'),
      expect.stringContaining('Unsupported property `bogus` in config file'),
      expect.stringContaining('Unsupported property `web` in config file'),
    ]);
    expect(warnings()[1]).toContain('`include`, `exclude`');
  });
});
