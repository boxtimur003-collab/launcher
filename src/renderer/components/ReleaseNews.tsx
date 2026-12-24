import '../styles/release-news.css';
import { useEffect,useState } from 'react';
import { ArrowRight,History,Newspaper,Search } from 'lucide-react';
import { APP_VERSION,BUILD_REPO,NEWS_URL } from '../../shared/config';
import { dedupeNews,majorNews,releaseChannelLabel,releaseNewsDate,releaseNewsUrl,type ReleaseNews,type ReleaseNewsFeed } from '../../shared/releaseNews';
import { HISTORY_REPO,HISTORY_CHECKED_AT,HISTORY_COMPLETE,PUBLISHED_HISTORY } from '../../shared/releaseNewsHistory';
import { Modal } from './ui';

const open=(url:string)=>{if(url)void window.timor.system.openExternal(url);};
const bundled=():ReleaseNewsFeed|null=>BUILD_REPO===HISTORY_REPO?{entries:dedupeNews([...PUBLISHED_HISTORY]),checkedAt:HISTORY_CHECKED_AT,source:'bundled',complete:HISTORY_COMPLETE}:null;
export function useReleaseNews():ReleaseNewsFeed|null{
  const [feed,setFeed]=useState<ReleaseNewsFeed|null>(bundled);
  useEffect(()=>{
    let active=true;
    const unavailable:ReleaseNewsFeed=bundled()??{entries:[],checkedAt:null,source:'offline'};
    if(!window.timor.updates.news){setFeed(unavailable);return;}
    void window.timor.updates.news().then(result=>{if(active)setFeed(result);},()=>{if(active)setFeed(unavailable);});
    return()=>{active=false;};
  },[]);
  return feed;
}
function label(release:ReleaseNews):string{
  return release.channel==='windows'&&release.version===APP_VERSION?'Установлено · Windows':releaseChannelLabel(release);
}
export function ReleaseArchiveContent({entries,query='',newestFirst=false,compact=false}:{entries:ReleaseNews[];query?:string;newestFirst?:boolean;compact?:boolean}):JSX.Element{
  const ordered=[...entries].sort((a,b)=>Date.parse(a.publishedAt)-Date.parse(b.publishedAt)||a.version.localeCompare(b.version,'en',{numeric:true}));
  const numbered=ordered.map((release,index)=>({release,index}));
  if(newestFirst)numbered.reverse();
  const normalized=query.trim().toLocaleLowerCase('ru');
  const filtered=numbered.filter(({release})=>!normalized||[release.version,releaseChannelLabel(release),...release.notes].join(' ').toLocaleLowerCase('ru').includes(normalized));
  return <ol className={compact?'release-list release-list-compact':'release-list'}>
    {filtered.map(({release,index})=><li key={release.tag} value={index+1}>
      {!compact&&<span className="release-index" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>}
      <div className="release-row-main">
        <div className="release-row-head"><b>{release.title}</b><span className="release-badge">{label(release)}</span>{release.major&&!compact&&<small>Крупное обновление</small>}</div>
        <time dateTime={release.publishedAt}>{releaseNewsDate(release.publishedAt)}</time>
        <p>{release.notes[0]==='Описание не сохранилось'&&compact?'Техническое обновление':release.notes[0]??(compact?'Техническое обновление':'Описание не сохранилось')}</p>
      </div>
      {BUILD_REPO&&<button className="icon-btn" aria-label={`Открыть выпуск ${release.version}`} onClick={()=>open(releaseNewsUrl(BUILD_REPO,release.tag))}><ArrowRight size={16}/></button>}
    </li>)}
    {!filtered.length&&<li className="release-no-match">Ничего не найдено.</li>}
  </ol>;
}
export function ReleaseArchive({feed,close}:{feed:ReleaseNewsFeed|null;close():void}):JSX.Element{
  const [query,setQuery]=useState('');
  const [newest,setNewest]=useState(false);
  return <Modal title="Все обновления" onClose={close} wide footer={<>
    {NEWS_URL&&<button className="btn" onClick={()=>open(NEWS_URL)}>На GitHub <ArrowRight size={15}/></button>}
    <button className="btn primary" onClick={close}>Готово</button>
  </>}>
    <p className="muted small">{feed?.entries.length??0} опубликованных выпусков{feed?.complete?' · с первого релиза':' · сохранённая история'}. Версии и даты взяты из GitHub Releases.</p>
    <div className="release-archive-controls">
      <label className="release-search"><Search size={16}/><input aria-label="Поиск обновлений" placeholder="Версия или изменение" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <button className="btn" onClick={()=>setNewest(x=>!x)}>{newest?'Сначала новые':'Сначала ранние'}</button>
    </div>
    <ReleaseArchiveContent entries={feed?.entries??[]} query={query} newestFirst={newest}/>
  </Modal>;
}
export function ReleaseNewsView({feed,onArchive}:{feed:ReleaseNewsFeed|null;onArchive():void}):JSX.Element{
  const latest=majorNews(feed?.entries??[]);
  const cached=feed&&feed.source!=='live'&&feed.source!=='unavailable';
  return (
    <section className="card release-news" aria-labelledby="release-news-title">
      <div className="card-head">
        <h2 id="release-news-title"><Newspaper size={19} aria-hidden="true"/> Новости</h2>
        <button className="link" onClick={onArchive}>Все обновления <ArrowRight size={14}/></button>
      </div>
      {latest?<article className="release-featured">
        <div className="release-meta">
          <span className="release-badge">Крупное обновление</span>
          <span>{label(latest)}</span>
        </div>
        <h3>{latest.title}</h3>
        <time dateTime={latest.publishedAt}>{releaseNewsDate(latest.publishedAt)}</time>
        {latest.notes.length?<ul>{latest.notes.map((note,index)=><li key={index}>{note}</li>)}</ul>:
          <p>Описание выпуска доступно на GitHub.</p>}
        {BUILD_REPO&&<button className="btn release-details" onClick={()=>open(releaseNewsUrl(BUILD_REPO,latest.tag))}>
          Что изменилось <ArrowRight size={15}/>
        </button>}
      </article>:<div className="release-empty" role="status">
        <span className="release-badge">Windows EXE</span>
        <h3>Ваша версия: {APP_VERSION}</h3>
        <p>{!feed?'Загружаем опубликованные новости…':feed.source==='offline'?'Нет связи с лентой релизов. Новости появятся при подключении.':'Подтверждённые крупные обновления пока не найдены.'}</p>
      </div>}
      {cached&&latest&&<small className="release-cache" role="status">Сохранённые новости{feed?.checkedAt? ` · ${releaseNewsDate(new Date(feed.checkedAt).toISOString())}`:''}</small>}
      {Boolean(feed?.entries.length)&&<button className="release-archive-link" onClick={onArchive}>
        <History size={16}/> <span>История версий</span><small>{feed!.entries.length}</small><ArrowRight size={15}/>
      </button>}
    </section>
  );
}
export function ReleaseNewsCard():JSX.Element{
  const feed=useReleaseNews();
  const [archive,setArchive]=useState(false);
  return <><ReleaseNewsView feed={feed} onArchive={()=>setArchive(true)}/>{archive&&<ReleaseArchive feed={feed} close={()=>setArchive(false)}/>}</>;
}
