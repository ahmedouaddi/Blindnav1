import { StrictMode } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

/**
 * If the app fails before React draws anything, the screen is just dark, and a
 * dark screen tells a blind user nothing. This writes a plain message into the
 * page instead, and speaks it, so a failure to start is something he can hear
 * and report rather than guess at.
 */
function reportStartupFailure(detail: string) {
  const root = document.getElementById('root');
  if (root) {
    root.innerHTML =
      '<div style="padding:24px;font-family:system-ui,sans-serif;color:#f1f3f5;background:#090C10;min-height:100vh">' +
      '<h1 style="font-size:20px;margin:0 0 12px">Blind Nav could not start</h1>' +
      '<p style="font-size:16px;line-height:1.5;margin:0 0 12px">' +
      'The app failed while starting up. Please close it and open it again. If this keeps happening, ' +
      'tell me what this screen says and I will fix it.</p>' +
      '<p style="font-size:12px;color:#adb5bd;word-break:break-word">' +
      detail.replace(/[<>&]/g, '') +
      '</p></div>';
  }
  try {
    if ('speechSynthesis' in window) {
      const utterance = new SpeechSynthesisUtterance(
        'Blind Nav could not start. Please close the app and open it again.'
      );
      window.speechSynthesis.speak(utterance);
    }
  } catch {
    // Speaking is best effort; the written message is the fallback.
  }
}

/**
 * Dress the phone's own chrome to match the app, instead of letting the status
 * bar and the navigation bar keep the system colours over a dark screen. This is
 * the plugin's job, not a CSS guess: on Android the WebView cannot colour them.
 */
async function dressNativeShell() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.setBackgroundColor({ color: '#090C10' });
  } catch {
    // An older shell without the plugin: the app still works, the bars are just
    // whatever Android chose.
  }
}

void dressNativeShell();

// A long press should not raise the browser's "open in new tab / save image"
// menu over the app.
document.addEventListener('contextmenu', (event) => {
  const target = event.target as HTMLElement | null;
  if (!target || !['INPUT', 'TEXTAREA'].includes(target.tagName)) {
    event.preventDefault();
  }
});

window.addEventListener('error', (event) => {
  if (document.getElementById('root')?.childElementCount === 0) {
    reportStartupFailure(String(event.message || 'Unknown error'));
  }
});

window.addEventListener('unhandledrejection', (event) => {
  if (document.getElementById('root')?.childElementCount === 0) {
    reportStartupFailure(String((event.reason && event.reason.message) || event.reason || 'Unknown error'));
  }
});

try {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
} catch (error) {
  reportStartupFailure(error instanceof Error ? error.message : String(error));
}
