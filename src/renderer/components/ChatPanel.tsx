import { useEffect, useRef, useState } from 'react';
import { MoreVertical, Phone, Trash2, Users, Package, UserRound, Copy, Globe } from 'lucide-react';
import { useLauncher } from '../store';
import { activityLabel, activityOnline, useActivityClock } from '../social/activityClock';
import { useSocial } from '../social/SocialProvider';
import { useVoice } from '../social/VoiceProvider';
import { describePlaying, joinTarget } from '../../shared/activity';
import { ChatContextMenu, menuPoint, type MenuPoint } from './ChatContextMenu';
import { ChatConfirm } from './ChatConfirm';
import { ForwardMessageDialog } from './ForwardMessageDialog';
import { animateChatRemoval } from './chatExit';
import { useWorldInvites } from '../social/TunnelProvider';
import { canAskToOpen } from '../../shared/invite';
import { JoinModal } from './JoinModal';
import { FriendProfile } from './FriendProfile';
import { useProfile } from '../social/profiles';
import { socialError } from '../social/errors';
import type { ChatMessage, Friendship } from '../social/model';
import { Avatar } from './Avatar';
import { OwnerName } from './OwnerName';
import { ChatScroll } from './ChatScroll';
import { ChatInput, MessageRow, dayLabel } from './chatBits';
import { previewText } from './media';
import { BuildShareDialog, ImportBuildDialog } from './BuildShareDialog';
import type { BuildManifest } from '../../shared/buildManifest';

