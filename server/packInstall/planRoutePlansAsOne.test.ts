import * as fs from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXIT } from '../../cli/errors'
import type { Io } from '../../cli/io'
import { run } from '../../cli/run'
import { EXTENSION_LIMITS } from '../../src/extend/format'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { PLAN_SAYS } from '../../src/extend/packs/planMembers'
import { IN_WORKSPACE_FIRST, NOTHING_KEPT, firings } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { ExtensionShelf } from '../extensions'
import { startStandIn } from '../outsideStandIn'
import type { StandIn } from '../outsideStandIn'
import { PACKS_FOLDER } from '../packs'
import { EXTENSIONS_FOLDER } from '../shelfFiles'
import { SVG, smallFile } from './testing/laid'

/**
 * `POST /api/pack-install` of several packs that bring views: the first answer plans them as one install, as
 * `superglass pack install --json` does. A real server on a free port, a throwaway workspace and a stand-in for
 * the internet in GitHub's place (../outsideStandIn.ts): no row here reaches a network. A beekeeper's packs.
 */

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})

/** How often the shelf of a workspace was asked what it holds. */
const shelf = vi.hoisted(() => ({ asked: 0 }))
vi.mock('./heldForPlan', async (importOriginal) => {
  const real = await importOriginal<typeof import('./heldForPlan')>()
  return {
    ...real,
    heldForPlan: (...asked: Parameters<typeof real.heldForPlan>) => {
      shelf.asked += 1
      return real.heldForPlan(...asked)
    },
  }
})

const ROUTE = '/api/pack-install'
const SETS = 'octo/hives/sets@main'
const HOUR = 60 * 60 * 1000
const [END] = fileEndsRead('extension')

type Said = Record<string, unknown>
type Today = [string, string[]][]

/** A pack with one picture that brings these views. */
const bringing = (name: string, ...members: Record<string, unknown>[]): Held => ({
  [PACK_FILE]: smallFile(name, 'icons', 'extensions'),
  icons: { 'comb.svg': SVG },
  extensions: Object.fromEntries(members.map((member) => [`${String(member.id)}${END}`, JSON.stringify(member)])),
})
const honeyYield = (about?: string): Record<string, unknown> => ({ ...firings('x-honey-yield', 'Honey yield'), ...(about !== undefined && { about }) })

let server: RunningServer
let base: string
let standIn: StandIn
let root: string
let workspace: string
let home: string

beforeAll(async () => {
  // The route counts its looks by the clock: each row begins two hours after the one before it.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.spyOn(console, 'error').mockImplementation(() => undefined)
  root = fs.mkdtempSync(path.join(tmpdir(), 'apiary-plan-as-one-'))
  const [appDir, ...own] = ['app', 'workspace', 'home', 'temporary'].map((name) => path.join(root, name))
  for (const folder of [appDir, ...own]) fs.mkdirSync(folder)
  ;[workspace, home] = own
  vi.stubEnv('HOME', home)
  vi.stubEnv('TMPDIR', own[2])
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>Superglass test app</title>')
  server = await startServer({ dir: workspace, port: 0, appDir })
  base = server.url
  standIn = await startStandIn()
  outside.parts = standIn.parts
})

beforeEach(() => {
  vi.setSystemTime(Date.now() + 2 * HOUR)
  for (const folder of [PACKS_FOLDER, EXTENSIONS_FOLDER]) {
    fs.rmSync(path.join(workspace, folder), { recursive: true, force: true })
    fs.mkdirSync(path.join(workspace, folder))
  }
  standIn.reset()
  shelf.asked = 0
})

afterAll(async () => {
  await server.close()
  await standIn.close()
  vi.unstubAllEnvs()
  fs.rmSync(root, { recursive: true, force: true })
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/** GitHub answers with the zip of a repository whose folder "sets" holds these packs. */
async function serveSets(sets: Record<string, Held>): Promise<void> {
  const zip = Buffer.from(await (await repositoryZip({ sets })).arrayBuffer())
  standIn.answerWith((_asked, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' })
    response.end(zip)
  })
}

/** What the app's own page is answered for the folder "sets". */
function look(): Promise<Said> {
  const { hostname, port, host } = new URL(base)
  const headers = { Host: host, Origin: base, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }
  return new Promise<Said>((resolve, reject) => {
    const sent = request({ hostname, port, path: ROUTE, method: 'POST', headers, agent: false }, (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        text += chunk
      })
      response.on('end', () => (response.statusCode === 200 ? resolve(JSON.parse(text) as Said) : reject(new Error(`The route answered ${response.statusCode}.`))))
    })
    sent.on('error', reject)
    sent.end(JSON.stringify({ address: SETS }))
  })
}

/** What `superglass pack install --dry-run --json` says for the same address and the same workspace. */
async function command(): Promise<Said> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(text), err: (text) => said.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home }
  expect(await run(['pack', 'install', SETS, '--dir', workspace, '--dry-run', '--json'], io)).toBe(EXIT.ok)
  return JSON.parse(said.join('\n')) as Said
}

/** The views that an answer names, by the id of their pack. */
const membersOf = (answer: Said): [string, unknown][] => (answer.packs as Said[]).map((pack) => [String(pack.id), pack.extensions])
/** What each view is said to meet in the workspace today, by the id of its pack. */
const todayOf = (answer: Said): Today =>
  (answer.packs as { id: string; extensions: { says: string }[] }[]).map(({ id, extensions }) => [id, extensions.map(({ says }) => says.slice(says.indexOf(IN_WORKSPACE_FIRST) + IN_WORKSPACE_FIRST.length + 1))])

describe('the views of several packs in the first answer of POST /api/pack-install', () => {
  it('says of a view whose id an earlier pack brings that it does, as the command does, and asks the shelf once', async () => {
    await serveSets({ apiary: bringing('Apiary', honeyYield()), bottling: bringing('Bottling', honeyYield('What each hive gave, in jars.')) })
    const answered = await look()
    expect(shelf.asked).toBe(1)
    expect(todayOf(answered)).toEqual([['apiary', [NOTHING_KEPT]], ['bottling', [PLAN_SAYS.earlierPack]]])
    expect(membersOf(answered)).toEqual(membersOf(await command()))
  })

  it('counts the view that an earlier pack would add against the most of a workspace, as the command does', async () => {
    const kept = new ExtensionShelf(workspace)
    for (let at = 1; at < EXTENSION_LIMITS.extensions; at += 1) expect(kept.put(firings(`x-frame-${at}`, `Frame ${at}`), 'person', { accept: true })).toMatchObject({ ok: true })
    await serveSets({ apiary: bringing('Apiary', honeyYield()), bottling: bringing('Bottling', firings('x-jar-count', 'Jar count')) })
    const answered = await look()
    expect(todayOf(answered)).toEqual([['apiary', [NOTHING_KEPT]], ['bottling', [PLAN_SAYS.full]]])
    expect(membersOf(answered)).toEqual(membersOf(await command()))
  })
})
