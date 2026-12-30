import { Component, lazy, Suspense, type ReactNode } from 'react';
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
import { SettingsPage } from './pages/Settings';
import { CallPublisher } from './components/CallOverlay';
import { Friends } from './pages/Friends';
import { IncomingCall } from './components/IncomingCall';
import { DeviceDiagnostics } from './components/DeviceDiagnostics';
import { VoiceDock } from './components/VoiceDock';
import { useVoice } from './social/VoiceProvider';
import { useLauncher } from './store';

// Heavy optional views load on first navigation only. Keep the shell, chat,
// calls, settings and assistant lifecycle eager; no background prefetch.
const Library = lazy(() => import('./pages/Library').then(m => ({ default: m.Library })));
const Modrinth = lazy(() => import('./pages/Modrinth').then(m => ({ default: m.Modrinth })));
const SkinEditor = lazy(() => import('./pages/SkinEditor').then(m => ({ default: m.SkinEditor })));
const About = lazy(() => import('./pages/About').then(m => ({ default: m.About })));

class OptionalPageBoundary extends Component<{ children: ReactNode; onHome: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true }; }
  render(): ReactNode {
    if (this.state.failed) return <div className="card" role="alert"><p>Не удалось открыть раздел. Перезапустите лаунчер и попробуйте снова.</p><button className="btn" onClick={this.props.onHome}>На главную</button></div>;
    return this.props.children;
  }
}

export function App(): JSX.Element {
  const L = useLauncher();
  const V = useVoice();
  const S=useSocial();
  const assistantBoundaryReady=useAssistantAccountBoundaryReady();
  return (
    <div className={`app${V.room ? ' has-dock' : ''}`}>
      <Titlebar />
      <UpdateBanner />
      <div className="body">
        <Sidebar />
        <main className="main">
          <CallPublisher />
          {L.page === 'home' && <Home />}
          {(L.page === 'friends' || L.page === 'groups') && <Friends />}
          
          {L.page === 'settings' && <SettingsPage />}
          {(['library', 'modrinth', 'about', 'skin'] as const).some(page => L.page === page) && (
            <OptionalPageBoundary key={L.page} onHome={() => L.setPage('home')}>
              <Suspense fallback={<div className="card muted" role="status" aria-live="polite">Открываем раздел…</div>}>
                {L.page === 'library' && <Library />}
                {L.page === 'modrinth' && <Modrinth />}
                {L.page === 'about' && <About />}
                {L.page === 'skin' && <SkinEditor />}
              </Suspense>
            </OptionalPageBoundary>
          )}
        </main>
      </div>
      <ProgressDock />
      {assistantBoundaryReady&&S.status==='ready'&&S.uid&&<LocalAssistantDock accountKey={S.uid}/>}
      <VoiceDock />
      <IncomingCall />
      <DeviceDiagnostics hideActivity={L.settings?.ownerHidden === true} />
      {L.modal === 'nickname' && <Modal title="Выберите игровой ник" onClose={() => L.setModal(null)}><p className="muted">У вас не установлен ник Minecraft. Установите себе ник, затем нажмите «Играть».</p><MinecraftNickPicker onDone={() => L.setModal(null)}/></Modal>}
      {L.modal === 'create' && <CreateInstanceModal />}
      {L.modal === 'prism' && <PrismModal />}
      {L.modal === 'mrpack' && L.mrpackPreview && <MrpackModal />}
      {L.modal === 'launchers' && <LauncherImportModal />}
      {L.detailsId && <InstanceModal key={L.detailsId} />}
      <CrashModal />
    </div>
  );
}
