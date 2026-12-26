import {useId} from 'react';
import {HEIGHT_GRID_COLORS,projectCachedHeightGrid} from '../../shared/terrainHeightGridDraft';

/** Dormant synthetic visual component. No production mount or runtime route.
 * It represents stored WORLD_SURFACE offsets only, not Minecraft blocks. */
export function TerrainHeightGridPreviewDraft({grid}:{grid:unknown}):JSX.Element{
 const id=useId(),p=projectCachedHeightGrid(grid);
 if(!p)return <p role="status" data-terrain-preview="invalid">Предпросмотр сохранённых высот недоступен. Данные не показаны.</p>;
 const range=p.minPositive===null?'Нет положительных значений':`Сохранённые смещения: ${p.minPositive}–${p.maxPositive}`;
 const description=`Синтетическая проекция кэша WORLD_SURFACE. Положительные значения: ${p.positive}; пустые столбцы: ${p.empty}; неизвестные: ${p.missing}. ${range}. Данные не подтверждают геометрию блоков.`;
 return <figure data-terrain-preview="cached-height-draft" style={{margin:0,maxWidth:720,color:'var(--text-primary,#e2e8f0)'}}>
  <figcaption style={{fontWeight:600,marginBottom:8}}>Предпросмотр сохранённых высот — не блоки и не 3D-мир Minecraft</figcaption>
  <svg xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby={id+'-title '+id+'-desc'} viewBox={`0 0 ${p.canvasWidth} ${p.canvasHeight}`} style={{width:'100%',height:'auto',display:'block',borderRadius:12}}>
   <title id={id+'-title'}>Предпросмотр сохранённых высот</title><desc id={id+'-desc'}>{description}</desc>
   <rect width={p.canvasWidth} height={p.canvasHeight} rx={12} fill="#111a27"/>
   <text x="14" y="23" fill="#eff5ff" fontFamily="DejaVu Sans,sans-serif" fontSize="13" fontWeight="600">Сохранённые высоты · WORLD_SURFACE</text>
   <text x="14" y="41" fill="#a8b7c8" fontFamily="DejaVu Sans,sans-serif" fontSize="11">Не блоки / не 3D-мир · относительный масштаб</text>
   {p.faces.map((f,i)=><polygon key={i} data-face-kind={f.kind} points={f.points} fill={f.fill} stroke={f.stroke} strokeWidth={f.kind==='missing'?0.55:0.4} strokeDasharray={f.kind==='missing'?'2 2':undefined}/>)}
   <g fontFamily="DejaVu Sans,sans-serif" fontSize="10" fill="#d5e0eb" aria-hidden="true">
    <rect x="14" y={p.canvasHeight-29} width="10" height="10" fill={HEIGHT_GRID_COLORS.gap} stroke={HEIGHT_GRID_COLORS.gapLine} strokeDasharray="2 2"/>
    <text x="28" y={p.canvasHeight-20}>Нет данных</text>
    <rect x="108" y={p.canvasHeight-29} width="10" height="10" fill={HEIGHT_GRID_COLORS.empty}/><text x="122" y={p.canvasHeight-20}>Пусто</text>
    {[HEIGHT_GRID_COLORS.low,HEIGHT_GRID_COLORS.mid,HEIGHT_GRID_COLORS.high,HEIGHT_GRID_COLORS.highest].map((c,i)=><rect key={c} x={183+i*9} y={p.canvasHeight-29} width="9" height="10" fill={c}/>)}
    <text x="223" y={p.canvasHeight-20}>Ниже → выше</text>
   </g>
  </svg>
  <p style={{fontSize:12,margin:'8px 0 0'}}>Сохранённых положительных значений: {p.positive} · Пусто: {p.empty} · Нет данных: {p.missing}. {range}. Ничего не дорисовано между неизвестными столбцами.</p>
 </figure>;
}
