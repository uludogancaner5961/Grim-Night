import '@fontsource/cinzel/500.css';
import '@fontsource/cinzel/700.css';
import '@fontsource/cinzel/900.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/jetbrains-mono/500.css';
import './styles/main.css';
import { Renderer } from './core/Renderer.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('gl');
const renderer = new Renderer(canvas);

if (params.get('preview')) {
  const { runPreview } = await import('./debug/preview.js');
  runPreview(renderer, params).catch((e) => {
    console.error(e);
    document.title = 'PREVIEW_ERROR ' + e.message;
  });
} else {
  const { App } = await import('./core/App.js');
  const app = new App(renderer, params);
  window.__grim = app;
  app.boot();
}
