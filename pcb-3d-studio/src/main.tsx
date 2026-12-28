import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { applyPcbTheme } from './utils/themeSync';
import { installPixelRatioCap } from './utils/pixelRatioCap';

// Before the viewer element connects: caps its drawing buffer at 1.5x DPR.
installPixelRatioCap();
applyPcbTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
