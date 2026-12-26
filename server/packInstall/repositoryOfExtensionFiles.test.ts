import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ARCHIVE_SAYS } from '../../src/extend/packs/archive'
import { CARD_SAYS } from '../../src/extend/packs/card'
import { SAYS_MOST } from '../../src/extend/packs/install'
import { readPackAddresses, SOURCE_MOST } from '../../src/extend/packs/source'
import type { PackDownload } from '../../src/extend/packs/source'
import { fileEndsRead } from '../../src/model/fileEnds'
import { NAME } from '../../src/name.mjs'
import { repositoryZip, TOP, zipOfEntries } from '../../src/solid/model/testing/repositoryZip'
import type { Held } from '../../src/solid/model/testing/repositoryZip'
import { ZIP_LIMITS } from '../../src/solid/model/zip'
import { startStandIn } from '../outsideStandIn'
import type { StandIn } from '../outsideStandIn'
import { lookAtAddress, noPackSaid } from './lookAddress'
import type { AddressLook } from './lookAddress'
import { HELLO } from './testing/laid'
import { treeOf } from './testing/trees'

/**
 * A repository whose top holds the files of extensions and no pack, looked at by an address that names no folder:
 * the one request goes to a stand-in for the internet (../outsideStandIn.ts). No case here reaches a network.
 */

const outside = vi.hoisted(() => ({ parts: {} }))
vi.mock('../outside', async (importOriginal) => {
  const real = await importOriginal<typeof import('../outside')>()
  return { ...real, getOutside: (...handed: Parameters<typeof real.getOutside>) => real.getOutside(handed[0], handed[1], outside.parts, handed[3]) }
})

const [END, EARLIER_END] = fileEndsRead('extension')
const VIEW = '{ "format": "made-up", "content": "never read" }'
const TODAY = (address: string): string => `The repository harbour/gauges holds no pack at its top, in a folder there or in a folder of its folder "packs": write the pack's folder, ${address}.`
const never = new AbortController().signal
/** The address of a repository as the reader of addresses takes it. */
function addressRead(typed: string): PackDownload {
  const download = readPackAddresses([typed])
  if ('refused' in download) throw new Error('not the address of a repository')
  return download
}
const HARBOUR = addressRead('harbour/gauges')
let standIn: StandIn

beforeAll(async () => {
  standIn = await startStandIn()
  outside.parts = standIn.parts
})

afterAll(() => standIn.close())

beforeEach(() => standIn.reset())

async function serveZip(zip: Blob): Promise<void> {
  const body = Buffer.from(await zip.arrayBuffer())
  standIn.answerWith((_asked, response) => {
    response.writeHead(200, { 'content-type': 'application/zip' })
    response.end(body)
  })
}

async function look(typed: string): Promise<AddressLook> {
  return lookAtAddress(addressRead(typed), never)
}

/** What a look says of a repository that holds this, at an address that names no folder. */
async function lookOf(holds: Held, typed = 'harbour/gauges'): Promise<AddressLook> {
  await serveZip(await repositoryZip(holds))
  return look(typed)
}

/** The sentence of a look that was refused under the word no-pack. */
async function saidOf(holds: Held, typed?: string): Promise<string> {
  const answer = await lookOf(holds, typed)
  if (!('refused' in answer) || answer.refused !== 'no-pack') throw new Error('not refused as a repository that holds no pack')
  return answer.said
}

/** So many files of extensions at the top, under names of the rows' own. */
const files = (stems: readonly string[]): Held => Object.fromEntries(stems.map((stem) => [`${stem}${END}`, VIEW]))

/** A zip of so many files of extensions at its top and nothing else: with the entry of the top folder, one entry more. */
const zipOfFiles = (many: number): Blob => zipOfEntries(Array.from({ length: many }, (_, at) => ({ name: `${TOP}/v${at}${END}`, bytes: new Uint8Array(0) })))

/** Of a sentence: from the menu that a file is added with to the next full stop. */
function fromTheMenu(sentence: string): string {
  const from = sentence.indexOf('with File, Extensions')
  return sentence.slice(from, sentence.indexOf('.', from) + 1)
}

