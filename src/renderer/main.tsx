import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/app.css';
import { App } from './App';
import { LauncherProvider } from './store';
import { SocialProvider } from './social/SocialProvider';

createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <LauncherProvider>
      <SocialProvider>
        <App />
      </SocialProvider>
    </LauncherProvider>
  </React.StrictMode>,
);
