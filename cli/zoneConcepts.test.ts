import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { catalogue } from '../src/api'
import { isDrawnAsZone, ZONE_COLUMN_MEANS } from '../src/api/zoneConcepts'
import { EXIT } from './errors'
import type { Io } from './io'
import { packageRoot, skillDir } from './paths'
import { run } from './run'

/**
 * The concepts that are drawn as zones at a terminal: the table of `superglass catalogue` says zone in its column
 * SHAPE, and the JSON says "kind": "zone".
 */

const ZONES = catalogue().concepts.filter(isDrawnAsZone).map((concept) => concept.id)
const SENTENCE = 'SHAPE zone: the concept is drawn as a zone, a region that holds other shapes; --kind beside --concept, such as --kind roundedBox, draws it as a plain shape.'
const HEADING = 'Concepts (--concept): ready-made shapes with a colour, a size and a label'

let root: string

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'arch3d-cli-zones-'))
  await mkdir(path.join(root, 'work'), { recursive: true })
})

afterAll(async () => {
  await rm(root, { recursive: true, force: true })
})

/** Runs one command line and gives what it printed. Nothing listens on port 1, so it finds no server. */
async function printed(args: string[]): Promise<string> {
  const out: string[] = []
  const io: Io = {
    out: (text) => out.push(text),
    err: () => undefined,
    outBytes: (bytes) => out.push(Buffer.from(bytes).toString('utf8')),
    readStdin: async () => '',
    env: { SUPERGLASS_NO_BROWSER: '1', SUPERGLASS_PORT: '1' },
    cwd: path.join(root, 'work'),
    home: path.join(root, 'home'),
  }
  expect(await run(args, io)).toBe(EXIT.ok)
  return out.join('\n')
}

/** The id of each row of a table of concepts with the word of its column SHAPE. */
const shapes = (text: string): Array<[string, string]> => [...text.matchAll(/^ *([a-z0-9-]+) +([a-zA-Z]+) +\d+x\d+ +#[0-9a-f]{6}/gm)].map((match) => [match[1], match[2]])

describe('superglass catalogue, of a concept that is drawn as a zone', () => {
  it('says zone in the column SHAPE of each such concept and of no other', async () => {
    const zones = shapes(await printed(['catalogue', '--all'])).filter(([, shape]) => shape === 'zone').map(([id]) => id)
    // The table lists section by section; the catalogue's own order differs.
    expect([...zones].sort()).toEqual([...ZONES].sort())
    expect(zones).toContain('sandbox')
  })

  it.each([
    ['with --all', ['catalogue', '--all'], '  sandbox                     zone     440x300  #8a94a6  An isolated workspace where an agent runs code'],
    ['with --group', ['catalogue', '--group', 'Tools'], '  sandbox                     zone     440x300  #8a94a6  An isolated workspace where an agent runs code'],
    ['with --search', ['catalogue', '--search', 'sandbox'], 'sandbox                                 zone     440x300  #8a94a6  An isolated workspace where an agent runs code'],
  ])('prints the row of sandbox %s as it did, letter for letter', async (_what, args, row) => {
    expect((await printed(args)).split('\n')).toContain(row)
  })

  it('says once where it lists the whole catalogue, under the heading of the concepts, what zone means and that --kind draws a plain shape', async () => {
    const all = await printed(['catalogue', '--all'])
    expect(ZONE_COLUMN_MEANS).toBe(SENTENCE)
    expect(SENTENCE.length).toBeLessThanOrEqual(160)
    expect(all).toContain(`${HEADING}\n${SENTENCE}\n\n`)
    expect(all.split(SENTENCE)).toHaveLength(2)
    expect(await printed(['catalogue', '--theme', 'classic'])).toContain(`${HEADING}\n${SENTENCE}\n\n`)
  })

  it.each([
    ['--group', ['catalogue', '--group', 'Tools']],
    ['--search', ['catalogue', '--search', 'sandbox']],
    ['--kinds', ['catalogue', '--kinds']],
    ['--group AWS', ['catalogue', '--group', 'AWS']],
  ])('says no such sentence with %s', async (_what, args) => {
    expect(await printed(args)).not.toContain('a region that holds other shapes')
  })

  it('ends the row of a picture that "style.markColor" cannot colour with "(no sign)", and says once below which field does', async () => {
    const vans = await printed(['catalogue', '--search', 'delivery van'])
    expect(vans).toMatch(/^everyday-van +picture +\S+ +#\w{6} +.*\(no sign\)$/m)
    expect(vans.split('"fill" colours it.')).toHaveLength(2)
    expect(await printed(['catalogue', '--group', 'Tools', '--search', 'sandbox'])).not.toContain('"fill" colours it.')
  })

  it('says "kind": "zone" and "picture": false in the JSON, with no field of its own', async () => {
    const concepts = JSON.parse(await printed(['catalogue', '--json'])).concepts as Array<Record<string, unknown>>
    const sandbox = concepts.find((concept) => concept.id === 'sandbox')!
    expect(sandbox).toMatchObject({ kind: 'zone', picture: false })
    expect(Object.keys(sandbox)).toEqual(Object.keys(concepts.find((concept) => concept.id === 'service')!))
    expect(concepts.filter((concept) => concept.kind === 'zone').map((concept) => concept.id)).toEqual(ZONES)
  })
})

describe('the pages, of a concept that is drawn as a zone', () => {
  it.each([
    ['the skill', () => path.join(skillDir(), 'SKILL.md')],
    ['the reference of the skill', () => path.join(skillDir(), 'shape-catalogue.md')],
    ['the page of the MCP server', () => path.join(packageRoot(), 'docs', 'mcp.md')],
    ['the page of the API', () => path.join(packageRoot(), 'docs', 'api.md')],
  ])('%s says once, with sandbox as an example, that "kind" draws a plain shape, and lists not all of them', async (_what, file) => {
    const page = (await readFile(file(), 'utf8')).replace(/\s+/g, ' ')
    const sentences = page.split(/(?<=\.) /).filter((sentence) => sentence.includes('plain shape') && /`sandbox[ `]/.test(sentence))
    expect(sentences).toHaveLength(1)
    expect(sentences[0]).toMatch(/`"?kind"?/)
    expect(sentences[0]).toContain('roundedBox')
    expect(ZONES.filter((id) => sentences[0].includes(`\`${id}\``)).length).toBeLessThanOrEqual(3)
  })
})
