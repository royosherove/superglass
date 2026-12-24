import { existsSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, parseAst } from 'vite'
import type { Plugin } from 'vite'

/**
 * Builds the Node side of Superglass (`npm run build:server`) into dist-server/, as plain JavaScript that `node`
 * runs directly: `node dist-server/server.js`.
 *
 * Why a bundle: the sources under src/ import each other without file extensions and pull in assets the Vite
 * way (the label font, as `?inline`), which Node's own TypeScript support cannot follow. Packages from
 * node_modules stay external and are loaded by Node at run time.
 *
 * Entry points: the server, plus the CLI and the MCP server once their `main.ts` exists.
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const input: Record<string, string> = { server: path.join(root, 'server/main.ts') }
// The launcher of a turn in a folder is a script of its own: the server starts it with `node`, beside server.js.
input.startInFolder = path.join(root, 'server/agent/startInFolder.ts')
// So is the script of the thread in which the command line reads a model file: Node starts it beside cli.js.
input.modelReader = path.join(root, 'cli/modelReaderEntry.ts')
for (const name of ['cli', 'mcp']) {
  const entry = path.join(root, name, 'main.ts')
  if (existsSync(entry)) input[name] = entry
}

/** A place in a module's code where it asks for a module of the app's own late: `import('./x')`. */
interface LateImport {
  start: number
  end: number
  source: string
}

/** Every `import('./x')` with a relative name in a parsed module, wherever it stands. */
function lateImports(node: unknown, found: LateImport[] = []): LateImport[] {
  if (Array.isArray(node)) {
    for (const child of node) lateImports(child, found)
  } else if (node && typeof node === 'object') {
    const { type, source, start, end } = node as { type?: string; source?: { value?: unknown }; start: number; end: number }
    if (type === 'ImportExpression' && typeof source?.value === 'string' && source.value.startsWith('.')) found.push({ start, end, source: source.value })
    for (const child of Object.values(node)) lateImports(child, found)
  }
  return found
}

/**
 * A process of the Node side reads ALL of the app's own code when it starts: every `import('./x')` of the source
 * becomes a part read at the start, so this build writes no late chunk of its own. Why: `npm run build` empties
 * dist-server/ and names its chunks anew while a server and an agent's MCP session are still running from it, and a
 * process that asks for a chunk late then finds it gone ("Cannot find module …/contract-<hash>.js"). Packages
 * (`playwright-core`, `pptxgenjs`) stay late: no build renames them. The page's build
 * (../vite.config.ts) is not touched: there the late parts are the point. `node mcp/built.mjs` holds it.
 */
function ownPartsAtStart(): Plugin {
  return {
    name: 'arch3d-own-parts-at-start',
    // After every plugin of vite's own: `import.meta.glob` has become its `import('./x')` by then.
    enforce: 'post',
    transform(code, id) {
      if (id.includes('/node_modules/') || !code.includes('import(')) return null
      const late = lateImports(parseAst(code)).sort((a, b) => b.start - a.start)
      if (late.length === 0) return null
      let joined = code
      late.forEach(({ start, end, source }, index) => {
        // The imports stand at the module's foot (they are read first wherever they stand): no line of it moves.
        joined = `${joined.slice(0, start)}Promise.resolve(__atStart${index})${joined.slice(end)}\nimport * as __atStart${index} from ${JSON.stringify(source)}`
      })
      return { code: joined, map: null }
    },
  }
}

/** Where this build lands: dist-server/, or the folder `--outDir` names (a private build beside the shared one). */
let outDir = path.join(root, 'dist-server')

export default defineConfig({
  root,
  publicDir: false,
  plugins: [
    ownPartsAtStart(),
    {
      // The output is build output wherever it lands: it ignores itself, so git and the linter leave it alone.
      name: 'arch3d-ignore-output',
      configResolved(config) {
        outDir = path.resolve(config.root, config.build.outDir)
      },
      closeBundle() {
        writeFileSync(path.join(outDir, '.gitignore'), '*\n')
      },
    },
  ],
  build: {
    ssr: true,
    target: 'node22',
    outDir: 'dist-server',
    emptyOutDir: true,
    minify: false,
    sourcemap: true,
    rollupOptions: {
      input,
      // Everything lands directly in dist-server/, shared chunks included. With three entries most of the code
      // is in shared chunks, and code that finds its way from its own location (the server looks for the built
      // web app in `../dist`) must be one level below the root wherever the bundler puts it.
      output: { entryFileNames: '[name].js', chunkFileNames: '[name]-[hash].js' },
    },
  },
})