describe('a repository whose top holds files of extensions and no pack', () => {
  it('says how many lie at its top and how each is added, at an address with a branch and at one without', async () => {
    const two = `The repository harbour/gauges holds 2 extension files at its top and no pack: a person downloads each from GitHub and adds it with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>. For a pack in a deeper folder, write owner/repo/<folder>.`
    const holds = { 'README.md': 'a page', [`tolls${END}`]: VIEW, [`queues${EARLIER_END}`]: VIEW, views: files(['gates']) }
    expect(await lookOf(holds)).toEqual({ refused: 'no-pack', said: two })
    expect(await lookOf(holds, 'harbour/gauges@main')).toEqual({ refused: 'no-pack', said: two })
    expect(standIn.got.map((got) => got.path)).toEqual(['/harbour/gauges/zip/HEAD', '/harbour/gauges/zip/main'])
  })

  it('says one file in the singular', async () => {
    expect(await saidOf({ 'README.md': 'a page', ...files(['tolls']) })).toBe(
      `The repository harbour/gauges holds 1 extension file at its top and no pack: a person downloads it from GitHub and adds it with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>. For a pack in a deeper folder, write owner/repo/<folder>.`,
    )
  })

  it.each([1, 2, 4095])('says who adds a file and how, and begins no clause with a bare verb: %i', (many) => {
    const said = noPackSaid(HARBOUR, many)
    expect(said.slice(said.indexOf(': ') + 2)).toMatch(/^a person downloads (it|each) from GitHub and adds it with /)
    const clauses = said.split(/[:.,] /)
    expect(clauses.length).toBeGreaterThan(4)
    expect(clauses.filter((clause) => /^(download|add)\b/i.test(clause))).toEqual([])
  })

  it('says after it how a pack in a deeper folder is written, in fixed words that hold no name of the repository', async () => {
    const said = await saidOf({ ...files(['tolls']), more: { deep: treeOf(HELLO) } }, 'harbour/gauges@main')
    expect(said.endsWith(' extension add <file>. For a pack in a deeper folder, write owner/repo/<folder>.')).toBe(true)
    expect(said.split('harbour/gauges')).toHaveLength(2)
    expect(said).not.toContain('main')
  })

  it('says it of a top with pictures and folders of pictures and no pack file', async () => {
    const pictures = { 'logo.svg': '<svg/>', icons: { 'a.svg': '<svg/>' }, shapes: { 'thing.json': '{"name":"Thing"}' } }
    expect(await saidOf({ ...pictures, ...files(['tolls', 'queues']) })).toBe(await saidOf(files(['tolls', 'queues'])))
  })

  it('names the two ways to add a file as the sentence of a folder of extension files names them', async () => {
    const said = await saidOf(files(['tolls', 'queues']))
    expect(said.indexOf('with File, Extensions')).toBeGreaterThan(0)
    expect(fromTheMenu(said)).toBe(fromTheMenu(CARD_SAYS.extensionFiles(2)))
    expect(CARD_SAYS.extensionFiles(2).endsWith(fromTheMenu(said))).toBe(true)
  })

  it('holds no name of a stranger: stems of every kind say what plain stems of the same count say, in plain ASCII', async () => {
    const marks = [0x1b, 0x202e, 0x200b, 0xfeff, 0x0a].map((mark) => `a${String.fromCharCode(mark)}b`)
    const stems = ['__proto__', 'constructor', 'n'.repeat(200), ...marks]
    const said = await saidOf(files(stems))
    expect(said).toBe(await saidOf(files(stems.map((_, at) => `plain${at}`))))
    expect(said).toMatch(/^[\x20-\x7e]+$/)
    expect(said).toContain(` ${stems.length} extension files `)
  })
})

describe('what such files beside a pack do not turn', () => {
  const PACK = treeOf(HELLO)
  const BESIDE = files(['tolls', 'queues'])

  it('a top with a pack in a folder answers what it answers without the files', async () => {
    const holds = { 'README.md': 'a page', ferries: PACK }
    expect(await lookOf({ ...holds, ...BESIDE })).toEqual(await lookOf(holds))
  })

  it('a top with a pack in a folder of its folder packs answers what it answers without the files', async () => {
    const holds = { packs: { ferries: PACK } }
    expect(await lookOf({ ...holds, ...BESIDE })).toEqual(await lookOf(holds))
  })

  it('a top that is one pack answers what it answers without the files beside its small file', async () => {
    const withFiles = await lookOf({ ...PACK, ...BESIDE })
    expect('refused' in withFiles).toBe(false)
    expect(withFiles).toEqual(await lookOf(PACK))
  })

  it('a top with neither says the sentence of a repository that holds no pack, with the address to write', async () => {
    const neither = { 'README.md': 'a page', src: { 'a.svg': '<svg/>' }, views: files(['tolls']), [`tolls${END}`]: { link: 'README.md' } }
    expect(await lookOf(neither)).toEqual({ refused: 'no-pack', said: TODAY('harbour/gauges/<folder>') })
    expect(await lookOf(neither, 'harbour/gauges@main')).toEqual({ refused: 'no-pack', said: TODAY('harbour/gauges/<folder>@main') })
  })
})

