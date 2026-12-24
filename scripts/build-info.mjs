/** Репозиторий и коммит, из которых собрано приложение. */
import { execSync } from 'node:child_process';

function git(args) {
  try {
    return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return '';
  }
}

const fromRemote = git('config --get remote.origin.url').match(
  /github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/,
)?.[1];

export const buildDefine = {
  __BUILD_REPO__: JSON.stringify(process.env.GITHUB_REPOSITORY || fromRemote || ''),
  __BUILD_SHA__: JSON.stringify(process.env.GITHUB_SHA || git('rev-parse HEAD')),
  __BUILD_ANDROID_NEXT__: JSON.stringify(process.env.TIMOR_ANDROID_NEXT === '1'),
};
