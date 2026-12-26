import type { MouseEvent } from 'react';
import { LifeBuoy } from 'lucide-react';
import {
  helpRole,
  helpPhaseLabel,
  HELP_TILES,
  helpStopLabel,
  type HelpTileId,
} from '../social/helpConsent';
import type { GuidanceView } from '../social/helpGuidance';
const labels: Record<HelpTileId, string> = {
  launcher: 'Лаунчер',
  minecraft: 'Minecraft',
  java: 'Java',
  connection: 'Подключение',
};
export function OwnGuidancePanel({
  view,
  onAccept,
  onConsent,
  onPause,
  onResume,
  onStop,
  onHint,
}: {
  view: GuidanceView;
  onAccept: () => void;
  onConsent: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onHint: (tile: HelpTileId, op: 'highlight' | 'choose') => void;
}): JSX.Element | null {
  const s = view.snapshot;
  if (!s) return null;
  const role = helpRole(view.identity, s.scope);
  if (!role) return null;
  const hostActive = role === 'host' && s.phase === 'active' && view.local === 'active';
  const semantic =
    role === 'helper' && s.phase === 'active'
      ? view.remoteSurface
      : hostActive
        ? view.surface
        : null;
  const trusted = (fn: () => void) => (e: MouseEvent<HTMLButtonElement>) => {
    if (e.nativeEvent.isTrusted) fn();
  };
  return (
    <section aria-label="Помощь внутри Timor Launcher" className="card">
      <h2>
        <LifeBuoy size={20} /> Помощь в лаунчере
      </h2>
      <p role="status">
        {role === 'host' && s.phase === 'active' && !hostActive
          ? 'Локальное согласие не подтверждено. Доступ закрыт.'
          : helpPhaseLabel(s.phase, role)}
      </p>
      <p>
        Общая схема подсказок. Не передаёт экран, файлы, пароли, мышь или клавиатуру. Вы сами
        выполняете действия.
      </p>
      <p role="timer" aria-live="off">
        До завершения: {Math.max(0, Math.ceil((s.expiresAt - Date.now()) / 1000))} сек.
      </p>
      {role === 'helper' && s.phase === 'requested' && (
        <button
          type="button"
          className="btn primary"
          disabled={view.pending}
          onClick={trusted(onAccept)}
        >
          Принять запрос
        </button>
      )}
      {role === 'host' && s.phase === 'helper-accepted' && (
        <button
          type="button"
          className="btn primary"
          disabled={view.pending}
          onClick={trusted(onConsent)}
        >
          Разрешить общую схему подсказок
        </button>
      )}
      {role === 'helper' && s.phase === 'active' && !semantic && (
        <p role="status">Ожидаем свежую схему. Подсказки пока недоступны.</p>
      )}
      {semantic && (
        <div
          aria-label="Общая схема"
          style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 12 }}
        >
          {HELP_TILES.map((tile) => (
            <div
              className="card"
              key={tile}
              aria-label={labels[tile]}
              style={{
                outline:
                  semantic.marker === tile
                    ? '2px solid #86d3ec'
                    : semantic.selected === tile
                      ? '2px solid #66cb91'
                      : undefined,
              }}
            >
              <strong>{labels[tile]}</strong>
              <p>
                {semantic.marker === tile
                  ? 'Подсвечено'
                  : semantic.selected === tile
                    ? 'Отмечено'
                    : ' '}
              </p>
              {role === 'helper' && (
                <>
                  <button
                    className="btn"
                    disabled={view.pending}
                    onClick={trusted(() => onHint(tile, 'highlight'))}
                  >
                    Подсветить
                  </button>{' '}
                  <button
                    className="btn"
                    disabled={view.pending}
                    onClick={trusted(() => onHint(tile, 'choose'))}
                  >
                    Отметить
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      {hostActive && (
        <button className="btn" onClick={trusted(onPause)}>
          Пауза
        </button>
      )}
      {role === 'host' && s.phase === 'paused' && (
        <button className="btn primary" disabled={view.pending} onClick={trusted(onResume)}>
          Продолжить подсказки
        </button>
      )}
      <button type="button" className="btn" onClick={trusted(onStop)}>
        {helpStopLabel(s.phase, role)}
      </button>
      <p className="muted">Shift+Esc или закрытие окна завершает помощь.</p>
    </section>
  );
}
