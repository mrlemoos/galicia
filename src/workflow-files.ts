import { lstat, readFile, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export async function entry(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
}

// Reject symlinks in every component, including intermediate directories.
export async function localEntry(root: string, path: string) {
  const parent = dirname(path);
  if (parent !== '.') {
    const directory = await localEntry(root, parent);
    if (!directory) return undefined;
    if (!directory.isDirectory()) throw new Error(`Expected directory: ${parent}`);
  }
  const stat = await entry(join(root, path));
  if (stat?.isSymbolicLink()) throw new Error(`Symbolic link requires manual review: ${path}`);
  return stat;
}

export async function markdown(root: string, path: string) {
  const stat = await localEntry(root, path);
  if (!stat) return undefined;
  if (!stat.isFile() || stat.size > 65_536) throw new Error(`Expected Markdown file up to 64 KiB: ${path}`);
  return readFile(join(root, path), 'utf8');
}

export async function markdownPaths(root: string, directory: string, depth = 0): Promise<string[]> {
  const stat = await localEntry(root, directory);
  if (!stat) return [];
  if (!stat.isDirectory()) throw new Error(`Expected directory: ${directory}`);
  const paths: string[] = [];
  for (const item of (await readdir(join(root, directory), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = `${directory}/${item.name}`;
    if (depth && item.isDirectory()) paths.push(...await markdownPaths(root, path, depth - 1));
    if (item.name.endsWith('.md') && item.name.toLowerCase() !== 'readme.md' && !item.name.endsWith('-template.md') && !item.isDirectory()) paths.push(path);
  }
  return paths;
}

export const oneLine = (value: string) => value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
