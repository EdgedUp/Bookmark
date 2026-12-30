import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import './index.css';
import { applyPcbTheme } from './utils/themeSync';
import { installWebGpuDeviceTracker } from './utils/gpuRecovery';
import { installWebGlShaderWarmupGuard } from './utils/shaderWarmupGuard';
import { PerfProfiler } from './utils/renderPerf';

installWebGpuDeviceTracker();
installWebGlShaderWarmupGuard();
applyPcbTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary label="PCB 3D Viewer" variant="root">
      <PerfProfiler id="App">
        <App />
      </PerfProfiler>
    </ErrorBoundary>
  </StrictMode>,
);
