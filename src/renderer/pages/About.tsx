import { useCallback, useEffect, useState } from 'react';
import { assets } from '../assets';
import { APP_VERSION, BUILD_SHA, NEWS_URL, REPO_URL } from '../../shared/config';
import { UpdateButton, useUpdate } from '../components/UpdateBanner';
import type { CommitInfo } from '../../shared/types';

export function About(): JSX.Element {
  const u = useUpdate();
  const [commits, setCommits] = useState<CommitInfo[]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (next: number) => {
    setLoading(true);
    setError('');
    try {
      const r = await window.timor.updates.commits(next);
      setCommits((c) => (next === 1 ? r.commits : [...c, ...r.commits]));
      setHasMore(r.hasMore);
      setPage(next);
    } catch {
      setError('Не удалось загрузить коммиты. Проверьте интернет и что репозиторий публичный.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load(1);
  }, [load]);

  const updateText = {
    idle: '',
    checking: 'Проверяю обновления…',
    latest: 'У вас последняя версия.',
    available: `Доступна новая версия ${u?.version}.`,
    downloading: `Скачивается версия ${u?.version}: ${u?.percent ?? 0}%`,
    ready: `Версия ${u?.version} готова к установке.`,
    error: u?.message ?? '',
    unsupported: u?.message ?? '',
  }[u?.status ?? 'idle'];

  // всё, что в списке выше установленного коммита, — новое
  const currentAt = commits.findIndex((c) => c.current);

  const open = (url: string): void => void window.timor.system.openExternal(url);

  return (
    <div className="page about">
      <img src={assets.splash} alt="Тимор лаунчер" className="splash" />
      <h1>Тимор лаунчер {APP_VERSION}</h1>
      <div className="row">
        <button
          className="btn"
          onClick={() => {
            void window.timor.updates.check();
            void load(1);
          }}
        >
          Проверить обновления
        </button>
        <button
          className="btn"
          onClick={() =>
            void window.timor.updates.cleanup().then(
              (n) => window.alert(`Освобождено ${(n / 1048576).toFixed(1)} МБ`),
              (e: Error) => window.alert(e.message),
            )
          }
        >
          Удалить лишнее
        </button>
        {u && <UpdateButton update={u} />}
        {REPO_URL && (
          <>
            <button className="btn" onClick={() => open(NEWS_URL)}>
              Скачать вручную
            </button>
            <button className="btn" onClick={() => open(REPO_URL)}>
              Репозиторий
            </button>
          </>
        )}
        <button className="btn" onClick={() => void window.timor.system.openLogs()}>
          Показать лог-файл
        </button>
      </div>
      {updateText && <p className="muted">{updateText}</p>}

      <h2>Коммиты{BUILD_SHA && ` · установлен ${BUILD_SHA.slice(0, 7)}`}</h2>
      {error && <p className="error-text">{error}</p>}
      {!REPO_URL && <p className="muted">Эта сборка сделана без привязки к репозиторию.</p>}
      <ul className="list commits">
        {commits.map((c, i) => (
          <li key={c.sha}>
            <button onClick={() => open(c.url)} title={c.body || c.title}>
              <span>{c.title}</span>
              <small className="muted">
                {c.sha.slice(0, 7)}, {c.author},{' '}
                {c.date && new Date(c.date).toLocaleString('ru-RU')}
              </small>
            </button>
            {c.current && <span className="badge">установлен</span>}
            {i < currentAt && <span className="badge">новый</span>}
          </li>
        ))}
      </ul>
      {loading && <p className="muted">Загрузка…</p>}
      {hasMore && !loading && (
        <button className="btn" onClick={() => void load(page + 1)}>
          Показать ещё
        </button>
      )}

      <p className="muted small">
        Тимор лаунчер не связан с Mojang AB и Microsoft. Minecraft — торговая марка Mojang AB.
        Лаунчер работает в офлайн-режиме; для игры на лицензионных серверах нужен официальный
        клиент.
      </p>
    </div>
  );
}
