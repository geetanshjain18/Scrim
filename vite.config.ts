/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';

function cspPlugin(): Plugin {
  return {
    name: 'html-csp-plugin',
    transformIndexHtml(html, ctx) {
      // Inject strict CSP into html during build only so dev server websocket/inline styles work
      if (ctx.bundle) {
        const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; worker-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none';">`;
        return html.replace('<head>', `<head>\n    ${cspMeta}`);
      }
      return html;
    },
  };
}

export default defineConfig({
  base: './',
  build: {
    assetsInlineLimit: 0,
    rollupOptions: {
      // Landing page at the site root, workspace at /app.html
      input: {
        landing: 'index.html',
        app: 'app.html',
      },
    },
  },
  plugins: [cspPlugin()],
  worker: {
    format: 'es',
  },
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
});
