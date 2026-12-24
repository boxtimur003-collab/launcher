/** A chat build contains metadata only. Never accept remote paths or executable settings. */
import { LOADERS, type Loader } from './types';

export const MAX_BUILD_MANIFEST = 180_000;
export const MAX_BUILD_FILES = 400;
export const MAX_BUILD_BYTES = 12 * 1024 ** 3;
export const BUILD_FOLDERS = ['mods', 'resourcepacks', 'shaderpacks'] as const;
export type BuildFolder = typeof BUILD_FOLDERS[number];

export interface BuildArtifact {
  folder: BuildFolder;
  filename: string;
  projectId: string;
  versionId: string;
  sha1: string;
  sha512: string;
  size: number;
}
export interface BuildManifest {
  schema: 1;
  name: string;
  mcVersion: string;
  loader: Loader;
  loaderVersion: string | null;
  files: BuildArtifact[];
  /** Anything unavailable from a verified provider, never silently replaced. */
  unavailable: string[];
  /** Launcher-managed integration mods installed locally at launch. */
  managed: string[];
  options: Record<string, string>;
}
export interface BuildImportOptions {
  fromId?: string;
  friendOptions?: boolean;
}

const VERSION = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;
const ID = /^[A-Za-z0-9]{1,64}$/;
const SHA1 = /^[a-f0-9]{40}$/;
const SHA512 = /^[a-f0-9]{128}$/;
const WIN_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i;
/** Control characters can alter paths and line-oriented Minecraft options. */
export function hasBuildControl(value: string): boolean {
  return [...value].some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127);
}
export function sanitizeBuildText(value: string, replacement: string): string {
  return [...value].map(c => hasBuildControl(c) ? replacement : c).join('');
}
export function isBuildFilename(value: unknown, folder: BuildFolder): value is string {
  return typeof value === 'string' && value.length <= 180 && !/[<>:"/\\|?*]/.test(value) && !hasBuildControl(value)
    && !value.startsWith('.') && !/[. ]$/.test(value) && !WIN_RESERVED.test(value)
    && (folder === 'mods' ? /\.jar$/i : /\.zip$/i).test(value);
}

/** Only harmless vanilla controls/graphics/audio settings; no paths, servers, tokens or scripts. */
export function safeBuildOption(key: string, value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 100 || hasBuildControl(value)) return false;
  if (/^key_key\.[a-zA-Z0-9_.-]{1,70}$/.test(key))
    return /^(key\.(keyboard|mouse)\.[a-z0-9_.-]+|-?\d{1,5})$/.test(value);
  return /^(mouseSensitivity|mouseWheelSensitivity|invertYMouse|toggleCrouch|toggleSprint|autoJump|rawMouseInput|renderDistance|simulationDistance|gamma|fov|guiScale|maxFps|enableVsync|fullscreen|graphicsMode|cloudStatus|particles|mipmapLevels|soundCategory_[a-z]+|chatOpacity|chatScale|chatWidth|chatHeightFocused|chatHeightUnfocused|entityDistanceScaling|bobView|attackIndicator|ambientOcclusion|lang)$/.test(key)
    && /^(?:true|false|-?\d+(?:\.\d+)?|[a-zA-Z0-9_-]{1,20})$/.test(value);
}

function obj(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function str(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= max && !hasBuildControl(value);
}
function list(value: unknown): value is string[] {
  return Array.isArray(value) && value.length <= MAX_BUILD_FILES && value.every((v) => str(v, 220));
}

export function parseBuildManifest(input: unknown): BuildManifest | null {
  let raw = input;
  if (typeof raw === 'string') {
    if (raw.length > MAX_BUILD_MANIFEST) return null;
    try { raw = JSON.parse(raw); } catch { return null; }
  }
  if (!obj(raw) || raw.schema !== 1 || !str(raw.name, 80) ||
      !str(raw.mcVersion, 60) || !VERSION.test(raw.mcVersion) ||
      typeof raw.loader !== 'string' || !LOADERS.includes(raw.loader as Loader) ||
      (raw.loader === 'vanilla' ? raw.loaderVersion !== null :
        (!str(raw.loaderVersion, 60) || !VERSION.test(raw.loaderVersion))) ||
      !Array.isArray(raw.files) || raw.files.length > MAX_BUILD_FILES ||
      !list(raw.unavailable) || !list(raw.managed) || !obj(raw.options)) return null;
  const paths = new Set<string>();
  const files: BuildArtifact[] = [];
  let total = 0;
  for (const f of raw.files) {
    if (!obj(f) || typeof f.folder !== 'string' || !BUILD_FOLDERS.includes(f.folder as BuildFolder) ||
        !isBuildFilename(f.filename, f.folder as BuildFolder) ||
        !str(f.projectId, 64) || !ID.test(f.projectId) ||
        !str(f.versionId, 64) || !ID.test(f.versionId) ||
        typeof f.sha1 !== 'string' || !SHA1.test(f.sha1) ||
        typeof f.sha512 !== 'string' || !SHA512.test(f.sha512) ||
        typeof f.size !== 'number' || !Number.isSafeInteger(f.size) || f.size < 1 ||
        f.size > 2 * 1024 ** 3) return null;
    const dest = `${f.folder}/${f.filename}`.normalize('NFC').toLowerCase();
    if (paths.has(dest)) return null;
    paths.add(dest);
    total += f.size;
    if (total > MAX_BUILD_BYTES) return null;
    files.push({ folder: f.folder as BuildFolder, filename: f.filename, projectId: f.projectId,
      versionId: f.versionId, sha1: f.sha1, sha512: f.sha512, size: f.size });
  }
  const options = Object.fromEntries(Object.entries(raw.options).filter(([k, v]) => safeBuildOption(k, v))) as Record<string, string>;
  if (Object.keys(options).length > 160) return null;
  const result: BuildManifest = { schema: 1, name: raw.name, mcVersion: raw.mcVersion,
    loader: raw.loader as Loader, loaderVersion: raw.loaderVersion as string | null,
    files, unavailable: raw.unavailable, managed: raw.managed, options };
  return JSON.stringify(result).length <= MAX_BUILD_MANIFEST ? result : null;
}

export function buildSummary(m: BuildManifest): string {
  return `Сборка «${m.name}» · Minecraft ${m.mcVersion} · ${m.files.length} файлов`;
}
