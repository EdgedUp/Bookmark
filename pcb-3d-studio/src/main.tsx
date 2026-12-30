import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { applyPcbTheme } from './utils/themeSync';
import { installWebGpuDeviceTracker } from './utils/gpuRecovery';

installWebGpuDeviceTracker();
applyPcbTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