export function ChatPanel({ friend }: { friend: Friendship }): JSX.Element {
  const L = useLauncher();
  const { grantFor, chooseRequest, requestAvailable, desktopEligible } = useWorldInvites();
  const S = useSocial();
  const V = useVoice();
  const [menu,setMenu]=useState<MenuPoint|null>(null);
  const [confirm,setConfirm]=useState(false);
  const [sharing,setSharing]=useState(false);
  const [forward,setForward]=useState<ChatMessage|null>(null);
  const {askToOpen,asked}=useWorldInvites();
  const ask=()=>void askToOpen(friend).then(()=>L.toast('success','Предложение открыть мир отправлено.')).catch(e=>L.toast('error',socialError(e)));
  const [joining, setJoining] = useState(false);
  const [joinSession,setJoinSession]=useState<string|undefined>(undefined);
  const [importBuild, setImportBuild] = useState<BuildManifest | null>(null);
  const [card, setCard] = useState(false);
  const profileAnchor = useRef<HTMLButtonElement>(null);
  const [shown, setShown] = useState(40);
  const [compose, setCompose] = useState<{ kind: 'reply' | 'edit'; msg: ChatMessage } | null>(null);
  const [fill, setFill] = useState({ text: '', n: 0 });
  useEffect(() => {
    setShown(40);
    setCompose(null);
    setCard(false);
  }, [friend.id]);
  const visible = S.messages.slice(-shown);
  const p = S.presence[friend.otherUid];
  const activeClock=useActivityClock();
  const activeAt=S.lastActive[friend.otherUid];
  const about = useProfile(friend.otherUid).about;

  // новый чат — вниз; новое сообщение — вниз, только если читали самый низ
  const last = S.messages[S.messages.length - 1];

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !card && !document.querySelector('[aria-modal=true]')) S.setActiveChat(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [S, card]);

  const send = async (value: string): Promise<void> => {
    const c = compose;
    try {
      if (c?.kind === 'edit') {
        setCompose(null);
        if (value.trim() !== c.msg.text) await S.editMessage(friend, c.msg.id, value);
        return;
      }
      setCompose(null);
      const quote = c
        ? {
            id: c.msg.id,
            name: c.msg.from === friend.otherUid ? friend.name : 'Вы',
            text: previewText(c.msg.text).slice(0, 200),
          }
        : undefined;
      await S.send(friend, value, quote);
    } catch (e) {
      L.toast('error', socialError(e));
      throw e;
    }
  };

  const jump = (id: string): void => {
    const el = document.getElementById(`m-${id}`);
    if (!el) return;
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.add('flash');
    window.setTimeout(() => el.classList.remove('flash'), 1200);
  };

  const remove = (m: ChatMessage): Promise<void> => S.deleteMessage(friend,m.id);

  let prevDay = '';
  let prevFrom = '';
  return (
    <section className="chat card tg-chat-panel" aria-label={`Чат с ${friend.name}`}>
      <header className="chat-head tg-chat-head">
        <button type="button" className="grow" ref={profileAnchor} aria-label="Открыть профиль друга" aria-expanded={card} aria-haspopup="dialog" onClick={() => setCard(v => !v)}
          style={{ display: 'flex', alignItems: 'center', textAlign: 'left', gap: 10, padding: 0, border: 0, background: 'transparent', color: 'inherit', minWidth: 0 }}>
          <Avatar uid={friend.otherUid} name={friend.name} size={42} online={activityOnline(activeAt,activeClock,Boolean(p),S.diagnosticsEnabled)} />
          <div className="grow chat-title">
            <OwnerName uid={friend.otherUid} name={friend.name} />
            <small className={S.peerTyping ? 'chat-typing-status' : p ? 'tg-status on' : 'muted'} aria-live="polite">
              {S.peerTyping ? 'печатает…' : p?.state === 'playing' ? describePlaying(p) : activityLabel(activeAt,activeClock,Boolean(p),S.diagnosticsEnabled)}
              {about && !S.peerTyping ? ` · ${about}` : ''}
            </small>
          </div>
        </button>
        {p && joinTarget(p) && (p.where!=='lan'||grantFor(friend.otherUid)) && (
          <button className="btn primary tg-join" onClick={() => {setJoinSession(grantFor(friend.otherUid));setJoining(true);}}>
            <Users size={15} /> Присоединиться
          </button>
        )}
        {canAskToOpen(p)&&desktopEligible.has(friend.otherUid)&&<button className="btn tg-join" disabled={asked.has(friend.otherUid)} onClick={ask}><Globe size={15}/>{asked.has(friend.otherUid)?'Предложение отправлено':'Открыть мир?'}</button>}
        <button className="icon-btn" title="Отправить сборку" aria-label="Отправить сборку" disabled={!L.instances.length} onClick={()=>setSharing(true)}><Package size={18}/></button>
        <button
          className="icon-btn call-start"
          title={
            p ? 'Позвонить' : 'Позвонить: друг не в сети, звонок останется у него в пропущенных'
          }
          disabled={V.joining || Boolean(V.calling)}
          onClick={() => void V.call(friend)}
        >
          <Phone size={17} />
        </button>
        <button type="button" className="icon-btn" aria-label="Меню чата" aria-haspopup="menu" onClick={e=>setMenu(menuPoint(e))}><MoreVertical size={17}/></button>
      </header>
      {menu&&<ChatContextMenu point={menu} label="Чат" onClose={()=>setMenu(null)} actions={[
        {label:'Открыть профиль',icon:<UserRound size={16}/>,run:()=>setCard(true)},
        {label:'Позвонить',icon:<Phone size={16}/>,disabled:V.joining||Boolean(V.calling),run:()=>void V.call(friend)},
        {label:'Отправить сборку',icon:<Package size={16}/>,disabled:!L.instances.length,run:()=>setSharing(true)},
        {label:'Копировать ник',icon:<Copy size={16}/>,run:()=>void navigator.clipboard.writeText(friend.name).catch(()=>undefined)},
        {label:'Удалить из друзей',icon:<Trash2 size={16}/>,danger:true,run:()=>setConfirm(true)}
      ]}/>}
      {confirm&&<ChatConfirm title="Удалить из друзей?" description={friend.name+' больше не будет в списке друзей.'} onCancel={()=>setConfirm(false)} onConfirm={()=>{setConfirm(false);void animateChatRemoval(document.getElementById('friend-'+friend.id),()=>S.remove(friend)).catch(e=>L.toast('error',socialError(e)))}}/>}
      {sharing&&<BuildShareDialog recipientId={friend.id} close={()=>setSharing(false)}/>}
      {forward&&<ForwardMessageDialog text={forward.text} build={forward.build} sourceId={friend.id} close={()=>setForward(null)}/>}
      {card && (
        <FriendProfile
          friend={friend}
          presence={p}
          anchor={profileAnchor}
          onClose={() => setCard(false)}
          onJoin={() => {
            setCard(false);
            setJoinSession(grantFor(friend.otherUid));
            setJoining(true);
          }}
        />
      )}
      {importBuild && <ImportBuildDialog build={importBuild} close={() => setImportBuild(null)} />}
      {joining && p && <JoinModal friend={friend} presence={p} expectedSession={joinSession} onClose={() => setJoining(false)} />}

      <ChatScroll
        className="chat-list"
        chatKey={friend.id}
        newest={last?.id}
        mine={last !== undefined && last.from === S.uid}
        onTop={S.messages.length > shown ? () => setShown((n) => n + 40) : undefined}
      >
        {S.messagesLoading && (
          <div className="chat-skel">
            {[70, 45, 80, 55, 65].map((w, i) => (
              <i key={i} className={i % 2 ? 'mine' : ''} style={{ width: `${w}%` }} />
            ))}
          </div>
        )}
        {!S.messagesLoading && S.messages.length === 0 && (
          <p className="muted chat-empty">Сообщений пока нет. Напишите первым.</p>
        )}
        {visible.map((m) => {
          const day = dayLabel(m.at);
          const newDay = day !== prevDay;
          prevDay = day;
          const head = newDay || prevFrom !== m.from;
          prevFrom = m.from;
          const mine = m.from === S.uid;
          return (
            <MessageRow
              key={m.id}
              mine={mine}
              uid={m.from}
              name={friend.name}
              text={m.text}
              build={m.build}
              worldInvite={m.worldInvite}
              onOpenRequest={!mine && m.text==='Предлагаю открыть мир для сети.' && requestAvailable(friend.otherUid) ? ()=>chooseRequest(friend.otherUid) : undefined}
              onOpenWorldInvite={!mine && m.worldInvite && grantFor(friend.otherUid)===m.worldInvite.session && p?.where==='lan' ? ()=>{setJoinSession(m.worldInvite!.session);setJoining(true);} : undefined}
              onOpenBuild={setImportBuild}
              at={m.at}
              pending={m.pending}
              head={head}
              day={newDay ? day : undefined}
              onDelete={mine ? () => remove(m) : undefined}
              id={m.id}
              peerRead={S.peerRead}
              me={S.uid ?? undefined}
              reply={m.reply}
              edited={m.edited}
              reactions={m.reactions}
              onForward={S.friends.some(f=>f.state==='friend'&&f.id!==friend.id)?()=>setForward(m):undefined}
              onReply={() => setCompose({ kind: 'reply', msg: m })}
              onEdit={
                mine
                  ? () => {
                      setCompose({ kind: 'edit', msg: m });
                      setFill((f) => ({ text: m.text, n: f.n + 1 }));
                    }
                  : undefined
              }
              onReact={(e) => void S.react(friend, m, e).catch((err) => L.toast('error', socialError(err)))}
              onJump={jump}
            />
          );
        })}
      </ChatScroll>

      <ChatInput
        key={friend.id}
        attachmentScope={{type:'dm',chatId:friend.id}}
        placeholder="Написать сообщение…"
        autoFocus
        onSend={send}
        draftKey={friend.id}
        onTyping={S.typing}
        prefill={fill}
        banner={
          compose
            ? {
                kind: compose.kind,
                title:
                  compose.kind === 'edit'
                    ? 'Изменить сообщение'
                    : `Ответ: ${compose.msg.from === friend.otherUid ? friend.name : 'Вы'}`,
                text: previewText(compose.msg.text),
              }
            : undefined
        }
        onCancelBanner={() => {
          if (compose?.kind === 'edit') setFill((f) => ({ text: '', n: f.n + 1 }));
          setCompose(null);
        }}
      />
    </section>
  );
}
