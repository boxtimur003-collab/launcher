import { useLauncher } from '../store';
import { LOADER_LABEL, type TransferParts } from '../../shared/types';

const PARTS: [keyof TransferParts, string][] = [
  ['controls', 'Управление (клавиши и мышь)'],
  ['game', 'Остальные настройки игры (графика, звук, язык)'],
  ['packs', 'Ресурспаки (под версию подберутся с Modrinth)'],
  ['servers', 'Список серверов'],
];

export function SourceSelect(props: { value: string; skip?: string; empty: string; onChange(id: string): void }): JSX.Element {
  const L = useLauncher();
  return (
    <select value={props.value} onChange={(e) => props.onChange(e.target.value)}>
      <option value="">{props.empty}</option>
      {L.instances.filter((i) => i.id !== props.skip).map((i) => (
        <option key={i.id} value={i.id}>
          {i.name} ({LOADER_LABEL[i.loader]} {i.mcVersion})
        </option>
      ))}
    </select>
  );
}

export function PartChecks(props: { value: TransferParts; onChange(v: TransferParts): void }): JSX.Element {
  return (
    <>
      {PARTS.map(([key, label]) => (
        <label className="choice-check" key={key}>
          <input type="checkbox" checked={props.value[key]} onChange={(e) => props.onChange({ ...props.value, [key]: e.target.checked })} />
          {label}
        </label>
      ))}
    </>
  );
}
