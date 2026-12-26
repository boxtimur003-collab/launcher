import { OwnGuidanceProvider } from './components/OwnGuidance';
import {useAssistantAccountBoundaryReady} from './social/localAssistantAccountBoundary';
import {LocalAssistantDock} from './components/LocalAssistantDock';
import {useSocial} from './social/SocialProvider';
import { UpdateBanner } from './components/UpdateBanner';
import { Titlebar } from './components/Titlebar';
import { Sidebar } from './components/Sidebar';
import { ProgressDock } from './components/ProgressDock';
import { CreateInstanceModal } from './components/CreateInstanceModal';
import { MinecraftNickPicker } from './components/NickMenu';
import { Modal } from './components/ui';
import { PrismModal } from './components/PrismModal';
import { MrpackModal } from './components/MrpackModal';
import { LauncherImportModal } from './components/LauncherImportModal';
import { InstanceModal } from './components/InstanceModal';
import { CrashModal } from './components/CrashModal';
import { Home } from './pages/Home';
import { Library } from './pages/Library';
import { Modrinth } from './pages/Modrinth';
import { SettingsPage } from './pages/Settings';
import { SkinEditor } from './pages/SkinEditor';
import { CallPublisher } from './components/CallOverlay';
import { About } from './pages/About';
import { Friends } from './pages/Friends';
import { IncomingCall } from './components/IncomingCall';
import { DeviceDiagnostics } from './components/DeviceDiagnostics';
import { VoiceDock } from './components/VoiceDock';
import { useVoice } from './social/VoiceProvider';
import { useLauncher } from './store';
import {VpnReadiness} from './pages/VpnReadiness';
import {useVpnGatePreviewOpen} from './social/localVpnAccountBoundary';
import {canShowVpnReadiness} from '../shared/vpnReadiness';

export function App(): JSX.Element {
  const L = useLauncher();
  const V = useVoice();
  const S=useSocial();
  const assistantBoundaryReady=useAssistantAccountBoundaryReady();
  const vpnGateOpen=useVpnGatePreviewOpen();
  const vpnVisible=canShowVpnReadiness(navigator.platform,vpnGateOpen,S.status==='ready'&&!!S.uid);
  return (
    <OwnGuidanceProvider><div className={`app${V.room ? ' has-dock' : ''}`}>
      <Titlebar />
      <UpdateBanner />
      <div className="body">
        <Sidebar />
        <main className="main">
          <CallPublisher />
          {L.page === 'home' && <Home />}
          {L.page === 'library' && <Library />}
          {L.page === 'modrinth' && <Modrinth />}
          {(L.page === 'friends' || L.page === 'groups') && <Friends />}
          
          {L.page === 'settings' && <SettingsPage />}
          {(L.page === 'about'||L.page==='vpn'&&!vpnVisible) && <About />}
          {L.page==='vpn'&&vpnVisible&&<VpnReadiness />}
          {L.page === 'skin' && <SkinEditor />}
        </main>
      </div>
      <ProgressDock />
      {assistantBoundaryReady&&S.status==='ready'&&S.uid&&<LocalAssistantDock accountKey={S.uid}/>}
      <VoiceDock />
      <IncomingCall />
      <DeviceDiagnostics />
      {L.modal === 'nickname' && <Modal title="Выберите игровой ник" onClose={() => L.setModal(null)}><p className="muted">У вас не установлен ник Minecraft. Установите себе ник, затем нажмите «Играть».</p><MinecraftNickPicker onDone={() => L.setModal(null)}/></Modal>}
      {L.modal === 'create' && <CreateInstanceModal />}
      {L.modal === 'prism' && <PrismModal />}
      {L.modal === 'mrpack' && L.mrpackPreview && <MrpackModal />}
      {L.modal === 'launchers' && <LauncherImportModal />}
      {L.detailsId && <InstanceModal key={L.detailsId} />}
      <CrashModal />
    </div></OwnGuidanceProvider>
  );
}
