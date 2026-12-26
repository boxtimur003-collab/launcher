import {
  ChevronDown,
  House,
  Ghost,
  Info,
  LayoutGrid,
  Shirt,
  Settings as Cog,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { Avatar } from './Avatar';
import { OwnerName } from './OwnerName';
import { ProfileModal } from './ProfileModal';
import { useSocial } from '../social/SocialProvider';
import { useGroups } from '../social/GroupsProvider';
import { useVoice } from '../social/VoiceProvider';
import { assets, loaderIcon } from '../assets';
import { Dropdown } from './Dropdown';
import { InstanceMenu } from './InstanceMenu';
import { InstanceIcon } from './InstanceArtwork';
import { PlayButton } from './PlayButton';
import { useLauncher, type Page } from '../store';
import { LOADER_LABEL } from '../../shared/types';
import {useVpnGatePreviewOpen} from '../social/localVpnAccountBoundary';
import {canShowVpnReadiness} from '../../shared/vpnReadiness';

export function Sidebar(): JSX.Element {
  const L = useLauncher();
  const social = useSocial();
  const vpnGateOpen=useVpnGatePreviewOpen();
  const groupsUnread = useGroups();
  const voice = useVoice();
  const [profile, setProfile] = useState(false);
  const me = social.status === 'ready' ? social : null;
  const hidden = L.settings?.ownerHidden === true;
  const myPresence = hidden ? 'Скрыт' : 'В сети';
  const requests =
    social.friends.filter((f) => f.state === 'incoming').length +
    social.unread.size +
    voice.missed.length;
  const nav: { id: Page; label: string; icon: JSX.Element }[] = [
    { id: 'home', label: 'Главная', icon: <House size={22} /> },
    { id: 'library', label: 'Библиотека', icon: <LayoutGrid size={22} /> },
    {
      id: 'modrinth',
      label: 'Modrinth',
      icon: <img src={assets.iconModrinth} alt="" width={22} height={22} />,
    },
    { id: 'friends', label: 'Чаты', icon: <Users size={22} /> },
    { id: 'skin', label: 'Редактор скина', icon: <Shirt size={22} /> },
    { id: 'settings', label: 'Настройки', icon: <Cog size={22} /> },
    { id: 'about', label: 'О лаунчере', icon: <Info size={22} /> },
  ];
  if(canShowVpnReadiness(navigator.platform,vpnGateOpen,social.status==='ready'&&!!social.uid))nav.push({id:'vpn',label:'VPN',icon:<ShieldCheck size={22}/>});
  return (
    <aside className="sidebar">
      <nav aria-label="Разделы">
        {nav.map((n) => (
          <button
            key={n.id}
            className={`nav-item${L.page === n.id ? ' active' : ''}`}
            onClick={() => L.setPage(n.id)}
            aria-current={L.page === n.id ? 'page' : undefined}
          >
            {n.icon}
            <span>{n.label}</span>
            {n.id === 'friends' && requests + groupsUnread.unread.size + groupsUnread.invites.length > 0 && (
              <i className="nav-badge">
                {requests + groupsUnread.unread.size + groupsUnread.invites.length}
              </i>
            )}
          </button>
        ))}
      </nav>
      <div className="sidebar-foot">
        {me && (
          <button className="me-box" title="Мой профиль" onClick={() => setProfile(true)}>
            <Avatar uid={me.uid} name={me.name} size={38} online={!hidden} />
            <span className="me-text">
              <span className="me-name">
                <OwnerName uid={me.uid ?? ''} name={me.name} tag={false} />
              </span>
              <small className="muted me-status">
                {hidden && <Ghost size={13} aria-label="Скрытый режим" />} {myPresence}
              </small>
            </span>
            <Cog size={16} />
          </button>
        )}
        {profile && <ProfileModal onClose={() => setProfile(false)} />}
        <Dropdown
          className="instance-picker"
          label="Выбранный инстанс"
          trigger={
            <>
              {L.selected ? <InstanceIcon instance={L.selected} size={32}/> : <img src={loaderIcon.vanilla} alt="" width={32} height={32}/>}
              <span className="ip-text">
                {L.instances.length === 0 ? (
                  <em>Нет инстансов</em>
                ) : (
                  <>
                    <b>{L.selected?.name ?? '—'}</b>
                    <small>
                      {L.selected
                        ? `${LOADER_LABEL[L.selected.loader]} ${L.selected.mcVersion}`
                        : ''}
                    </small>
                  </>
                )}
              </span>
              <ChevronDown size={18} />
            </>
          }
        >
          {(close) => <InstanceMenu close={close} />}
        </Dropdown>
        {L.selected && <PlayButton className="btn primary side-play" />}
        <div className="online">
          <span className={`dot${L.online ? ' on' : ''}`} />
          {L.online ? 'В сети' : 'Нет сети'}
        </div>
      </div>
    </aside>
  );
}
