import type { CommitInfo } from '../shared/types';

export interface GithubCommit {
  sha: string;
  html_url: string;
  commit: { message: string; author: { name: string; date: string } | null };
}

/**
 * GitHub отдаёт коммиты от новых к старым. Помечает тот, из которого собрано приложение.
 * Положение относительно него вычисляет интерфейс: всё выше — новое.
 */
export function markCommits(raw: GithubCommit[], builtSha: string): CommitInfo[] {
  return raw.map((c) => {
    const [title = '', ...rest] = c.commit.message.split('\n');
    return {
      sha: c.sha,
      title,
      body: rest.join('\n').trim(),
      author: c.commit.author?.name ?? '',
      date: c.commit.author?.date ?? '',
      url: c.html_url,
      current: c.sha === builtSha,
    };
  });
}

export function isNewerVersion(a: string, b: string): boolean {
  return a.localeCompare(b, 'en', { numeric: true }) > 0;
}
