/**
 * THE NAMES SETUP GIVES A NEW TEAM AND PROJECT (./teamAndProject): the team after the person, the
 * project after the app.
 */
import fs from 'fs';
import path from 'path';
import { getCwd } from '../../../helpers';

/**
 * The team's name, from the person's: their first name and "'s team". The name is one string as
 * they signed up with it, so its first word stands for the first name.
 */
export function teamNameFor(personName: string): string {
  const firstName = personName.trim().split(/\s+/)[0];

  return firstName ? `${firstName}'s team` : 'My team';
}

/**
 * The app's name as the project shows it, written as the project spells it: Expo's display name in
 * app.json, then the package name, then the folder's.
 *
 * BUILD DEBT: an app.config.js (code, not JSON) is read through Expo's own config reader.
 */
export function appName(): string {
  const projectRoot = getCwd();

  const expoName = readJson(path.join(projectRoot, 'app.json'))?.expo?.name;
  if (typeof expoName === 'string' && expoName.trim()) return expoName.trim();

  const packageName = readJson(path.join(projectRoot, 'package.json'))?.name;
  if (typeof packageName === 'string' && packageName.trim()) return packageName.trim();

  return path.basename(projectRoot);
}

function readJson(filePath: string): any {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch {
    return undefined;
  }
}
