import { Gate } from '../renderer/social/Gate';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { SocialProvider } from '../renderer/social/SocialProvider';
import { TurnProvider } from '../renderer/social/TurnProvider';
import { GroupsProvider } from '../renderer/social/GroupsProvider';
import { VoiceProvider } from '../renderer/social/VoiceProvider';
import { App } from './App';
import { MobileAppearanceProvider } from './Appearance';
import './mobile.css';

// общий код просит лаунчер показать окно; на телефоне такого окна нет
const nothing = (): Promise<void> => Promise.resolve();
Object.assign(window, { timor: { window: { attention: nothing, ring: nothing } } });

createRoot(document.getElementById('root') as HTMLElement).render(
  <Gate>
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