describe('the sentence of a repository that holds neither, at every length of its names', () => {
  const OWNER = 'o'.repeat(39)
  const REPO = 'r'.repeat(100)
  /** The sentence with the address to write said back: the one of every address that fits the page. */
  const saidBack = (download: PackDownload): string =>
    `The repository ${download.owner}/${download.repo} holds no pack at its top, in a folder there or in a folder of its folder "packs": write the pack's folder, ${download.owner}/${download.repo}/<folder>${download.ref === null ? '' : `@${download.ref}`}.`
  /** A branch of one letter that no fixed word of the sentence holds, as long as an address of the most letters leaves room for. */
  const branchFor = (repository: string): string => 'q'.repeat(SOURCE_MOST - repository.length - 1)

  it('says the address in fixed words at the longest owner and name, with a branch and without one, inside the letters that the page takes', () => {
    const fixed = (end: string): string => `The repository ${OWNER}/${REPO} holds no pack at its top, in a folder there or in a folder of its folder "packs": write the pack's folder, owner/repo/<folder>${end}.`
    const bare = noPackSaid(addressRead(`${OWNER}/${REPO}`))
    const branched = noPackSaid(addressRead(`${OWNER}/${REPO}@${branchFor(`${OWNER}/${REPO}`)}`))
    expect(bare).toBe(fixed(''))
    expect(branched).toBe(fixed('@branch'))
    expect([bare.length, branched.length]).toEqual([283, 290])
    expect(branched).not.toContain('q')
    expect(Math.max(bare.length, branched.length)).toBeLessThanOrEqual(SAYS_MOST)
    expect(SAYS_MOST).toBe(400)
  })

  it(
    'never leaves the letters that the page takes, and says the address back wherever that fits',
    () => {
      let back = 0
      let fixed = 0
      for (let owner = 1; owner <= OWNER.length; owner += 1) {
        for (let repo = 1; repo <= REPO.length; repo += 1) {
          const repository = `${OWNER.slice(0, owner)}/${REPO.slice(0, repo)}`
          for (const typed of [repository, `${repository}@${branchFor(repository)}`]) {
            const download = addressRead(typed)
            const said = noPackSaid(download)
            if (said.length > SAYS_MOST) throw new Error(`${said.length} letters at ${typed}`)
            if (saidBack(download).length <= SAYS_MOST) {
              if (said !== saidBack(download)) throw new Error(`not said back at ${typed}`)
              back += 1
            } else {
              if (!said.endsWith(`, owner/repo/<folder>${download.ref === null ? '' : '@branch'}.`) || said.split(repository).length !== 2) throw new Error(`not in fixed words at ${typed}`)
              fixed += 1
            }
          }
        }
      }
      expect([back, fixed]).toEqual([5666, 2134])
    },
    120_000,
  )
})

describe('the most that a repository can hold', () => {
  const OWNER = 'o'.repeat(39)
  const REPO = 'r'.repeat(100)
  /** A zip at the bound of its entries: the top folder and files of extensions alone. */
  const MOST_FILES = ZIP_LIMITS.entries - 1
  const HEAVY_MS = 120_000

  it(
    'says the count of a zip at the bound of its entries in digits and commas, and one entry more is refused whole with no count of its files',
    async () => {
      await serveZip(zipOfFiles(MOST_FILES))
      expect(MOST_FILES).toBe(4095)
      expect(await look('harbour/gauges')).toMatchObject({ refused: 'no-pack', said: expect.stringContaining(' holds 4,095 extension files at its top ') })
      await serveZip(zipOfFiles(MOST_FILES + 1))
      expect(await look('harbour/gauges')).toEqual({ refused: 'too-many-files', said: ARCHIVE_SAYS['too-many-files'] })
    },
    HEAVY_MS,
  )

  it(
    'stays inside SAYS_MOST, the 400 letters that the page takes of a sentence, with the longest owner, the longest name and the largest count',
    async () => {
      await serveZip(zipOfFiles(MOST_FILES))
      const answer = await look(`${OWNER}/${REPO}`)
      expect(answer).toMatchObject({ refused: 'no-pack', said: expect.stringContaining(`The repository ${OWNER}/${REPO} holds 4,095 extension files `) })
      expect('said' in answer ? answer.said.length : Infinity).toBeLessThanOrEqual(400)
      // The reader of addresses takes no owner and no name that is one letter longer.
      expect(readPackAddresses([`${OWNER}o/${REPO}`])).toMatchObject({ refused: expect.anything() })
      expect(readPackAddresses([`${OWNER}/${REPO}r`])).toMatchObject({ refused: expect.anything() })
    },
    HEAVY_MS,
  )
})
