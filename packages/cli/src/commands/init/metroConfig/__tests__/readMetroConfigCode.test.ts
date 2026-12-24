import { describe, expect, it } from "vitest";
import parseBabelProgram from "../../../../helpers/parseBabelProgram";
import readMetroConfigCode, { isModuleSource } from "../readMetroConfigCode";
import { rewriteMetroConfig } from "../writeMetroConfigUpdate";

describe("the Metro config is read by its syntax tree", () => {
  it("reads Sherlo's withStorybook, required or imported, as wired", () => {
    expect(
      readMetroConfigCode(
        "const withStorybook = require('@sherlo/react-native-storybook/metro/withStorybook');\nmodule.exports = withStorybook(config);",
      )?.wiredForSherlo,
    ).toBe(true);
    expect(
      readMetroConfigCode(
        "import withStorybook from '@sherlo/react-native-storybook/metro/withStorybook';\nexport default withStorybook(config);",
      )?.wiredForSherlo,
    ).toBe(true);
  });

  it("reads Sherlo's withStorybook by its short path as wired", () => {
    expect(
      readMetroConfigCode(
        "const withStorybook = require('@sherlo/react-native-storybook/withStorybook');\nmodule.exports = withStorybook(config);",
      )?.wiredForSherlo,
    ).toBe(true);
    expect(
      readMetroConfigCode(
        "import withStorybook from '@sherlo/react-native-storybook/withStorybook';\nexport default withStorybook(config);",
      )?.wiredForSherlo,
    ).toBe(true);
  });

  it("reads Sherlo's older factory as wired", () => {
    expect(
      readMetroConfigCode("module.exports = sherlo.createSherloStorybook(config);")?.wiredForSherlo,
    ).toBe(true);
  });

  it("a comment or a string naming withStorybook is not code that names it", () => {
    const code = readMetroConfigCode(
      "// wrap in withStorybook( later, from @sherlo/react-native-storybook/metro/withStorybook\nconst note = 'withStorybook(';\nmodule.exports = config;",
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

  it("reads the name an exported config function returns, when its body has exactly one return", () => {
    expect(
      readMetroConfigCode(
        "module.exports = async () => {\n  const config = await getDefaultConfig(__dirname);\n  return config;\n};",
      )?.exportedFunctionReturns,
    ).toBe("config");
    expect(
      readMetroConfigCode(
        "export default function () {\n  const config = getDefaultConfig(__dirname);\n  return config;\n}",
      )?.exportedFunctionReturns,
    ).toBe("config");
  });

  it("a function returning anything but a name, or returning twice, gives no returned name", () => {
    expect(
      readMetroConfigCode("module.exports = () => getDefaultConfig(__dirname);")
        ?.exportedFunctionReturns,
    ).toBeNull();
    expect(
      readMetroConfigCode("module.exports = (env) => {\n  if (env) return a;\n  return b;\n};")
        ?.exportedFunctionReturns,
    ).toBeNull();
  });

  it("an export assigned with anything but a plain = is no exported config", () => {
    expect(
      readMetroConfigCode(
        "module.exports ||= () => {\n  const config = get();\n  return config;\n};",
      )?.exportedFunctionReturns,
    ).toBeNull();
  });

  it("a return inside a nested function, or inside a returned arrow, is not the config function's own", () => {
    expect(
      readMetroConfigCode(
        "module.exports = () => {\n  const config = get();\n  const helper = () => {\n    return 1;\n  };\n  return config;\n};",
      )?.exportedFunctionReturns,
    ).toBe("config");
    expect(
      readMetroConfigCode(
        "module.exports = () => {\n  const config = get();\n  config.hook = () => {\n    return 1;\n  };\n  return config;\n};",
      )?.exportedFunctionReturns,
    ).toBe("config");
    expect(
      readMetroConfigCode(
        "module.exports = function () {\n  const config = get();\n  config.hook = function () {\n    return 1;\n  };\n  function other() {\n    return 2;\n  }\n  return config;\n};",
      )?.exportedFunctionReturns,
    ).toBe("config");
  });

  it("reads the withStorybook call: the config it wraps and every option but configPath", () => {
    expect(
      readMetroConfigCode(
        "module.exports = withStorybook(getDefaultConfig(__dirname), { enabled: true, configPath: './.ondevice' });",
      )?.withStorybookCall,
    ).toEqual({ config: "getDefaultConfig(__dirname)", otherOptions: ["enabled: true"] });
    expect(
      readMetroConfigCode("module.exports = withStorybook(getDefaultConfig(__dirname));")
        ?.withStorybookCall,
    ).toEqual({ config: "getDefaultConfig(__dirname)", otherOptions: [] });
  });

  it("a withStorybook call whose options are not an object, or that runs over lines, is not read", () => {
    expect(
      readMetroConfigCode("module.exports = withStorybook(config, options);")?.withStorybookCall,
    ).toBeNull();
    expect(
      readMetroConfigCode("module.exports = withStorybook(mergeConfig(\n  base,\n  extra\n));")
        ?.withStorybookCall,
    ).toBeNull();
  });

  it("reads a configPath string against the project root", () => {
    expect(
      readMetroConfigCode("module.exports = withStorybook(config, { configPath: './.storybook' });")
        ?.configPath,
    ).toEqual({ against: "project-root", path: "./.storybook" });
  });

  it("reads a configPath built from __dirname against the config's own folder", () => {
    expect(
      readMetroConfigCode(
        "module.exports = withStorybook(config, { configPath: path.join(__dirname, '..', '.rnstorybook') });",
      )?.configPath,
    ).toEqual({ against: "config-folder", path: "../.rnstorybook" });
  });

  it("a configPath built any other way is not read, and its code is kept to name it", () => {
    const code = readMetroConfigCode(
      "module.exports = withStorybook(config, { configPath: path.resolve(root, 'storybook') });",
    );
    expect(code?.configPath).toBeNull();
    expect(code?.configPathUnread).toBe("path.resolve(root, 'storybook')");
  });

  it("follows a configPath built from a variable the config sets to a string or to __dirname", () => {
    const readPath = (declarations: string, configPath: string) =>
      readMetroConfigCode(
        `${declarations}\nmodule.exports = withStorybook(config, { configPath: ${configPath} });`,
      )?.configPath;

    expect(readPath("const folder = './.ondevice';", "folder")).toEqual({
      against: "project-root",
      path: "./.ondevice",
    });
    expect(readPath("const root = __dirname;", "path.resolve(root, '.rnstorybook')")).toEqual({
      against: "config-folder",
      path: ".rnstorybook",
    });
    expect(
      readPath("const root = __dirname;\nconst name = '.rnstorybook';", "path.join(root, name)"),
    ).toEqual({ against: "config-folder", path: ".rnstorybook" });
    expect(readPath("", "path.join(process.cwd(), '.rnstorybook')")).toEqual({
      against: "project-root",
      path: ".rnstorybook",
    });
  });

  it("a configPath variable that points back at itself is not read", () => {
    const code = readMetroConfigCode(
      "const first = second;\nconst second = first;\nmodule.exports = withStorybook(config, { configPath: first });",
    );
    expect(code?.configPath).toBeNull();
    expect(code?.configPathUnread).toBe("first");
  });

  it("code that does not parse is null", () => {
    expect(readMetroConfigCode("module.exports = {")).toBeNull();
  });

  it("a config exported with export default is read like module.exports", () => {
    const body = "(env) => {\n  const config = getDefaultConfig(__dirname);\n  return config;\n}";
    expect(readMetroConfigCode(`export default ${body};`)?.exportedFunctionReturns).toBe("config");
    expect(readMetroConfigCode(`module.exports = ${body};`)?.exportedFunctionReturns).toBe(
      "config",
    );

    expect(rewriteMetroConfig("export default config;\n")).toBe(
      'import withStorybook from "@sherlo/react-native-storybook/withStorybook";\nexport default withStorybook(config);\n',
    );
    expect(rewriteMetroConfig("module.exports = config;\n")?.replace(/\s+/g, " ")).toBe(
      'const withStorybook = require( "@sherlo/react-native-storybook/withStorybook" ); module.exports = withStorybook(config); ',
    );
    expect(rewriteMetroConfig("export default () => config;\n")).toBeNull();
    expect(rewriteMetroConfig("module.exports = () => config;\n")).toBeNull();
  });

  it("a second require of Storybook's withStorybook, left after the rewrite, is removed", () => {
    const rewritten = rewriteMetroConfig(
      [
        "const withStorybook = require('@storybook/react-native/metro/withStorybook');",
        "const again = require('@storybook/react-native/withStorybook');",
        "module.exports = withStorybook(config);",
        "",
      ].join("\n"),
    );

    expect(rewritten).not.toContain("@storybook/react-native");
    expect(rewritten).toContain("@sherlo/react-native-storybook/withStorybook");
    expect(rewritten).not.toContain("again");
  });

  it("the added import or require goes under the file's own, never above them", () => {
    const imports = rewriteMetroConfig(
      "import a from 'a';\nimport b from 'b';\nexport default config;\n",
    )!;
    expect(imports.indexOf("@sherlo")).toBeGreaterThan(imports.search(/from ["']b["']/));

    const requires = rewriteMetroConfig(
      "const a = require('a');\nconst b = require('b');\nmodule.exports = config;\n",
    )!;
    expect(requires.indexOf("@sherlo")).toBeGreaterThan(requires.search(/require\(["']b["']\)/));
  });

  it("a config that does not parse reads as unreadable", () => {
    expect(readMetroConfigCode("export default {")).toBeNull();
    expect(rewriteMetroConfig("export default {")).toBeNull();
  });

  it("an import or a require of a path is read as that module source", () => {
    const isSherlo = (value: unknown) => value === "@sherlo/react-native-storybook/withStorybook";
    const [importNode, requireNode, memberRequireNode, variableRequireNode, plainCallNode] = [
      "import w from '@sherlo/react-native-storybook/withStorybook';",
      "require('@sherlo/react-native-storybook/withStorybook');",
      "module.require('@sherlo/react-native-storybook/withStorybook');",
      "require(name);",
      "load('@sherlo/react-native-storybook/withStorybook');",
    ].map((code) => {
      const statement = parseBabelProgram(code)!.body[0] as any;
      return statement.type === "ExpressionStatement" ? statement.expression : statement;
    });

    expect(isModuleSource(importNode, isSherlo)).toBe(true);
    expect(isModuleSource(requireNode, isSherlo)).toBe(true);
    expect(isModuleSource(memberRequireNode, isSherlo)).toBe(true);
    expect(isModuleSource(variableRequireNode, isSherlo)).toBe(false);
    expect(isModuleSource(variableRequireNode, () => true)).toBe(true);
    expect(isModuleSource(plainCallNode, () => true)).toBe(false);
    expect(isModuleSource(importNode, () => false)).toBe(false);
    expect(isModuleSource(null, () => true)).toBe(false);
  });

  it("a require whose path is a plain Literal node, as the rewriting tree gives it, is a module source", () => {
    const literalRequire = {
      type: "CallExpression",
      callee: { type: "Identifier", name: "require" },
      arguments: [{ type: "Literal", value: "@storybook/react-native/metro/withStorybook" }],
    };

    expect(isModuleSource(literalRequire, (value) => typeof value === "string")).toBe(true);
  });
});
