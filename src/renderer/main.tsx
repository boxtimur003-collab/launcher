import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/app.css';
import './styles/telegram.css';
import { App } from './App';
import { LauncherProvider } from './store';
import { SocialProvider } from './social/SocialProvider';
import { GroupsProvider } from './social/GroupsProvider';
import { TurnProvider } from './social/TurnProvider';
import { TunnelProvider } from './social/TunnelProvider';
import { VoiceProvider } from './social/VoiceProvider';

createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <LauncherProvider>
      <SocialProvider>
        <TurnProvider>
          <GroupsProvider>
            <VoiceProvider>
              <TunnelProvider>
                <App />
              </TunnelProvider>
            </VoiceProvider>
          </GroupsProvider>
        </TurnProvider>
      </SocialProvider>
    </LauncherProvider>
  </React.StrictMode>,
);
