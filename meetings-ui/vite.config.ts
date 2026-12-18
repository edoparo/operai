import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { federation } from '@module-federation/vite'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// specs/20261104-meetings: meetings-ui — the Meetings tool's federated REMOTE (ADR 20260709-suite-frontend-module-federation),
// modelled on crm-ui/vite.config.ts. Four exposed modules:
//   `./App`           the access-gated tool, mounted at the shell's `/meetings/*`;
//   `./HostMeetings`  the panel a host app (the CRM deal page) embeds through the
//                     shell's `./extensions` (ADR 20261104-host-extension-federated-panel-through-the-shell);
//   `./RecorderDock`  the recorder widget of the shell's floating slot
//                     (ADR 20261110-shell-floating-slot-for-remote-widgets);
//   `./version`       ADR 20260803-suite-version-generated-file-federated-export, the About modal.
// The ungated `./MyMeetings` entry (`/my-meetings/*`) was retired on 2026-12-18: the shell
// redirects `/my-meetings/...` to the same path under `/meetings`.
// `requiredVersion` for every shared singleton is read from this package's own
// dependency ranges so the graph cannot drift.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf-8'))

// react / react-dom are pinned EXACTLY in package.json (the suite runs one React: a floating range
// resolved 19.3.1 here against the shell's 19.2.7 and crashed the shell); the federation
// `requiredVersion` stays the same caret range every other remote declares.
const caret = (version: string) => (/^\d/.test(version) ? `^${version}` : version)

// Build-time dev default only, overridable via env var (the shell's runtime
// remote resolution is separate, ADR 20260709-suite-frontend-module-federation): the shell dev server's pinned port.
const shellRemoteUrl = process.env['SHELL_REMOTE_URL'] ?? 'http://localhost:5173/remoteEntry.js'

// @operai/ui (operai-ui/, ADR 20261031-shared-ui-library-consumed-as-source) is NOT bundled by this remote: it is a Module
// Federation shared singleton the shell provides (ADR 20261114-operai-ui-shared-singleton-provided-by-the-shell), declared below with
// `import: false`. The `link:../operai-ui` devDependency exists only so the plugin can read the
// library's named exports at build time; a Vite alias would bypass the sharing. tsconfig `paths`
// still give the types.
// The library's rich-text entry, which needs TipTap: installed HERE and deduped, so the library's
// `@tiptap/*` imports resolve to this project's copy (operai-ui/README.md § Rich text).
const operaiUiRichText = fileURLToPath(new URL('../operai-ui/src/richText.ts', import.meta.url))
const TIPTAP_PACKAGES = [
  '@tiptap/core',
  '@tiptap/extension-list',
  '@tiptap/extensions',
  '@tiptap/pm',
  '@tiptap/react',
  '@tiptap/starter-kit',
]

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@operai\/ui\/rich-text$/, replacement: operaiUiRichText },
    ],
    dedupe: ['react', 'react-dom', ...TIPTAP_PACKAGES],
  },
  plugins: [
    react(),
    federation({
      name: 'meetings',
      filename: 'remoteEntry.js',
      // dts off: this remote's own build must work without a live shell dev
      // server; the shell's ambient shapes live in src/federation/remotes.d.ts.
      dts: false,
      exposes: {
        './App': './src/App.tsx',
        './HostMeetings': './src/host/HostMeetings.tsx',
        './RecorderDock': './src/dock/RecorderDock.tsx',
        './version': './src/version.ts',
      },
      remotes: {
        shell: {
          type: 'module',
          name: 'shell',
          entry: shellRemoteUrl,
          entryGlobalName: 'shell',
          shareScope: 'default',
        },
      },
      shared: {
        react: { singleton: true, requiredVersion: caret(pkg.dependencies.react) },
        'react-dom': { singleton: true, requiredVersion: caret(pkg.dependencies['react-dom']) },
        '@tanstack/react-router': {
          singleton: true,
          requiredVersion: pkg.dependencies['@tanstack/react-router'],
        },
        'better-auth': { singleton: true, requiredVersion: pkg.dependencies['better-auth'] },
        // ADR 20261114-operai-ui-shared-singleton-provided-by-the-shell: consumed from the shell, never bundled here (no fallback).
        '@operai/ui': { singleton: true, import: false, requiredVersion: false },
      },
    }),
  ],
  define: {
    // Consumed by src/version.ts's REMOTE_VERSION — this remote's own
    // version, exposed federated as `./version` (ADR 20260803-suite-version-generated-file-federated-export).
    __REMOTE_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    // Required by @module-federation/vite: federated chunks use top-level
    // await to resolve shared modules asynchronously at runtime.
    target: 'esnext',
    modulePreload: false,
  },
  server: {
    // Pinned local-dev port for meetings-ui as a remote (5180); the shell
    // (:5173) consumes its remoteEntry.js from here. cors lets the shell's
    // different dev origin fetch it; strictPort fails fast on a collision.
    port: 5180,
    strictPort: true,
    cors: true,
  },
  preview: {
    port: 5180,
    strictPort: true,
    cors: true,
  },
})
