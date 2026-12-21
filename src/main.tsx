import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { createRoot } from 'react-dom/client';
import App from './App';

async function start() {
  try {
    await document.fonts.ready;
  } catch {
    /* fonts will still render with fallbacks */
  }
  createRoot(document.getElementById('root')!).render(<App />);
}

void start();
