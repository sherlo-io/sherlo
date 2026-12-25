/**
 * THE NAMES SETUP GIVES A NEW TEAM AND PROJECT (./teamAndProject): the team after the person, the
 * project after the app.
 */
import path from 'path';
import getCwd from '../../../seams/getCwd';
import { workstation } from '../../../seams/workstation';
import readAppConfig from '../../../helpers/readAppConfig';
import { readProjectJson } from '../../../helpers/projectJson';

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
 * the app config (app.json, or an app.config.js or app.config.ts), then the package name, then the
 * folder's.
 */
export async function appName(): Promise<string> {
  const projectRoot = getCwd();

  const expoName = (await readAppConfig(projectRoot, workstation().readExpoConfig))?.name;
  if (typeof expoName === 'string' && expoName.trim()) return expoName.trim();

  const packageName = readProjectJson(projectRoot, 'package.json')?.name;
  if (typeof packageName === 'string' && packageName.trim()) return packageName.trim();

  return path.basename(projectRoot);
}
