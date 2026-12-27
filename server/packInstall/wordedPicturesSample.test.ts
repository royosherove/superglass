import * as fs from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { PACK_FILE } from '../../src/extend/packs/manifest'
import { SAMPLE_LIMITS } from '../../src/extend/packs/sampleFiles'
import { pictureToWrite } from '../../src/extend/packs/writtenByInstall'
import { repositoryZip } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { startServer } from '../app'
import type { RunningServer } from '../app'
import { startStandIn } from '../outsideStandIn'
import type { StandIn } from '../outsideStandIn'
import { PACKS_FOLDER } from '../packs'
import { SVG, smallFile } from './testing/laid'

/**
 * `POST /api/pack-install` of a pack whose picture holds a word: the sample of that picture is what an install
 * writes of it, a path and no text element, and every other picture is handed as the bytes of the pack. A real
 * server on a free port, a throwaway workspace and a stand-in for the internet in GitHub's place
 * (../outsideStandIn.ts): no row here reaches a network. The route's other rows are in ./planRoute.test.ts.
 */

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})

const ROUTE = '/api/pack-install'
const DYERS = 'octo/cloth/dyers@main'
const HOUR = 60 * 60 * 1000
const XMLNS = 'xmlns="http://www.w3.org/2000/svg"'
const worded = (letters: string, pad = ''): string => `<svg ${XMLNS} viewBox="0 0 120 80"><rect x="4" y="4" width="112" height="72" fill="#d8e3ee" data-role="body"/>${pad}<text x="12" y="48" font-size="14" fill="#1f3044" data-raise="1">${letters}</text></svg>`
const VAT = JSON.stringify({ name: 'Dye vat', hint: 'One vat of the dye house', group: 'Work and code', kind: 'box' })
const MADDER = worded('Madder')
/** A picture that is within the bytes of a sample's picture as it came and past them once its word is paths. */
const BRIMFUL = worded('M'.repeat(40), ' '.repeat(SAMPLE_LIMITS.pictureBytes - worded('M'.repeat(40)).length))
const shaped = (picture: string): Held => ({ [PACK_FILE]: smallFile('Dyers', 'shapes'), shapes: { 'vat.json': VAT, 'vat.svg': picture } })

type Sample = { id: string; shape?: string; picture?: string }

let server: RunningServer
let base: string
let standIn: StandIn
let root: string
let workspace: string

beforeAll(async () => {
  // The route counts its looks by the clock: each row begins two hours after the one before it.
  vi.useFakeTimers({ toFake: ['Date'] })
  root = fs.mkdtempSync(path.join(tmpdir(), 'worded-pictures-sample-'))
  const [appDir, ...own] = ['app', 'workspace', 'home', 'temporary'].map((name) => path.join(root, name))
  for (const folder of [appDir, ...own]) fs.mkdirSync(folder)
  workspace = own[0]
  vi.stubEnv('HOME', own[1])
  vi.stubEnv('TMPDIR', own[2])
  fs.writeFileSync(path.join(appDir, 'index.html'), '<!doctype html><title>test app</title>')
  server = await startServer({ dir: workspace, port: 0, appDir })
  base = server.url
  standIn = await startStandIn()
  outside.parts = standIn.parts
})

beforeEach(() => {
  vi.setSystemTime(Date.now() + 2 * HOUR)
  fs.rmSync(path.join(workspace, PACKS_FOLDER), { recursive: true, force: true })
  fs.mkdirSync(path.join(workspace, PACKS_FOLDER))
  standIn.reset()
})

afterAll(async () => {
  await server.close()
  await standIn.close()
  vi.unstubAllEnvs()
  fs.rmSync(root, { recursive: true, force: true })
  vi.useRealTimers()
})

/** What the app's own page is answered for the folder "dyers" of a repository that holds this pack there: the files of its samples. */
async function samplesOf(dyers: Held): Promise<Sample[] | undefined> {
  const zip = Buffer.from(await (await repositoryZip({ dyers })).arrayBuffer())
  standIn.answerWith((_asked, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' })
    response.end(zip)
  })
  const { hostname, port, host } = new URL(base)
  const headers = { Host: host, Origin: base, 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }
  const answered = await new Promise<{ status: number; body: { packs: { sampleFiles?: Sample[] }[] } }>((resolve, reject) => {
    const sent = request({ hostname, port, path: ROUTE, method: 'POST', headers, agent: false }, (response) => {
      let text = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        text += chunk
      })
      response.on('end', () => resolve({ status: response.statusCode ?? 0, body: JSON.parse(text) }))
    })
    sent.on('error', reject)
    sent.end(JSON.stringify({ address: DYERS }))
  })
  expect(answered.status).toBe(200)
  return answered.body.packs[0].sampleFiles
}

describe('POST /api/pack-install hands the sample of a picture that holds a word', () => {
  it('as an install writes it: a path and no text element', async () => {
    const written = pictureToWrite(MADDER, SAMPLE_LIMITS.pictureBytes)
    const [sample] = (await samplesOf(shaped(MADDER))) ?? []
    expect(sample).toEqual({ id: 'vat', shape: VAT, picture: 'writes' in written ? written.writes : null })
    expect(sample.picture).toContain('<path d="')
    expect(sample.picture).not.toMatch(/<text|Madder/)
  })

  it('as the very bytes of the pack where the picture holds no text element', async () => {
    expect(await samplesOf(shaped(SVG))).toEqual([{ id: 'vat', shape: VAT, picture: SVG }])
  })

  it('not at all where the picture passes the bytes of a sample only once its word is paths', async () => {
    expect(Buffer.byteLength(BRIMFUL)).toBe(SAMPLE_LIMITS.pictureBytes)
    expect(await samplesOf(shaped(BRIMFUL))).toEqual([{ id: 'vat', shape: VAT }])
  })
})
