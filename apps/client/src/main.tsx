import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import 'leaflet/dist/leaflet.css';
import '@fontsource-variable/inter';
import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-500.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import './lib/i18n';
import './index.css';
import App from './App';
import { initOta } from './lib/ota';

void initOta();

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 15_000, retry: 1, refetchOnWindowFocus: false } } });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>,
);

// Hide the logo splash once the app has painted (kept visible for at least ~700ms so it doesn't flash).
const splash = document.getElementById('splash');
if (splash) {
  const shown = performance.now();
  const hide = () => { splash.classList.add('hide'); setTimeout(() => splash.remove(), 600); };
  requestAnimationFrame(() => setTimeout(hide, Math.max(0, 700 - shown)));
}
