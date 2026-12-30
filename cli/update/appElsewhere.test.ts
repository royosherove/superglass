import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo, Server } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { runningAt } from '../../src/api/runningAt.mjs'
import type { Health } from '../client'
import { appElsewhere } from './appElsewhere'

/** Finding an app of this copy by the logs of the servers in the background. The servers are stand-ins on this computer that answer the health alone. */

let folder: string
const open: Server[] = []
beforeAll(() => {
  folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'app-elsewhere-')))
})
afterAll(async () => {
  await Promise.all(open.map((server) => new Promise((closed) => server.close(closed))))
  await rm(folder, { recursive: true, force: true })
})

/** An app whose health says of which files it runs; answers its address and what it was asked. */
async function app(built: string): Promise<{ url: string; asked: string[] }> {
  const asked: string[] = []
  const server = createServer((req, res) => {
    asked.push(`${req.method} ${req.url}`)
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, name: 'arch3d', api: 1, workspace: '/srv/bakery', built, pid: 77 }))
  })
  open.push(server)
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening))
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, asked }
}

const mine = ({ built }: Health): boolean => built === 'mine'
let made = 0
/** A temporary folder with these logs in it. */
function logs(texts: Record<string, string>): string {
  const place = path.join(folder, String((made += 1)))
  mkdirSync(place)
  for (const [name, text] of Object.entries(texts)) writeFileSync(path.join(place, name), text)
  return place
}
const NOBODY = 'http://127.0.0.1:1'

describe('an app of this copy on another port', () => {
  it('is found by the log that it was started with, beside logs of apps that are gone and of another copy', async () => {
    const [here, other] = [await app('mine'), await app('another')]
    const place = logs({
      'superglass-serve-1000.log': `Superglass 1.0.0\n${runningAt(here.url)}\n  Workspace  /srv/bakery\n`,
      'superglass-serve-3000.log': runningAt(NOBODY),
      'superglass-serve-2000.log': runningAt(other.url),
      'superglass-serve-4000.log': 'The port is taken.',
    })
    const found = await appElsewhere(mine, place)
    expect([found?.client.url, found?.health.pid]).toEqual([here.url, 77])
    expect(here.asked).toEqual(['GET /api/health'])
  })

  it('is asked once, however many logs name it', async () => {
    const here = await app('mine')
    const place = logs({ 'superglass-serve-1.log': runningAt(here.url), 'superglass-serve-2.log': runningAt(here.url) })
    expect((await appElsewhere(mine, place))?.client.url).toBe(here.url)
    expect(here.asked).toHaveLength(1)
  })

  it('is not looked for by a file of another name, by a link, in the lines after the first ones, or at an address of another computer', async () => {
    const here = await app('mine')
    const place = logs({
      'notes.log': runningAt(here.url),
      'superglass-serve-5.log': `${'x'.repeat(5000)}\n${runningAt(here.url)}`,
      'superglass-serve-6.log': runningAt('http://203.0.113.7:4317'),
      'superglass-serve-7.log': runningAt('http://['),
      'superglass-serve-9.log': runningAt('file:///srv/bakery'),
    })
    symlinkSync(path.join(place, 'notes.log'), path.join(place, 'superglass-serve-8.log'))
    expect(await appElsewhere(mine, place)).toBeNull()
    expect(here.asked).toEqual([])
  })

  it('is found behind a hundred newer names that are no log of this user', async () => {
    const here = await app('mine')
    const place = logs({ 'superglass-serve-1.log': runningAt(here.url) })
    for (let at = 1000; at < 1100; at += 1) symlinkSync(path.join(place, 'nothing'), path.join(place, `superglass-serve-${at}.log`))
    expect((await appElsewhere(mine, place))?.client.url).toBe(here.url)
  })

  it('is none where there is no such folder', async () => {
    expect(await appElsewhere(mine, path.join(folder, 'none'))).toBeNull()
  })
})
