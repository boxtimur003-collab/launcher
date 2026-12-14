import { Loader2, Play, Square } from 'lucide-react';
import { useLauncher } from '../store';

/** «Играть» → «Запуск…» → «Остановить». */
export function PlayButton({ className }: { className: string }): JSX.Element {
  const L = useLauncher();
  const sel = L.selected;
  const running = sel ? L.running.has(sel.id) : false;
  const launching =
    !running && sel
      ? L.tasks.some((t) => t.key === `launch:${sel.id}` && t.status === 'running')
      : false;
  return (
    <button
      className={`${className}${running ? ' stop' : ''}`}
      disabled={launching}
      onClick={() => void (running && sel ? L.stop(sel.id) : L.play())}
    >
      {running ? (
        <Square size={18} fill="currentColor" />
      ) : launching ? (
        <Loader2 size={20} className="spin" />
      ) : (
        <Play size={20} fill="currentColor" />
      )}
      {running ? 'Остановить' : launching ? 'Запуск…' : sel ? 'Играть' : 'Создать и играть'}
    </button>
  );
}
