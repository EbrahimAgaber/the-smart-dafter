import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register Workbox PWA Service Worker for full offline phone support
try {
  registerSW({
    immediate: true,
    onRegisteredSW(_swUrl, registration) {
      if (!registration) return;
      setInterval(() => {
        registration.update().catch(() => {});
      }, 15 * 60 * 1000);
    },
    onRegisterError(err) {
      console.warn('PWA SW registration error:', err);
    },
  });
} catch (err) {
  console.warn('PWA SW initialization skipped:', err);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

