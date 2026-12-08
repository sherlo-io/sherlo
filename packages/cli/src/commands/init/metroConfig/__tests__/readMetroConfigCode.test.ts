import { describe, expect, it } from 'vitest';
import readMetroConfigCode from '../readMetroConfigCode';

describe('the Metro config is read by its syntax tree', () => {
  it("reads Sherlo's withStorybook, required or imported, as wired", () => {
    expect(
      readMetroConfigCode(
        "const withStorybook = require('@sherlo/react-native-storybook/metro/withStorybook');\nmodule.exports = withStorybook(config);"
      )?.wiredForSherlo
    ).toBe(true);
    expect(
      readMetroConfigCode(
        "import withStorybook from '@sherlo/react-native-storybook/metro/withStorybook';\nexport default withStorybook(config);"
      )?.wiredForSherlo
    ).toBe(true);
  });

  it("reads Sherlo's withStorybook by its short path as wired", () => {
    expect(
      readMetroConfigCode(
        "const withStorybook = require('@sherlo/react-native-storybook/withStorybook');\nmodule.exports = withStorybook(config);"
      )?.wiredForSherlo
    ).toBe(true);
    expect(
      readMetroConfigCode(
        "import withStorybook from '@sherlo/react-native-storybook/withStorybook';\nexport default withStorybook(config);"
      )?.wiredForSherlo
    ).toBe(true);
  });

  it("reads Sherlo's older factory as wired", () => {
    expect(
      readMetroConfigCode('module.exports = sherlo.createSherloStorybook(config);')?.wiredForSherlo
    ).toBe(true);
  });

  it('a comment or a string naming withStorybook is not code that names it', () => {
    const code = readMetroConfigCode(
      "// wrap in withStorybook( later, from @sherlo/react-native-storybook/metro/withStorybook\nconst note = 'withStorybook(';\nmodule.exports = config;"
    );
    expect(code).toEqual({
      wiredForSherlo: false,
      mentionsWithStorybook: false,
      configPath: null,
      configPathUnread: null,
      withStorybookCall: null,
      exportedFunctionReturns: null,
    });
  });

  it('reads the name an exported config function returns, when its body has exactly one return', () => {
    expect(
      readMetroConfigCode(
        'module.exports = async () => {\n  const config = await getDefaultConfig(__dirname);\n  return config;\n};'
      )?.exportedFunctionReturns
    ).toBe('config');
    expect(
      readMetroConfigCode(
        'export default function () {\n  const config = getDefaultConfig(__dirname);\n  return config;\n}'
      )?.exportedFunctionReturns
    ).toBe('config');
  });

  it('a function returning anything but a name, or returning twice, gives no returned name', () => {
    expect(
      readMetroConfigCode('module.exports = () => getDefaultConfig(__dirname);')
        ?.exportedFunctionReturns
    ).toBeNull();
    expect(
      readMetroConfigCode('module.exports = (env) => {\n  if (env) return a;\n  return b;\n};')
        ?.exportedFunctionReturns
    ).toBeNull();
  });

  it('reads the withStorybook call: the config it wraps and every option but configPath', () => {
    expect(
      readMetroConfigCode(
        "module.exports = withStorybook(getDefaultConfig(__dirname), { enabled: true, configPath: './.ondevice' });"
      )?.withStorybookCall
    ).toEqual({ config: 'getDefaultConfig(__dirname)', otherOptions: ['enabled: true'] });
    expect(
      readMetroConfigCode('module.exports = withStorybook(getDefaultConfig(__dirname));')
        ?.withStorybookCall
    ).toEqual({ config: 'getDefaultConfig(__dirname)', otherOptions: [] });
  });

  it('a withStorybook call whose options are not an object, or that runs over lines, is not read', () => {
    expect(
      readMetroConfigCode('module.exports = withStorybook(config, options);')?.withStorybookCall
    ).toBeNull();
    expect(
      readMetroConfigCode('module.exports = withStorybook(mergeConfig(\n  base,\n  extra\n));')
        ?.withStorybookCall
    ).toBeNull();
  });

  it('reads a configPath string against the project root', () => {
    expect(
      readMetroConfigCode("module.exports = withStorybook(config, { configPath: './.storybook' });")
        ?.configPath
    ).toEqual({ against: 'project-root', path: './.storybook' });
  });

  it("reads a configPath built from __dirname against the config's own folder", () => {
    expect(
      readMetroConfigCode(
        "module.exports = withStorybook(config, { configPath: path.join(__dirname, '..', '.rnstorybook') });"
      )?.configPath
    ).toEqual({ against: 'config-folder', path: '../.rnstorybook' });
  });

  it('a configPath built any other way is not read, and its code is kept to name it', () => {
    const code = readMetroConfigCode(
      "module.exports = withStorybook(config, { configPath: path.resolve(root, 'storybook') });"
    );
    expect(code?.configPath).toBeNull();
    expect(code?.configPathUnread).toBe("path.resolve(root, 'storybook')");
  });

  it('follows a configPath built from a variable the config sets to a string or to __dirname', () => {
    const readPath = (declarations: string, configPath: string) =>
      readMetroConfigCode(
        `${declarations}\nmodule.exports = withStorybook(config, { configPath: ${configPath} });`
      )?.configPath;

    expect(readPath("const folder = './.ondevice';", 'folder')).toEqual({
      against: 'project-root',
      path: './.ondevice',
    });
    expect(readPath('const root = __dirname;', "path.resolve(root, '.rnstorybook')")).toEqual({
      against: 'config-folder',
      path: '.rnstorybook',
    });
    expect(
      readPath("const root = __dirname;\nconst name = '.rnstorybook';", 'path.join(root, name)')
    ).toEqual({ against: 'config-folder', path: '.rnstorybook' });
    expect(readPath('', "path.join(process.cwd(), '.rnstorybook')")).toEqual({
      against: 'project-root',
      path: '.rnstorybook',
    });
  });

  it('a configPath variable that points back at itself is not read', () => {
    const code = readMetroConfigCode(
      'const first = second;\nconst second = first;\nmodule.exports = withStorybook(config, { configPath: first });'
    );
    expect(code?.configPath).toBeNull();
    expect(code?.configPathUnread).toBe('first');
  });

  it('code that does not parse is null', () => {
    expect(readMetroConfigCode('module.exports = {')).toBeNull();
  });
});
