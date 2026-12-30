import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { applyPcbTheme } from './utils/themeSync';
import { installWebGpuDeviceTracker } from './utils/gpuRecovery';
import { PerfProfiler } from './utils/renderPerf';

installWebGpuDeviceTracker();
applyPcbTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <PerfProfiler id="App">
      <App />
    </PerfProfiler>
  </StrictMode>,
);
