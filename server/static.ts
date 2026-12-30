import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { pageMarkNames } from '../src/api/wire.mjs'
import type { PageMark } from '../src/api/wire.mjs'
import { NAME } from '../src/name.mjs'
import { POLICY_HEADERS } from './pagePolicy'
import { UPDATING_HEADERS, UPDATING_PAGE } from './updatingPage'

/**
 * Serves the built web app (the `dist/` folder) so that one address gives people the app and agents the API.
 * Any path that is not a file falls back to `index.html`, which is how `/?doc=<id>` opens a workspace diagram.
 *
 * The page is marked on its way out (`SERVER_MARK`), which is how the app knows there is a
 * server behind it without having to ask: on plain static hosting it then makes no request at all. A second
 * mark says what this server has that an older one has not (`EXTENSIONS_MARK`), and a third (`PACKS_MARK`).
 * Each mark is laid once for every technical word that is read, so that an app that was built earlier finds
 * the one it knows.
 *
 * Every page and every file goes out with the page's policy (pagePolicy.ts).
 */

/** A mark as the page carries it: one `meta` for each word, today's first. */
const markOf = (mark: PageMark): string => pageMarkNames(mark).map((name) => `<meta name="${name}" content="1">`).join('')

/** Read by src/remote/sync.ts. */
export const SERVER_MARK = markOf('server')
/**
 * Read by src/extend/workspace.ts: this server keeps a shelf of extensions (`/api/extensions`), so the app may
 * ask it. Under a server that is older than the app the mark is not there, and the app asks nothing.
 */
const EXTENSIONS_MARK = markOf('extensions')

/**
 * Read by whatever of the app shows packs: this server reads the workspace's folder `packs/` (`/api/packs`).
 * Under a server that is older than the app the mark is not there, and the app asks nothing.
 */
const PACKS_MARK = markOf('packs')

const MARKS = `${SERVER_MARK}${EXTENSIONS_MARK}${PACKS_MARK}`

function marked(html: string): string {
  const head = /<head[^>]*>/i.exec(html)
  return head ? `${html.slice(0, head.index + head[0].length)}${MARKS}${html.slice(head.index + head[0].length)}` : `${MARKS}${html}`
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
}

const NOT_BUILT = `<!doctype html>
<meta charset="utf-8">
<title>${NAME.display}</title>
<body style="font: 15px/1.5 system-ui, sans-serif; max-width: 34rem; margin: 4rem auto; padding: 0 1rem">
<h1 style="font-size: 1.25rem">The ${NAME.display} web app has not been built yet</h1>
<p>Run <code>npm run build</code> in the ${NAME.display} folder, then reload this page.</p>
<p>The API is already available under <a href="/api/health"><code>/api</code></a>.</p>
</body>
`

async function fileAt(file: string): Promise<{ size: number } | null> {
  try {
    const info = await stat(file)
    return info.isFile() ? { size: info.size } : null
  } catch {
    return null
  }
}

/** True when the folder holds a built app. */
export async function hasApp(root: string): Promise<boolean> {
  return (await fileAt(path.join(root, 'index.html'))) !== null
}

/** `updating`: the files of the app are being replaced. Its page is not handed out then: it may stand there before the files that it asks for do. */
export async function serveStatic(req: IncomingMessage, res: ServerResponse, root: string, pathname: string, updating = false): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' }).end('Method not allowed\n')
    return
  }
  let relative: string
  try {
    relative = decodeURIComponent(pathname)
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Bad request\n')
    return
  }
  // Resolved against the root and checked to still be inside it: "../" must not climb out of the app folder.
  const wanted = path.resolve(root, `.${path.posix.normalize(`/${relative.replace(/\\/g, '/')}`)}`)
  const inside = wanted === root || wanted.startsWith(root + path.sep)
  let file = inside ? wanted : path.join(root, 'index.html')
  let found = inside && wanted !== root ? await fileAt(file) : null
  if (!found) {
    // A missing asset is a 404; anything else is a page of the app.
    if (inside && path.extname(wanted) !== '' && path.extname(wanted) !== '.html') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found\n')
      return
    }
    file = path.join(root, 'index.html')
    found = await fileAt(file)
  }
  const isPage = TYPES[path.extname(file).toLowerCase()] === TYPES['.html']
  if (!found || (updating && isPage)) {
    res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...(updating ? UPDATING_HEADERS : {}), ...POLICY_HEADERS }).end(req.method === 'HEAD' ? undefined : updating ? UPDATING_PAGE : NOT_BUILT)
    return
  }
  const type = TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
  // A page is known by its type, not by the spelling of its path: a file system that ignores case finds
  // `index.html` under `/INDEX.HTML` too, and that answer is the page as much as the one at `/`.
  if (isPage) {
    const page = Buffer.from(marked(await readFile(file, 'utf8')), 'utf8')
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': page.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', ...POLICY_HEADERS })
    res.end(req.method === 'HEAD' ? undefined : page)
    return
  }
  const hashed = path.relative(root, file).split(path.sep)[0] === 'assets'
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': found.size,
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    // A worker that is fetched by its address answers to the policy its own file came with, not to the page's.
    ...POLICY_HEADERS,
  })
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  await new Promise<void>((resolve) => {
    const stream = createReadStream(file)
    stream.on('error', () => {
      res.destroy()
      resolve()
    })
    stream.on('end', resolve)
    res.on('close', () => {
      stream.destroy()
      resolve()
    })
    stream.pipe(res)
  })
}
