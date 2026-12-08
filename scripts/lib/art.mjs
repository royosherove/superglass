// Loads the app's own artwork code (TypeScript) into Node through Vite, so scripts check and draw artwork with
// exactly the parser and relief builder the app uses.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/**
 * Returns { parse, relief, svg, defaults, check, close }: the art modules, the concept catalogue and the app's
 * own check of an icon set (src/art/check.ts: the one check a built-in folder and an added set pass, with the
 * rules a picture is held to, `SET_RULES`). Call close() when done.
 */
export async function loadArt() {
  const server = await createServer({
    root: ROOT,
    configFile: path.join(ROOT, 'vite.config.ts'),
    logLevel: 'error',
    server: { middlewareMode: true, hmr: false, watch: null },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true, include: [] },
  })
  const parse = await server.ssrLoadModule('/src/art/parse.ts')
  const relief = await server.ssrLoadModule('/src/art/relief.ts')
  const svg = await server.ssrLoadModule('/src/art/svg.ts')
  const defaults = await server.ssrLoadModule('/src/model/defaults.ts')
  const check = await server.ssrLoadModule('/src/art/check.ts')
  return { parse, relief, svg, defaults, check, close: () => server.close() }
}
