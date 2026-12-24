// Canonical scene assets live in the renderer; static Firebase Hosting needs an exact copy.
import {mkdir, readdir, copyFile} from 'node:fs/promises';
const source = new URL('../src/renderer/assets/theme-scenes/', import.meta.url);
const destination = new URL('../web/assets/theme-scenes/', import.meta.url);
await mkdir(destination, {recursive:true});
for (const name of await readdir(source)) {
  if (name.endsWith('.webp')) await copyFile(new URL(name, source),new URL(name,destination));
}
