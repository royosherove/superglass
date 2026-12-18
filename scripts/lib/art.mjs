// Loads the app's own artwork code (TypeScript) into Node through Vite, so scripts check and draw artwork with
// exactly the parser and relief builder the app uses.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

/**
 * Returns { parse, relief, svg, painted, defaults, check, flatten, freehandArt, outline, close }: the art modules, the
 * concept catalogue, the app's own check of an icon set (src/art/check.ts: the one check a built-in folder and
 * an added set pass, with the rules a picture is held to, `SET_RULES`), and what draws a picture again by hand
 * (src/art/freehandArt.ts with the pen of src/freehand/outline.ts). Call close() when done.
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
  const painted = await server.ssrLoadModule('/src/art/painted.ts')
  const defaults = await server.ssrLoadModule('/src/model/defaults.ts')
  const check = await server.ssrLoadModule('/src/art/check.ts')
  const flatten = await server.ssrLoadModule('/src/art/flatten.ts')
  const freehandArt = await server.ssrLoadModule('/src/art/freehandArt.ts')
  const outline = await server.ssrLoadModule('/src/freehand/outline.ts')
  return { parse, relief, svg, painted, defaults, check, flatten, freehandArt, outline, close: () => server.close() }
}
