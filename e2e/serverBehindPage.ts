import { test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { createServer as createFront, request } from 'node:http'
import type { AddressInfo } from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { servedByTheServer } from './helpers.ts'

/*
 * A SERVER OF THE APP BEHIND THE PAGE UNDER TEST, for the browser cases that need a workspace: over a folder of its
 * own, on a free port of 127.0.0.1, and never with agents. The page and the server stand behind one address, as they
 * do where the server hands the page out.
 *
 * Two steps, so that a case can make its drawings between them: `appServer` once a file, whose `start` gives each case
 * a server; then `behindOneAddress`, which the page is opened at.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url))

/** What this kit uses of a running server; a spec adds what it reads of the workspace. */
export interface RunningServer {
  url: string
  close: () => Promise<void>
}

export interface AppServer<Running extends RunningServer> {
  /** A server over a workspace in this folder, which is made. `watch`: whether it sees a file that another program changes. */
  start: (folder: string, options?: { watch?: boolean }) => Promise<Running>
  close: () => Promise<void>
}

/** The app's own server (server/app.ts), loaded through Vite as the repository's scripts load the app's modules: for `beforeAll`. */
export async function appServer<Running extends RunningServer>(): Promise<AppServer<Running>> {
  const vite = await createServer({ root: ROOT, configFile: path.join(ROOT, 'vite.config.ts'), cacheDir: test.info().outputPath('vite'), logLevel: 'error', server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } })
  const { startServer } = (await vite.ssrLoadModule('/server/app.ts')) as { startServer: (options: Record<string, unknown>) => Promise<Running> }
  return {
    start: async (folder, { watch = false } = {}) => {
      await mkdir(folder, { recursive: true })
      // Not for a spec to choose: a server that is not told so looks for the agents of the machine it runs on.
      return startServer({ dir: folder, port: 0, host: '127.0.0.1', watch, agents: false })
    },
    close: () => vite.close(),
  }
}

/** One address for a server and the page under test, and how both are closed. */
export interface Behind {
  /** With no slash at its end. */
  address: string
  close: () => Promise<void>
}

/** Puts a server and the page under test (`pages`) behind one address: what is asked under /api goes to the server, everything else to the page. */
export async function behindOneAddress(page: Page, running: RunningServer, pages: string): Promise<Behind> {
  const front = createFront((asks, answers) => {
    const to = new URL(asks.url ?? '/', asks.url?.startsWith('/api/') ? running.url : pages)
    // Each of the two hears its own name, as from a page of its own.
    const headers = { ...asks.headers, host: to.host, ...(asks.headers.origin === undefined ? {} : { origin: to.origin }) }
    const onward = request(to, { method: asks.method, headers }, (heard) => {
      answers.writeHead(heard.statusCode ?? 502, heard.headers)
      heard.pipe(answers)
    })
    onward.on('error', () => answers.destroy())
    asks.pipe(onward)
  })
  await new Promise<void>((resolve) => front.listen(0, '127.0.0.1', resolve))
  await servedByTheServer(page)
  return {
    address: `http://127.0.0.1:${(front.address() as AddressInfo).port}`,
    // The address first, then the server: no request of the page meets a server that is gone.
    close: async () => {
      front.closeAllConnections()
      await new Promise((resolve) => front.close(resolve))
      await running.close()
    },
  }
}
