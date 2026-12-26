import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { Providers } from './app/providers';
import { router } from './app/router';
import './index.css';

// Pages download as they are opened. After a new version goes live, a tab
// still running the old one asks for page files that are gone: load the new
// version instead, once, so a real outage doesn't reload over and over.
const RELOADED_KEY = 'luaw.reloadedForNewVersion';
window.addEventListener('vite:preloadError', (event) => {
  if (sessionStorage.getItem(RELOADED_KEY)) return;
  event.preventDefault();
  sessionStorage.setItem(RELOADED_KEY, '1');
  window.location.reload();
});
// Settled in: a later missing file is another new version, worth a reload.
setTimeout(() => sessionStorage.removeItem(RELOADED_KEY), 10_000);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </StrictMode>,
);
