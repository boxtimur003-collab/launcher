import {installAndroidVpnAccountBoundary} from '../renderer/social/androidVpnAccountBoundary';
import { watchVisualFeatures } from '../renderer/social/visualFeatures';
import { Gate } from '../renderer/social/Gate';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { SocialProvider } from '../renderer/social/SocialProvider';
import { TurnProvider } from '../renderer/social/TurnProvider';
import { GroupsProvider } from '../renderer/social/GroupsProvider';
import { VoiceProvider } from '../renderer/social/VoiceProvider';
import { Splash } from './Splash';
import { syncLauncherIcon } from './launcherIcon';
import { App } from './App';
import { MobileAppearanceProvider } from './AppearancePanel';
import '../renderer/styles/tokens.css';
import '../renderer/styles/styles.css';
import './mobile.css';
import '../renderer/styles/chat-composer.css';
import './chatMenu.css';
import '../renderer/styles/theme-scenes.css';
import '../renderer/styles/overlay-surfaces.css';
import '../renderer/styles/attachment-fit.css';
import '../../web/assets/holiday-garland.css';
import '../../web/assets/setting-switch.css';
import '../../web/assets/setting-row-icons.css';
import { mountHolidayGarland } from '../../web/assets/holiday-garland.mjs';
import { applyMobileAppearance, loadMobileAppearance } from './appearance';
installAndroidVpnAccountBoundary();
applyMobileAppearance(loadMobileAppearance());
void syncLauncherIcon();

// общий код просит лаунчер показать окно; на телефоне такого окна нет
const nothing = (): Promise<void> => Promise.resolve();
Object.assign(window, { timor: { window: { attention: nothing, ring: nothing } } });

createRoot(document.getElementById('root') as HTMLElement).render(
  <Gate initialLoading={<Splash ready={false} />}>
    <SocialProvider>
      <TurnProvider>
        <GroupsProvider>
          <VoiceProvider>
            <MobileAppearanceProvider><App /></MobileAppearanceProvider>
          </VoiceProvider>
        </GroupsProvider>
      </TurnProvider>
    </SocialProvider>
  </Gate>,
);

watchVisualFeatures();
mountHolidayGarland('mobile');
