#!/usr/bin/env node
// The one app server a wave of engineers shares, so that sixty scripts that drive the app do not each start a
// dev server of their own (about a gigabyte each while it lives):
//
//   node scripts/shared-app.mjs [port]        (default 5175; keep it running while the wave runs)
//
// It serves the working tree as `npm run dev` does, with two differences: no hot reload is pushed to the pages
// (a page under a script must not reload because another engineer saved a file), while a file that changed is
// still served anew to the next page that loads it. It writes its address to tmp/.wave-app, where
// `startApp` of scripts/lib/harness.mjs looks; when it stops, the file goes and scripts start their own again.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const MARK = path.join(ROOT, 'tmp', '.wave-app')
const port = Number(process.argv[2]) || 5175

const server = await createServer({
  root: ROOT,
  configFile: path.join(ROOT, 'vite.config.ts'),
  cacheDir: path.join(ROOT, 'node_modules', '.vite-shared'),
  logLevel: 'error',
  clearScreen: false,
  server: { port, strictPort: true, host: '127.0.0.1', hmr: false },
})
await server.listen()
const url = `http://127.0.0.1:${port}/`
fs.mkdirSync(path.dirname(MARK), { recursive: true })
fs.writeFileSync(MARK, url)
console.log(`shared app server on ${url} (pid ${process.pid})`)

const stop = async () => {
  try {
    if (fs.existsSync(MARK) && fs.readFileSync(MARK, 'utf8') === url) fs.rmSync(MARK)
  } catch {
    // Scripts find the address dead and start their own.
  }
  await server.close()
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
