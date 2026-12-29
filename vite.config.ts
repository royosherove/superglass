import { existsSync, readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import net from 'node:net'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { variableValue, variableWritten } from './src/api/variables.mjs'
import { artworkAndPacksAsOneTable, isArtworkFile } from './src/packs/artworkTable.ts'
import { isCarriedWithoutSpaces, withoutSpaces } from './src/packs/carried.ts'

// Automation (docs/api.md): where `npm run serve` listens, so that `npm run dev` can be used next to it.
const LOCAL_SERVER = { host: '127.0.0.1', port: 4317 }

/** True when the local Superglass server is listening. A quick knock on its port, so the dev proxy can stay quiet. */
function arch3dServerIsUp(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(LOCAL_SERVER.port, LOCAL_SERVER.host)
    const answer = (up: boolean) => {
      socket.destroy()
      resolve(up)
    }
    socket.setTimeout(300, () => answer(false))
    socket.once('connect', () => answer(true))
    socket.once('error', () => answer(false))
  })
}

/**
 * The worker that counts a run with many lucks (src/factory/lucks) needs the engine, and every way into the engine
 * passes the model, which imports the shapes' artwork: the artwork files named in src/packs/artworkTable.ts glob pictures eagerly as their
 * module loads. A worker's build is one file, so it would hold even the pictures that the page fetches only when
 * one is asked for. The engine never asks for a picture, so in the WORKER's build alone those globs read as empty
 * and the worker's file is 0.3 MB in place of 2.1 MB. The page's build and the tests are untouched. A new module
 * under src/art that globs pictures is named there; if a glob of a named file is ever written otherwise, the build
 * stops here rather than ship the artwork twice.
 */
function workerWithoutArtwork(): Plugin {
  return {
    name: 'arch3d-worker-without-artwork',
    enforce: 'pre',
    transform(code, id) {
      const file = id.split('?')[0]
      if (!isArtworkFile(file)) return null
      const cut = code.replace(/import\.meta\.glob\(\s*'[^']*\.(svg|json)'[^)]*\)/g, (found) => (/\.svg'|index\.json'/.test(found) ? '({})' : found))
      if (cut === code) this.error(`${file}: no glob of pictures was found to leave out of the worker's build (see workerWithoutArtwork in vite.config.ts)`)
      return { code: cut, map: null }
    },
  }
}

/**
 * A pack that comes with the app is compiled in as the text of its files (src/packs/shipped.ts), and that text is
 * written for a person: a property a line, indented. A build carries each such file without the line breaks and
 * spaces between its words, in the page and in the worker, so that the first download does not pay for them. The
 * dev server and the tests read every file as it is written.
 */
function packsWithoutSpaces(): Plugin {
  return {
    name: 'arch3d-packs-without-spaces',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      return isCarriedWithoutSpaces(id) ? `export default ${JSON.stringify(withoutSpaces(readFileSync(id.slice(0, -'?raw'.length), 'utf8')))}` : null
    },
  }
}

/**
 * The repository's own tmp/ as the dev server's watcher is told to leave it alone. tmp/ is scratch and is not in
 * the repository; while a wave of engineers runs, its clean checkouts live there, some hundred thousand files, and
 * a dev server that watches them takes a third of the machine's file watchers: three such servers at once left
 * none for anybody (24 November: "ENOSPC: System limit for number of file watchers reached" in the server's
 * tests of a run that had nothing to do with them). Only this folder: a checkout that itself lies under a
 * folder called tmp is watched as always.
 */
const SCRATCH = fileURLToPath(new URL('./tmp', import.meta.url)).replace(/[$^*+?()[\]]/g, '\\$&') + '/**'

/** The version of the app as package.json writes it: the page says it beside its name (src/ui/chrome/appVersion.ts). */
const APP_VERSION: string = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version

// https://vite.dev/config/
export default defineConfig({
  // A test run alone takes the artwork and the files of the packs as one table: the runner sets VITEST before it reads this file.
  plugins: [react(), packsWithoutSpaces(), ...(process.env.VITEST ? [artworkAndPacksAsOneTable()] : [])],
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  worker: { plugins: () => [workerWithoutArtwork(), packsWithoutSpaces()] },
  // Lets several dev servers run side by side without sharing a dependency cache (see scripts/lib/harness.mjs).
  cacheDir: variableValue(process.env, 'VITE_CACHE') ?? 'node_modules/.vite',
  server: {
    host: '127.0.0.1',
    watch: { ignored: [SCRATCH] },
    // Automation: /api goes to the local Superglass server. While that server is not running nothing is proxied:
    // the app's one "are you there?" call gets an empty answer (no error in the browser console or in this
    // terminal), anything else under /api a plain 404, and the app behaves exactly as it does without a server.
    proxy: {
      '/api': {
        target: `http://${LOCAL_SERVER.host}:${LOCAL_SERVER.port}`,
        bypass: async (req, res) => {
          if (await arch3dServerIsUp()) return undefined
          if (res && req.url?.split('?')[0] === '/api/health') res.writeHead(204).end()
          return false
        },
      },
    },
  },
  // The exporters load these on first use. Pre-bundling them up front keeps the dev server from re-optimising
  // mid-session, which would make the first export fail with "Outdated Optimize Dep" until a reload.
  optimizeDeps: {
    include: [
      'gifenc',
      'mediabunny',
      'pptxgenjs',
      'jspdf',
      'svg2pdf.js/dist/svg2pdf.es.min.js',
      'three/examples/jsm/exporters/GLTFExporter.js',
      'three/examples/jsm/utils/BufferGeometryUtils.js',
    ],
  },
  build: { chunkSizeWarningLimit: 2500 },
  test: {
    environment: 'node',
    // No test asks npm's registry for a newer version.
    env: { [variableWritten('NO_UPDATE_CHECK')]: '1' },
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // A test has two minutes, not five seconds: the bound is there for a test that hangs, and a slow machine is
    // no finding. The heaviest test that sets no bound of its own takes 9 s on a usual runner of the host's
    // check and took 30 s on a slow one (17 December; a heavier one timed out there and has a bound of its own
    // since); two minutes are four times that.
    testTimeout: 120_000,
    hookTimeout: 30_000,
    ...sharedMachine(),
  },
})

/**
 * While a wave of engineers shares this machine (whoever leads it keeps the file tmp/.wave while one runs; tmp/
 * is not in the repository), a test run takes two workers (one for every twelve cores on a machine larger than
 * the laptop this was found on), not one for every core, and gives a test longer: seventy runs at once would
 * otherwise start a thousand processes and time each other out. With no such file, nothing is set and a run is
 * as fast as the machine allows.
 */
export function sharedMachine(): { maxWorkers?: number; testTimeout?: number; hookTimeout?: number; globalSetup?: string[] } {
  if (!existsSync(new URL('./tmp/.wave', import.meta.url))) return {}
  // A run also waits its turn: a few runs at a time on the whole machine (scripts/lib/slots.mjs).
  return { maxWorkers: Math.max(2, Math.floor(availableParallelism() / 12)), testTimeout: 30_000, hookTimeout: 30_000, globalSetup: [fileURLToPath(new URL('./scripts/lib/slot-tests.mjs', import.meta.url))] }
}
