import * as fs from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { ADDS_SAYS } from '../../src/extend/packs/addsSaid'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { NOT_ADDED_FIRST, checkedFirst, firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { startStandIn } from '../outsideStandIn'
import type { StandIn } from '../outsideStandIn'
import { smallFile, SVG } from './testing/laid'

/**
 * What `POST /api/pack-install`, which the window that installs packs asks, says of the views and rules of a pack:
 * that each is in the pack and not added. Where no pack was named with them, neither answer says that the install adds or changes one, which
 * `superglass pack install` says of its own second question. The trade of these rows is a print shop.
 */

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})

const [END] = fileEndsRead('extension')
const PROOFS: Record<string, unknown> = { ...firings('x-sheets-proofed', 'Sheets proofed'), about: 'What each press printed in a run.' }
const READ: Record<string, unknown> = { ...checkedFirst('x-sheet-read'), name: 'Sheet read first', about: 'A sheet should be read before the whole run is printed.' }
const PRESS = {
  [PACK_FILE]: smallFile('Print shop', 'icons', 'extensions'),
  icons: { 'press.svg': SVG },
  extensions: Object.fromEntries([PROOFS, READ].map((member) => [`${String(member.id)}${END}`, JSON.stringify(member)])),
}
/** The words by which an install says that it adds or changes a view or a rule. */
const ADDS = [ADDS_SAYS.add, ADDS_SAYS.change, 'One yes', 'Added "', 'Changed "', '"added"']

let root: string
let server: RunningServer
let standIn: StandIn

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'print-shop-window-'))
  const [appDir, dir, home, temporary] = ['app', 'workspace', 'home', 'temporary'].map((name) => path.join(root, name))
  for (const folder of [appDir, dir, home, temporary]) fs.mkdirSync(folder)
  vi.stubEnv('HOME', home)
  vi.stubEnv('TMPDIR', temporary)
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  server = await startServer({ dir, port: 0, appDir })
  standIn = await startStandIn()
  outside.parts = standIn.parts
  const zip = Buffer.from(await (await repositoryZip({ sets: { press: PRESS } })).arrayBuffer())
  standIn.answerWith((_asked, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' })
    response.end(zip)
  })
})

afterAll(async () => {
  await server.close()
  await standIn.close()
  vi.unstubAllEnvs()
  fs.rmSync(root, { recursive: true, force: true })
})

/** What the page of the app sends, and the text that it is answered. */
function post(body: Record<string, unknown>): Promise<string> {
  const { hostname, port, host, origin } = new URL(server.url)
  const headers = { Host: host, Origin: origin, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }
  return new Promise((resolve, reject) => {
    const sent = request({ hostname, port, path: '/api/pack-install', method: 'POST', headers, agent: false }, (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        text += chunk
      })
      response.on('end', () => resolve(text))
    })
    sent.on('error', reject)
    sent.end(JSON.stringify(body))
  })
}

it('says of each view and rule that it is not added, and where they were not asked for neither answer says that the install adds or changes one', async () => {
  const shown = await post({ address: 'octo/cloth/sets@main' })
  const { word, packs } = JSON.parse(shown) as { word: string; packs: { id: string; does: string; extensions: { id: string; says: string }[] }[] }
  expect(packs.map(({ id, does, extensions }) => [id, does, extensions.map((member) => [member.id, member.says.startsWith(NOT_ADDED_FIRST)])])).toEqual([['press', 'install', [['x-sheet-read', true], ['x-sheets-proofed', true]]]])
  const written = await post({ word, write: [{ id: 'press', does: 'install' }] })
  expect((JSON.parse(written) as { installed: string[] }).installed).toEqual(['press'])
  for (const answer of [shown, written]) for (const words of ADDS) expect(answer).not.toContain(words.startsWith('"') ? words : JSON.stringify(words).slice(1, -1))
})
