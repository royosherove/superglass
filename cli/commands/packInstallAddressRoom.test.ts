import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startStandIn } from '../../server/outsideStandIn'
import type { StandIn } from '../../server/outsideStandIn'
import { ARCHIVE_LIMITS, ARCHIVE_SAYS } from '../../src/extend/packs/archive'
import { bytesHanded, countAnew, entriesOfPacks, twelveFullPacks, unpackCalls } from '../../src/extend/packs/testing/roomOfReading'
import { NAME } from '../../src/name.mjs'
import { zipOfEntries } from '../../src/solid/model/testing/repositoryZip'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `superglass pack install <address>` of a repository whose zip holds more in a file of a folder "extensions"
 * than its directory says and than one reading has left: the one sentence of the bound, and nothing written.
 * A stand-in for the internet answers in GitHub's place (server/outsideStandIn.ts): no row here reaches a network.
 */

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../../server/outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../server/outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})
vi.mock('../../src/solid/model/zip', async (original) => (await import('../../src/extend/packs/testing/roomOfReading')).countedZip(await original<typeof import('../../src/solid/model/zip')>()))

const MB = 1024 * 1024
let standIn: StandIn
let root: string

const fresh = (name: string): string => {
  const folder = path.join(root, name)
  fs.mkdirSync(folder)
  return folder
}

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-install-address-room-'))
  vi.stubEnv('TMPDIR', fresh('temporary'))
  standIn = await startStandIn()
  outside.parts = standIn.parts
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await standIn.close()
  fs.rmSync(root, { recursive: true, force: true })
})

describe('pack install of a GitHub address whose zip holds more in a file of "extensions" than its directory says and than one reading has left', () => {
  it('ends in the one sentence of the bound with the exit code of a refusal: one such file was unpacked, and nothing is written in the workspace, the home or the temporary folder', { timeout: 120_000 }, async () => {
    const packs = twelveFullPacks({ holds: MB, says: 0 })
    const zip = Buffer.from(await zipOfEntries(await entriesOfPacks(packs, 'shelf')).arrayBuffer())
    standIn.answerWith((_asked, response) => {
      response.writeHead(200, { 'content-type': 'application/zip' })
      response.end(zip)
    })
    const [workspace, home, cwd] = [fresh('ws'), fresh('home'), fresh('cwd')]
    const [out, err]: string[][] = [[], []]
    const io: Io = { out: (text) => out.push(text), err: (text) => err.push(text), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd, home }
    countAnew()
    const code = await run(['pack', 'install', 'octo/cloth/shelf@main', '--dir', workspace, '--yes'], io)
    // The line that says what is downloaded, then the sentence.
    expect([code, out, err.join('\n').split('\n')]).toEqual([EXIT.refused, [], [expect.stringMatching(/^Downloading github\.com\/octo\/cloth@main as one zip file from codeload\.github\.com\.$/), `${NAME.command}: ${ARCHIVE_SAYS['too-much']}`]])
    expect([unpackCalls.length, bytesHanded() <= ARCHIVE_LIMITS.unpackedBytes]).toEqual([12 + 83 + 1, true])
    expect([workspace, home, cwd, path.join(root, 'temporary')].map((folder) => fs.readdirSync(folder))).toEqual([[], [], [], []])
  })
})
