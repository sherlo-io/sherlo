import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, expect, it } from 'vitest';
import type { ProjectFiles } from '../../../../__tests__/outsideWorld/project';
import { renderSherloWorkflow } from '../../../../render';
import { readNodeSetup } from '../workflowNode';

const engines = (node: string) => ({ 'package.json': { engines: { node } } });

describe('the Node the workflow runs', () => {
  it.each<[string, ProjectFiles, string]>([
    ['the pin file of the app', { '.nvmrc': '20\n' }, 'node-version-file: apps/mobile/.nvmrc'],
    [
      'the version Volta pins',
      { 'package.json': { volta: { node: '20.11.0' } } },
      'node-version: 20.11.0',
    ],
    [
      'the major devEngines asks for',
      {
        'package.json': {
          devEngines: {
            runtime: [
              { name: 'bun', version: '1' },
              { name: 'node', version: '^24.1' },
            ],
          },
        },
      },
      'node-version: 24',
    ],
    ['an exact engines pin', engines('22.11.0'), 'node-version: 22.11.0'],
    ['the newest LTS of an open range', engines('>=18'), 'node-version: 24'],
    ['the newest LTS under a bound', engines('>=18 <23'), 'node-version: 22'],
    ['a range with spaces after its signs', engines('>= 18 < 23'), 'node-version: 22'],
    ['a caret range', engines('^20.19.0'), 'node-version: 20'],
    ['a tilde range', engines('~18.12'), 'node-version: 18'],
    ['a hyphen range', engines('18 - 21'), 'node-version: 20'],
    ['either of two ranges', engines('<20 || 22.x'), 'node-version: 22'],
    ['a range above a minor version', engines('>20.1'), 'node-version: 24'],
    ['a range up to a major', engines('<= 20'), 'node-version: 20'],
    ['the default when no version is long-term support', engines('>=99'), "node-version: 'lts/*'"],
    ['the default when the app names none', {}, "node-version: 'lts/*'"],
  ])('is %s', (_, appFiles, line) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sherlo-node-'));
    try {
      const appRoot = path.join(root, 'apps/mobile');
      fs.mkdirSync(appRoot, { recursive: true });
      for (const [file, value] of Object.entries(appFiles)) {
        fs.writeFileSync(
          path.join(appRoot, file),
          typeof value === 'string' ? value : JSON.stringify(value)
        );
      }
      const node = readNodeSetup({ appRoot, workspaceRoot: root, repositoryRoot: root });
      const yaml = renderSherloWorkflow({ packageManager: 'npm', node, appFolder: 'apps/mobile' });
      expect(yaml).toContain(line + '\n');
      expect(yaml).toContain('working-directory: apps/mobile');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
