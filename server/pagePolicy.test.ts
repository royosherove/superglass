import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { POLICY_HEADERS } from './pagePolicy'
import { SERVER_MARK, serveStatic } from './static'

const POLICY = POLICY_HEADERS['Content-Security-Policy']

describe("the page's policy", () => {
  it('lets the page load from and call its own address and what it holds, open a WebSocket anywhere, have no base element, post no form, and be framed by its own address alone', () => {
    expect(POLICY).toBe(
      "default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src 'self' data: blob: ws: wss:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
    )
  })

  it('names no host, and no scheme that fetches from one', () => {
    expect(POLICY).not.toMatch(/https?:|\*|\./)
  })

  it('says who may frame the page a second time, for a browser that reads the older header alone', () => {
    expect(POLICY_HEADERS['X-Frame-Options']).toBe('SAMEORIGIN')
  })
})

describe('the built app', () => {
  const PAGE = '<!doctype html><html><head><title>Superglass test app</title></head><body></body></html>'
  const sent = (response: Response) => ({ policy: response.headers.get('content-security-policy'), frames: response.headers.get('x-frame-options') })
  const WHOLE = { policy: POLICY, frames: 'SAMEORIGIN' }
  let folder: string
  let base: string
  let notBuilt: string
  const closing: (() => Promise<void>)[] = []

  async function serve(root: string): Promise<string> {
    const server = createServer((req, res) => void serveStatic(req, res, root, new URL(req.url ?? '/', 'http://app').pathname))
    await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
    closing.push(() => new Promise((closed) => server.close(() => closed())))
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  }

  beforeAll(async () => {
    folder = await mkdtemp(path.join(tmpdir(), 'arch3d-page-'))
    const root = path.join(folder, 'built')
    await mkdir(path.join(root, 'assets'), { recursive: true })
    await writeFile(path.join(root, 'index.html'), PAGE)
    // A file system that ignores case finds index.html under this name too; where case counts it is a second file of the same text.
    await writeFile(path.join(root, 'INDEX.HTML'), PAGE)
    await writeFile(path.join(root, 'assets', 'app.js'), 'console.info("app")')
    await mkdir(path.join(folder, 'empty'))
    base = await serve(root)
    notBuilt = await serve(path.join(folder, 'empty'))
  })

  afterAll(async () => {
    await Promise.all(closing.map((close) => close()))
    await rm(folder, { recursive: true, force: true })
  })

  it('sends the policy with the page, at every address of the app', async () => {
    for (const address of ['/', '/?doc=agent-flow', '/some/page']) {
      expect(sent(await fetch(base + address)), address).toEqual(WHOLE)
    }
  })

  it("sends the policy and the server's marks with the page under another spelling of its file", async () => {
    const response = await fetch(`${base}/INDEX.HTML`)
    expect({ ...sent(response), marked: (await response.text()).includes(SERVER_MARK) }).toEqual({ ...WHOLE, marked: true })
  })

  it('sends the same policy with a file of the app, so that a worker fetched by its address is held to it too', async () => {
    const response = await fetch(`${base}/assets/app.js`)
    expect({ status: response.status, ...sent(response) }).toEqual({ status: 200, ...WHOLE })
  })

  it('sends the policy with the page that says the app has not been built', async () => {
    const response = await fetch(`${notBuilt}/`)
    expect({ status: response.status, ...sent(response) }).toEqual({ status: 503, ...WHOLE })
  })
})
