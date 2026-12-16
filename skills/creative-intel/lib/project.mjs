import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const slug = app => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(app || '')) throw Error('App must be a lowercase slug such as harudoku');
  return app;
};
export const projectDir = (settings, app) => join(resolve(settings.workspace), 'projects', slug(app));
export async function readJson(settings, app, name) {
  try { return JSON.parse(await readFile(join(projectDir(settings, app), name), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
export async function writeJson(settings, app, name, value) {
  const dir = projectDir(settings, app);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(value, null, 2) + '\n');
}
