import { useState } from 'react';
import { Boxes, Download, ChevronDown, ChevronUp } from 'lucide-react';
import { parseBuildManifest, type BuildManifest } from '../../shared/buildManifest';
import { LOADER_LABEL } from '../../shared/types';

export function BuildCard({ build: raw, onOpen }: { build: BuildManifest; onOpen?: (build: BuildManifest) => void }): JSX.Element {
  const [expanded, setExpanded] = useState(false);
  const build = parseBuildManifest(raw);
  if (!build) return <>Некорректная карточка сборки</>;
  const size = build.files.reduce((n,f) => n + f.size, 0) / (1024 * 1024);
  return (
    <div style={{ minWidth: 180, maxWidth: 320 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Boxes size={23} /><strong>{build.name}</strong></div>
      <small>{LOADER_LABEL[build.loader]} · Minecraft {build.mcVersion}{build.loaderVersion && ` · ${build.loaderVersion}`}</small>
      <div style={{ margin: '6px 0' }}>{build.files.length} файлов · {size.toFixed(1)} МБ</div>
      {build.unavailable.length > 0 && <small>Недоступно на Modrinth: {build.unavailable.length}. Нужен файл .mrpack.</small>}
      <button type="button" className="btn" aria-expanded={expanded} onClick={(e) => { e.stopPropagation(); setExpanded(v => !v); }}>
        {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />} Состав
      </button>
      {expanded && <ul style={{ maxHeight: 180, overflowY: 'auto', paddingLeft: 18, overflowWrap: 'anywhere' }}>
        {build.files.map(f => <li key={f.folder + '/' + f.filename}>{f.filename}<small> · {f.folder}</small></li>)}
        {build.managed.map((f,i) => <li key={'managed' + i}>{f} · мод лаунчера</li>)}
        {build.unavailable.map((f,i) => <li key={'missing' + i}>{f} · недоступен</li>)}
        {!build.files.length && !build.managed.length && !build.unavailable.length && <li>Без модов и ресурсов</li>}
      </ul>}
      {onOpen ? <button className="btn primary" type="button" disabled={build.unavailable.length > 0}
        onClick={(e) => { e.stopPropagation(); onOpen(build); }}><Download size={15} /> Скачать в лаунчер</button>
        : <small style={{ display: 'block' }}>Скачать можно в Windows-лаунчере.</small>}
    </div>
  );
}
