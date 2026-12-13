import { existsSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { defineConfig } from '@playwright/test'
import { variableDefault, variableSet, variableValue } from './src/api/variables.mjs'

// No browser case, and no server that this config starts, asks npm's registry for a newer version.
variableDefault(process.env, 'NO_UPDATE_CHECK', '1')

const port = Number(variableValue(process.env, 'E2E_PORT') ?? 5199)
// The ANGLE backend that draws WebGL in headless Chromium: "metal", what a Mac has, unless SUPERGLASS_ANGLE names
// another. Linux has no Metal, so with nothing set Chromium draws in software there (SwiftShader), which is all a
// machine without a graphics card can do. On a Linux machine WITH one, SUPERGLASS_ANGLE=gl-egl draws on the card
// (`node scripts/probe-browser.mjs` prints the renderer each backend gives on the machine it runs on).
const renderer = variableSet(process.env, 'ANGLE')
const angle = renderer?.value || 'metal'
if (!/^[a-z0-9-]+$/.test(angle)) throw new Error(`${renderer?.setAs} is "${angle}": name an ANGLE backend, such as metal, gl-egl or vulkan.`)
// While a wave of engineers shares the machine (tmp/.wave, see `sharedMachine` in vite.config.ts) the suite takes
// two browsers at a time (one for every twelve cores on a larger machine), not one for every other core, and a
// run of it waits its turn (scripts/lib/slots.mjs).
const shared = existsSync(new URL('./tmp/.wave', import.meta.url))
// Meanwhile the server also pushes no hot reload, as scripts/shared-app.mjs: a page under a test must not run the
// app's entry a second time because a neighbour saved a file (a changed file is still served anew to the next page
// that loads it). Vite's command line has no switch for that, hence the one line of its API.
// That server ends by itself after two hours: a runner that is cut off by a time bound leaves it behind, and on a
// shared machine nobody may end another's process.
const serve = shared
  ? `node --input-type=module -e "import { createServer } from 'vite'; await (await createServer({ server: { port: ${port}, strictPort: true, hmr: false } })).listen(); setTimeout(() => process.exit(0), 7200000).unref()"`
  : `npx vite --port ${port} --strictPort`

// Where Chromium draws in software (Linux with no SUPERGLASS_ANGLE: there is no Metal there) a drawing takes a tenth of a
// second and more, and more again beside the pass's other browsers: a wait of five seconds and a test of ninety do not
// hold there, so every wait's bound and every test's time are said by what draws. On a card nothing changes, and no
// test is skipped.
const software = process.platform === 'linux' && !renderer?.value

export default defineConfig({
  testDir: 'e2e',
  ...(shared ? { workers: Math.max(2, Math.floor(availableParallelism() / 12)), globalSetup: './scripts/lib/slot-e2e.mjs' } : {}),
  timeout: software ? 240_000 : 90_000,
  expect: { timeout: software ? 20_000 : 5_000 },
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1600, height: 1000 },
    acceptDownloads: true,
    launchOptions: {
      // Hardware WebGL in headless Chromium (Metal via ANGLE on macOS; SUPERGLASS_ANGLE names another backend).
      args: [`--use-angle=${angle}`, '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars'],
    },
  },
  webServer: {
    command: serve,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
})
