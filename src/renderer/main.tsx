import { watchVisualFeatures } from './social/visualFeatures';
import { Gate } from './social/Gate';
import {installLocalVpnAccountBoundary} from './social/localVpnAccountBoundary';
import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/app.css';
import './styles/telegram.css';
import './styles/styles.css';
import './styles/calls.css';
import './styles/chat-composer.css';
import './styles/theme-scenes.css';
import './styles/theme-scenes-desktop.css';
import { applyThemeScene, loadThemeScene } from './themeScene';
import './styles/overlay-surfaces.css';
import './styles/attachment-fit.css';
import '../../web/assets/holiday-garland.css';
import '../../web/assets/setting-switch.css';
import '../../web/assets/setting-row-icons.css';
import { mountHolidayGarland } from '../../web/assets/holiday-garland.mjs';
import { App } from './App';
import { mountAmbientActivity } from './ambientPerformance';
import { LauncherProvider } from './store';
import { SocialProvider } from './social/SocialProvider';
import { GroupsProvider } from './social/GroupsProvider';
import { TurnProvider } from './social/TurnProvider';
import { OwnerProvider } from './social/OwnerProvider';
import { StatsProvider } from './social/StatsProvider';
import { TunnelProvider } from './social/TunnelProvider';
import { VoiceProvider } from './social/VoiceProvider';

installLocalVpnAccountBoundary();
applyThemeScene(loadThemeScene());
mountAmbientActivity(window, document);

createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <LauncherProvider>
      <Gate>
        <SocialProvider>
          <TurnProvider>
            <GroupsProvider>
              <VoiceProvider>
                <TunnelProvider>
                  <OwnerProvider>
                    <StatsProvider>
                      <App />
                    </StatsProvider>
                  </OwnerProvider>
                </TunnelProvider>
              </VoiceProvider>
            </GroupsProvider>
          </TurnProvider>
        </SocialProvider>
      </Gate>
    </LauncherProvider>
  </React.StrictMode>,
);

document.documentElement.dataset.motion = localStorage.getItem('timor.motion') === 'off' ? 'off' : 'on';

watchVisualFeatures();
mountHolidayGarland('desktop');
