import { Modal } from './ui';
import { useLauncher } from '../store';

export function CrashModal(): JSX.Element | null {
  const L = useLauncher();
  if (!L.crash) return null;
  const name = L.instances.find((i) => i.id === L.crash?.instanceId)?.name ?? L.crash.instanceId;
  return (
    <Modal
      title={`Игра «${name}» завершилась с ошибкой`}
      onClose={L.closeCrash}
      wide
      footer={
        <>
          <button className="btn" onClick={() => void window.timor.system.openLogs()}>
            Открыть папку логов
          </button>
          <button className="btn primary" onClick={L.closeCrash}>
            Понятно
          </button>
        </>
      }
    >
      <p className="muted">
        Код выхода: {L.crash.code ?? L.crash.signal}. Последние строки вывода игры:
      </p>
      <pre className="logbox">{L.crash.tail.slice(-60).join('\n')}</pre>
    </Modal>
  );
}
