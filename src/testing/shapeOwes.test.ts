import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { drawableConcepts, signOf } from '../art/grammar'
import { cloudMakers } from '../model/cloudMakers'
import { CONCEPTS, conceptById } from '../model/defaults'
import * as PRODUCTS from '../model/productShapes'
import { shippedPacks } from '../packs/shipped'
import { takePack } from '../packs/take'
import { FACTORY_SECTIONS } from '../samples/factoryPack'
import type { Asked, Asks } from './shapeAsked'
import { draftsAmong, KEPT_IDS, keptIds, laidAmong, laidWith } from './shapeDrafts'
import type { Draft } from './shapeDrafts'
import { movedLines, RUN_THE_WALKS, typingsFor, typingsShared } from './shapeMoves'
import { BAR_LISTED, handedFor, LABELS_LISTED, owes, TURNED } from './shapeOwes'

/**
 * What a new shape owes, said from its file alone: `npm run shape:owes` runs this file. Lay a draft at
 * builtin/<pack>/shapes/<id>.json, touch nothing else, and the last row prints one line a finding: what the
 * reader makes of the file, who wears its sign, what its name finds today, which services of AWS run as it and
 * what a command and a hand will turn. Then it says which typing the shape moves: what led and what leads with
 * the draft laid in, by the Library, by the search of an agent and for a name in an operation. With the
 * variable `SHAPE_TWIN` set to the id or the name of a service of AWS, the command says whether that service
 * runs the same. Nothing is written.
 *
 * The rows above the last lay drafts in memory: made-up services of a made-up kind, under ids and names that no
 * shape bears. A shape that lands is no draft from then on, so a row that laid it as one would turn.
 */

// The model of this file reads the folders without their drafts: every answer is of the catalogue as it stands today.
vi.mock('../packs/shipped', async (original) => {
  const actual = await original<typeof import('../packs/shipped')>()
  const drafts = await import('./shapeDrafts')
  return { ...actual, shippedPacks: () => drafts.laidAmong(actual.shippedPacks(), drafts.keptIds()) }
})

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

function draft(id: string, said: Record<string, unknown>): Draft {
  return { pack: 'gcp', id, text: JSON.stringify({ style: { fill: '#a55091' }, words: 'gcp', ...said }) }
}

/** A made-up service of Google Cloud: its id and its name say that it is made up. */
interface MadeUp {
  id: string
  said: { name: string; label: string; hint: string; like: string; order: number }
}

function madeUp(thing: string, said: Omit<MadeUp['said'], 'name'>): MadeUp {
  return { id: `gcp-made-up-${thing.toLowerCase().replaceAll(' ', '-')}`, said: { name: `Google Cloud Made-up ${thing}`, ...said } }
}

const TIDE_TABLE = madeUp('Tide Table', { label: 'Tide Table', hint: 'Says when the tide of a made-up harbour turns', like: 'service', order: 5370 })
// Its label is a short word of AWS, which no shape of another maker bears: what it finds stays the older shape.
const KEY_LEDGER = madeUp('Key Ledger', { label: 'SQS', hint: 'Keeps who holds which key of a made-up town', like: 'access-policy', order: 5400 })
// It stands before every shape, so a set made from a grammar draws no bar under its sign, whoever else wears that sign.
const MOAT = madeUp('Moat', { label: 'Moat', hint: 'Keeps strangers off the walls of a made-up castle', like: 'egress-gateway', order: 0 })
const ROPE_BRIDGE = madeUp('Rope Bridge', { label: 'Rope Bridge', hint: 'A made-up crossing between two networks', like: 'service', order: 5390 })
const CRYSTAL_BALL = madeUp('Crystal Ball', { label: 'Crystal Ball', hint: 'Shows a made-up business what comes next', like: 'service', order: 5380 })
// It runs as a shape of a family of the left bar whose shapes the test of the bar does not list.
const WEATHER_VANE = madeUp('Weather Vane', { label: 'Weather Vane', hint: 'Shows which way the wind of a made-up hill blows', like: 'monitoring', order: 5410 })

/** The draft of a made-up service, with the words that a row adds to its file. */
const draftOf = (service: MadeUp, more: Record<string, unknown> = {}): Draft => draft(service.id, { ...service.said, ...more })

/**
 * What a draft owes, the file read by the loader of a pack on the road of the packs that come with the app. A
 * test names that road here; of the sources, the model alone does.
 */
function said(draft: Draft, twin?: string, laid?: Asks): string[] {
  const handed = handedFor(draft)
  return owes(draft, handed && takePack(handed.found, 'shipped', handed.lists), twin, laid)
}

/**
 * The modules read anew with a draft laid in: the road of the packs hands the laid shapes and the draft, and the
 * table of the products reads the draft from the folder of its pack.
 */
function layIn(draft: Draft): void {
  vi.resetModules()
  vi.doMock('../packs/shipped', async () => {
    const actual = await vi.importActual<typeof import('../packs/shipped')>('../packs/shipped')
    return { ...actual, shippedPacks: () => laidWith(actual.shippedPacks(), keptIds(), draft) }
  })
}

/** The catalogue with a draft laid in. */
async function laidIn(draft: Draft): Promise<Asks> {
  layIn(draft)
  return import('./shapeAsked')
}

/** The table of the products with a draft laid in. */
async function tableWith(draft: Draft): Promise<typeof PRODUCTS> {
  layIn(draft)
  return import('../model/productShapes')
}

/** Whether a file names, between quotation marks, the id of a shape of a cloud pack. */
function namesAShapeOf(file: string, pack: string): boolean {
  const text = readFileSync(`${ROOT}${file}`, 'utf8')
  return cloudMakers().filter((one) => one.id === pack).flatMap((one) => one.shapes).some((shape) => text.includes(`'${shape.id}'`))
}

/** The line of the rule hand that names the files in which the newest shapes of a cloud pack typed rows: those that name a shape of the pack. */
function newestLine(pack: string): string {
  const files = TURNED.newest.filter(({ file }) => namesAShapeOf(file, pack)).map(({ file, holds }) => `${file} (${holds})`)
  return `hand: the newest shapes of the pack typed rows in ${files.length} more files, and none of these rows is asked of every shape: ${files.join(', ')}: in each, see what the newest shape of the pack typed.`
}

/** The files in which every shape of a cloud pack types, with the file of the labels for a shape of its packs. */
const typedBy = (pack: string): string[] => [...TURNED.cloud, ...((LABELS_LISTED.packs as readonly string[]).includes(pack) ? [LABELS_LISTED.file] : [])]

/** The line of the rule hand for a draft of the family Access and safety, whose shapes the test of the left bar lists. */
const BAR_LINE = 'hand: its family Access and safety is one whose shapes src/ui/rail/families.test.ts lists for the left bar: its id is typed in that list, and the count of the family in the sentence of its tooltip.'

/** The line of the rule hand that names the file of the walks, with when a shape types there. */
const WALKS_LINE = 'hand: src/commands/palette/makerPacksWalks.ts is typed in only where the shape begins a new set of its pack (its id, a line of LATER_SETS) or takes a typing from an earlier shape of a cloud pack (that typing, under the shape that led, in WITHIN_THE_PACK): the lines of the rule moves say which typings it takes.'

/** The line of the rule sign for a draft of a cloud pack whose file names no sign that the app draws. */
const CLOUD_SIGN = 'sign: a shape of a pack of a cloud maker names in its own file a sign that the app draws and that no other shape of the three packs wears.'

/** The lines of one rule. */
const of = (lines: readonly string[], rule: string): string[] => lines.filter((line) => line.startsWith(`${rule}: `))

/**
 * The signs that the command lists as worn by no shape and drawn nowhere else. A row that needs a free sign asks
 * this list and types none: a shape that lands may wear one of them.
 */
function freeSigns(): string[] {
  const head = 'sign: no shape wears: '
  const line = said(draftOf(ROPE_BRIDGE)).find((one) => one.startsWith(head)) ?? head
  return line.slice(head.length, -1).split(', ')
}

describe('what a draft of a shape owes', () => {
  it('says one line a finding, each under its rule: the file, the sign, the name, the twin, what is made and what a hand turns', () => {
    const [free] = freeSigns()
    const lines = said(draftOf(TIDE_TABLE, { glyph: free }))
    for (const line of lines) expect(line).toMatch(/^(file|sign|name|twin|made|hand): \S[^\n]*$/)
    expect(of(lines, 'file')).toEqual([`file: shapes/${TIDE_TABLE.id}.json is taken whole.`])
    expect(of(lines, 'sign')[0]).toBe(`sign: "${free}" is worn by no other shape.`)
  })

  it('lays drafts of made-up services: no shape bears their ids or their names', () => {
    for (const { id, said: { name } } of [TIDE_TABLE, KEY_LEDGER, MOAT, ROPE_BRIDGE, CRYSTAL_BALL, WEATHER_VANE]) {
      expect(keptIds().has(id), id).toBe(false)
      expect(conceptById(id), id).toBeUndefined()
      expect(CONCEPTS.filter((shape) => shape.name === name), name).toEqual([])
    }
  })

  it('says what the reader leaves in the sentence of the pack check, and a sign that has a name and no drawing', () => {
    const lines = said(draftOf(KEY_LEDGER, { glyph: 'fingerprint' }))
    expect(of(lines, 'file')).toEqual([`file: shapes/${KEY_LEDGER.id}.json: Superglass has no glyph named "fingerprint": the shape was taken without a sign.`])
    expect(of(lines, 'sign')[0]).toBe('sign: "fingerprint" has a name in src/glyphs/names.json and no drawing in src/glyphs/data.ts.')
  })

  it('says of a sign of the app\'s own that is not drawn yet where such a sign is drawn', () => {
    const lines = said(draftOf(KEY_LEDGER, { glyph: 'custom:made-up-key-ring' }))
    expect(of(lines, 'file')).toEqual([`file: shapes/${KEY_LEDGER.id}.json: Superglass has no glyph named "custom:made-up-key-ring": the shape was taken without a sign.`])
    expect(of(lines, 'sign')[0]).toBe(`sign: "custom:made-up-key-ring" is a sign of the app's own that is not drawn yet: a sign whose name begins with custom: is drawn in ${TURNED.drawn}.`)
  })

  it('says what the reader refuses, and nothing more of a file that gives no shape', () => {
    const lines = said(draftOf(KEY_LEDGER, { like: 'no-such-shape' }))
    expect(lines).toEqual([`file: shapes/${KEY_LEDGER.id}.json was left: "like" must be the id of a shape that comes with Superglass; it is "no-such-shape".`])
  })

  it('says so where builtin/ holds no pack of the folder', () => {
    expect(said({ ...draftOf(TIDE_TABLE), pack: 'no-such-pack' })).toEqual(['file: builtin/no-such-pack holds no pack.'])
  })

  it('says of a file that names no sign that it names none, and still lists the signs that no shape wears', () => {
    const lines = of(said(draftOf(ROPE_BRIDGE)), 'sign')
    expect(lines[0]).toBe('sign: none named.')
    expect(lines[1]).toMatch(/^sign: no shape wears: /)
  })

  it('says a sign that a shape of its family wears, as the glyph of its file or as its sign in a set', () => {
    const lines = said(draftOf(ROPE_BRIDGE, { glyph: 'building-2' }))
    expect(of(lines, 'sign')[0]).toBe('sign: "building-2" is worn by External system (external), of its family Architecture.')
  })

  it('says a sign that a shape of a cloud maker wears', () => {
    const lines = said(draftOf(MOAT, { glyph: 'shield' }))
    expect(of(lines, 'sign')).toContain('sign: "shield" is worn by Cloudflare WAF (cloudflare-waf), of a pack of a cloud maker: no two of their shapes wear one sign.')
  })

  it('says two signs that are one drawing under two names: a set made from a grammar draws the two shapes as one picture', () => {
    const lines = said(draftOf(MOAT, { glyph: 'shield-alert' }))
    expect(of(lines, 'sign')).toContain('sign: DRAWN AS ONE PICTURE with Security tests (security-tests), whose sign is "shield-exclamation-point": a set made from a grammar tells the two apart by nothing.')
    expect(of(said(draftOf(MOAT, { glyph: 'tornado' })), 'sign').join(' ')).not.toContain('ONE PICTURE')
  })

  it('lists the signs that no shape wears, and apart those that the app draws elsewhere', () => {
    const [free, elsewhere] = of(said(draftOf(TIDE_TABLE)), 'sign').slice(1)
    expect(free).toMatch(/^sign: no shape wears: /)
    const listed = freeSigns()
    for (const sign of listed) expect(CONCEPTS.filter((shape) => shape.glyph === sign || signOf(shape) === sign), sign).toEqual([])
    for (const sign of ['shield', 'building-2', 'fingerprint', 'triangle-alert']) expect(listed, sign).not.toContain(sign)
    expect(elsewhere).toMatch(/^sign: no shape wears these either, and the app draws them elsewhere: .*\btriangle-alert\b/)
  })

  it('marks the sign that the draft wears in the lists of the signs that no shape wears, and no other', () => {
    const [freeHead, elsewhereHead, mark] = ['sign: no shape wears: ', 'sign: no shape wears these either, and the app draws them elsewhere: ', ' (the sign of this draft)']
    const listOf = (lines: readonly string[], head: string): string => lines.find((line) => line.startsWith(head)) ?? ''
    const [free, next] = freeSigns()
    const wearsFree = said(draftOf(TIDE_TABLE, { glyph: free }))
    expect(listOf(wearsFree, freeHead).startsWith(`${freeHead}${free}${mark}, ${next},`), listOf(wearsFree, freeHead)).toBe(true)
    expect(wearsFree.join('\n').split(mark)).toHaveLength(2)
    const wearsElsewhere = said(draftOf(TIDE_TABLE, { glyph: 'triangle-alert' }))
    expect(of(wearsElsewhere, 'sign')[0]).toBe('sign: "triangle-alert" is worn by no other shape.')
    expect(listOf(wearsElsewhere, elsewhereHead)).toContain(`triangle-alert${mark}`)
    expect(wearsElsewhere.join('\n').split(mark)).toHaveLength(2)
    expect(said(draftOf(TIDE_TABLE)).join('\n')).not.toContain(mark)
  })

  it('says what the name and the label find today, as written, in small letters and in capitals, by the Library and by the search of an agent', () => {
    const lines = of(said(draftOf(KEY_LEDGER)), 'name')
    expect(lines).toContain('name: "SQS", "sqs" lead today to SQS (aws-simple-queue-service) in the Library and to AWS Simple Queue Service (aws-simple-queue-service) in the search of an agent.')
    expect(lines.join(' ')).toContain('"Google Cloud Made-up Key Ledger", "google cloud made-up key ledger", "GOOGLE CLOUD MADE-UP KEY LEDGER"')
    expect(lines.join(' ')).not.toContain(`(${KEY_LEDGER.id})`)
  })

  it('says which services of AWS run as the shape, and whether a twin given as a word runs the same', () => {
    const moat = draftOf(MOAT, { glyph: 'tornado' })
    const crystalBall = draftOf(CRYSTAL_BALL, { glyph: 'tornado' })
    expect(of(said(moat), 'twin')[0]).toMatch(/^twin: \d+ services of AWS run as egress-gateway: aws-waf[,.]/)
    expect(of(said(moat), 'twin')[1]).toBe('twin: none given: with SHAPE_TWIN set to the id or the name of a service of AWS, the command says whether it runs the same.')
    expect(of(said(moat, 'aws-waf'), 'twin')[1]).toBe('twin: AWS WAF (aws-waf) runs as egress-gateway, as this shape does.')
    expect(of(said(crystalBall, 'Amazon Quick'), 'twin')[1]).toBe('twin: AWS Quick (aws-quick) runs as always-on-agent and this shape as service: NOT THE SAME.')
    expect(of(said(crystalBall, 'no such service'), 'twin')[1]).toBe('twin: no service of AWS has the id or the name "no such service".')
  })

  it('says what a command makes, the count of the page of the contracts among it, and for a family of the factory the kept texts of the example and the two allowances that a hand turns', () => {
    const counted = `made: a command writes in docs/extensions.md how many shapes a set can draw: ${drawableConcepts().length} today, ${drawableConcepts().length + 1} with this shape.`
    const inFactory = said(draftOf(MOAT, { glyph: 'tornado' }))
    expect(of(inFactory, 'made')).toEqual([
      'made: a command writes builtin/gcp/README.md, builtin/README.md, the page of each icon set and the kept lists src/model/kept/shape-ids.txt, shape-names.txt, shape-rows.txt, shape-runs.txt.',
      `made: its family Access and safety is one of the factory: the shape joins the example "Shape pack", and a command writes ${TURNED.examples.join(', ')}.`,
      counted,
    ])
    expect(of(inFactory, 'hand')[0]).toBe('hand: two allowances are typed, each only where the example "Shape pack" then shows more than its row allows (the test that fails says the number): the row "Shape pack" of e2e/examples-read.spec.ts and the row "factory-pack" of src/model/saysWorkCensus.test.ts.')
    const outside = said(draftOf(TIDE_TABLE))
    expect(of(outside, 'made').slice(1)).toEqual(['made: its family Architecture is none of the factory: the example "Shape pack", its kept texts and the two typed allowances stay.', counted])
    expect(of(outside, 'hand').join(' ')).not.toContain('docs/extensions.md')
  })

  it('names for a shape of a pack of a cloud maker every file in which a hand types a row or a count, in a line more the test of the left bar where it lists the shapes of its family, then the file of the walks with when a shape types there, and last the files in which the newest shapes of the pack typed rows', () => {
    const cloud = `hand: a shape of a pack of a cloud maker needs a row or a count typed in each of ${typedBy('gcp').length} files: ${typedBy('gcp').join(', ')}: in each, find the newest shape of the pack and do the same.`
    expect(of(said(draftOf(TIDE_TABLE)), 'hand')).toEqual([cloud, WALKS_LINE, newestLine('gcp')])
    expect(of(said(draftOf(MOAT, { glyph: 'tornado' })), 'hand').slice(1)).toEqual([cloud, BAR_LINE, WALKS_LINE, newestLine('gcp')])
    const elsewhere = said({ ...draftOf(TIDE_TABLE), pack: 'architecture' })
    expect(of(elsewhere, 'made')[0]).toContain('builtin/architecture/README.md')
    expect(of(elsewhere, 'hand')).toEqual([])
  })

  it('names two files for a shape of Google Cloud, one more where the test of the left bar lists the shapes of its family, with what is typed there, and the file of the walks in a line of its own: a file that counts the shapes of a pack from its folder is none of them', () => {
    const pathsIn = (line: string): string[] => [...line.matchAll(/src\/\S+?\.(?:ts|json)/g)].map(([path]) => path)
    const [, cloud, bar, walks] = of(said(draftOf(MOAT, { glyph: 'tornado' })), 'hand')
    expect([pathsIn(cloud), pathsIn(bar), pathsIn(walks)]).toEqual([[...TURNED.cloud, LABELS_LISTED.file], [BAR_LISTED.file], [TURNED.walks]])
    expect([pathsIn(cloud).length, pathsIn(bar).length, pathsIn(walks).length]).toEqual([2, 1, 1])
    expect(bar).toBe(BAR_LINE)
    expect(walks).toBe(WALKS_LINE)
  })

  it('names the test of the left bar for no shape of a family whose shapes that test does not list', () => {
    const family = conceptById(WEATHER_VANE.said.like)?.group
    expect(FACTORY_SECTIONS.filter((one) => one === family && !(BAR_LISTED.families as readonly string[]).includes(one))).toEqual([family])
    const hand = of(said(draftOf(WEATHER_VANE)), 'hand')
    expect(hand.filter((line) => line.includes(BAR_LISTED.file))).toEqual([])
    expect(hand).toHaveLength(4)
  })

  it('names as the families of the test of the left bar those whose shapes its text asks by the name of the family, and no other family of the left bar', () => {
    const text = readFileSync(`${ROOT}${BAR_LISTED.file}`, 'utf8')
    expect([...BAR_LISTED.families].toSorted()).toEqual(FACTORY_SECTIONS.filter((family) => text.includes(`ids('${family}')`)).toSorted())
  })

  it('names no file of the art for a shape of a cloud pack that names a sign which the app draws', () => {
    const [free] = freeSigns()
    const hand = of(said(draftOf(TIDE_TABLE, { glyph: free })), 'hand')
    expect(hand).toHaveLength(3)
    expect(hand.join(' ')).not.toContain('src/art/')
  })

  it('names the files of the newest shapes in one line, each once and only where the file names a shape of the pack of the draft: of the files of draw.io one for Azure, one for Google Cloud, none for Cloudflare', () => {
    const drawio = (line: string): string[] => [...line.matchAll(/src\/drawio\/\S+\.ts/g)].map(([path]) => path)
    const lineOf = (pack: string): string => of(said({ ...draftOf(TIDE_TABLE), pack }), 'hand').at(-1) ?? ''
    for (const pack of ['gcp', 'azure', 'cloudflare']) expect(lineOf(pack), pack).toBe(newestLine(pack))
    expect(['gcp', 'azure', 'cloudflare'].map((pack) => drawio(lineOf(pack)))).toEqual([['src/drawio/gcpServiceNames.test.ts'], ['src/drawio/azureServiceNames.test.ts'], []])
    const paths = [...lineOf('gcp').matchAll(/src\/\S+\.ts/g)].map(([path]) => path)
    expect(paths).toHaveLength(6)
    expect(new Set(paths).size).toBe(paths.length)
    // One file is for a ruling of a person: the line says for which shape.
    expect(lineOf('gcp')).toContain('src/model/arrivals.ts (its id, only for a shape that is to lead only where its whole name or its whole label is typed: a ruling of a person)')
  })

  it('names as files of the newest shapes files that each name a shape of a cloud pack by its id', () => {
    for (const { file } of TURNED.newest) expect(cloudMakers().filter((pack) => namesAShapeOf(file, pack.id)).length, file).toBeGreaterThan(0)
  })

  it('says last of the sign, for a shape of a cloud pack whose file names no sign that the app draws, what such a shape names in its file; nothing more for a sign that the app draws or for another pack', () => {
    const signs = (draft: Draft): string[] => of(said(draft), 'sign')
    for (const lines of [signs(draftOf(ROPE_BRIDGE)), signs(draftOf(KEY_LEDGER, { glyph: 'fingerprint' })), signs(draftOf(KEY_LEDGER, { glyph: 'custom:made-up-key-ring' }))]) {
      expect(lines.at(-1)).toBe(CLOUD_SIGN)
      expect(lines.filter((line) => line === CLOUD_SIGN)).toHaveLength(1)
    }
    const [free] = freeSigns()
    expect(signs(draftOf(ROPE_BRIDGE, { glyph: free }))).not.toContain(CLOUD_SIGN)
    expect(signs({ ...draftOf(ROPE_BRIDGE), pack: 'architecture' })).not.toContain(CLOUD_SIGN)
  })

  it('names those files as the page of the packs names them under its steps: in the order of each list, the file of the labels in a sentence that says its packs and no other cloud pack, the test of the left bar in a sentence that says its families and no other family of the left bar, and no file of the art', () => {
    const page = readFileSync(`${ROOT}builtin/README.md`, 'utf8')
    const part = page.slice(page.indexOf('A shape of a cloud pack'), page.indexOf('### Names and ids')).replace(/\s+/g, ' ')
    const pathsOf = (words: string): string[] => [...words.matchAll(/`([a-z0-9]+\/[^`]+)`/g)].map(([, path]) => path)
    const sentencesOf = (file: string): string[] => part.split(/(?<=\.) (?=[A-Z])/).filter((sentence) => pathsOf(sentence).includes(file))
    expect(pathsOf(part)).toEqual([...TURNED.cloud, LABELS_LISTED.file, BAR_LISTED.file, TURNED.walks, ...TURNED.newest.map(({ file }) => file)])
    expect(sentencesOf(TURNED.walks).filter((sentence) => pathsOf(sentence).length === 1)).toHaveLength(1)
    const [labels, ...moreOfLabels] = sentencesOf(LABELS_LISTED.file)
    expect(moreOfLabels).toEqual([])
    expect(cloudMakers().map((pack) => pack.id).filter((id) => labels.includes(`\`${id}\``)).toSorted()).toEqual([...LABELS_LISTED.packs].toSorted())
    const [bar, ...moreOfBar] = sentencesOf(BAR_LISTED.file)
    const says = (family: string): boolean => new RegExp(`(^|[^A-Za-z])${family.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}($|[^A-Za-z])`).test(bar)
    expect(moreOfBar).toEqual([])
    expect(FACTORY_SECTIONS.filter(says).toSorted()).toEqual([...BAR_LISTED.families].toSorted())
    expect(pathsOf(part).filter((path) => path.startsWith('src/art/'))).toEqual([])
  })

  it('names files that are on the disk, the two allowances by the rows that they hold, the page by its count and no file twice', () => {
    const paths = [...TURNED.kept, ...TURNED.examples, ...TURNED.allowances.map(({ file }) => file), ...TURNED.cloud, LABELS_LISTED.file, BAR_LISTED.file, TURNED.walks, ...TURNED.newest.map(({ file }) => file), TURNED.counted, TURNED.drawn, 'builtin/README.md', 'builtin/gcp/README.md']
    for (const path of paths) expect(existsSync(`${ROOT}${path}`), path).toBe(true)
    for (const { file, row } of TURNED.allowances) expect(readFileSync(`${ROOT}${file}`, 'utf8'), file).toContain(`'${row}': `)
    expect(readFileSync(`${ROOT}${TURNED.counted}`, 'utf8').split(`${drawableConcepts().length} `).length - 1).toBeGreaterThanOrEqual(2)
    expect(new Set(paths).size).toBe(paths.length)
  })
})

describe('which typing a draft moves', () => {
  const NOWHERE: Asked = { library: undefined, search: undefined, operation: undefined }
  const shape = (id: string): { id: string; name: string } => ({ id, name: id.toUpperCase() })
  const steady = { id: 'new', shared: [], ofAMaker: (id: string) => id.startsWith('maker-'), clock: () => 0 }

  it('asks every beginning of the name, of the label and of their later words, and every word of the hint whole, each once', () => {
    expect(typingsFor({ name: 'Ab Cd', label: 'Cd', hint: 'Keeps cd, and more' })).toEqual(['a', 'ab', 'ab c', 'ab cd', 'c', 'cd', 'keeps', 'and', 'more'])
  })

  it('asks of the typings of other shapes those that the shape may answer: each word begins a word of its name, its label, its hint or its everyday words', () => {
    const lockedLine = { name: 'Made-up Locked Line', label: 'Locked Line', hint: 'A made-up tunnel', words: 'mul' }
    expect(typingsShared(lockedLine, ['Line Maker', 'Tunnel Up', 'Other Thing'])).toEqual(['line m', 'line ma', 't', 'tu', 'tun', 'tunn', 'tunne', 'tunnel u', 'tunnel up', 'u'])
  })

  it('says one line where typings of one door led to one shape and lead now to another: what led, what leads now, and whether a pair is typed or a person rules', () => {
    const before = (typed: string): Asked => ({ ...NOWHERE, library: typed.startsWith('a') ? shape('maker-one') : undefined, search: shape('old'), operation: typed === 'b' ? shape('other') : undefined })
    const now = (typed: string): Asked => ({ ...NOWHERE, library: shape('new'), search: shape(typed === 'ab' ? 'new' : 'old'), operation: shape(typed === 'b' ? 'third' : 'new') })
    expect(movedLines({ ...steady, typings: ['a', 'ab', 'b'], before, now })).toEqual([
      'moves: in the Library: "a", "ab": MAKER-ONE (maker-one) -> this shape: a shape of a pack of a cloud maker led: a pair to type and to say.',
      'moves: in the search of an agent: "ab": OLD (old) -> this shape: no shape of a cloud maker led: a ruling of a person.',
      'moves: for a name in an operation, taken or suggested first: "b": OTHER (other) -> THIRD (third): no shape of a cloud maker led: a ruling of a person.',
      'moves: 3 typings asked by 3 doors in 0.0 seconds, 3 of this shape and 0 of other shapes that it may answer: 3 lines above; 3 of 9 answers are this shape where no shape led.',
      'moves: a typed row of a test may pin a typing that moved: the command cannot know which.',
      RUN_THE_WALKS,
    ])
  })

  it('says a shape that no longer leads anywhere, and that nothing moved where each typing leads to what it led to', () => {
    const before = (): Asked => ({ ...NOWHERE, operation: shape('old') })
    expect(movedLines({ ...steady, typings: ['a'], before, now: () => NOWHERE })[0]).toBe('moves: for a name in an operation, taken or suggested first: "a": OLD (old) -> no shape: no shape of a cloud maker led: a ruling of a person.')
    expect(movedLines({ ...steady, typings: ['a'], shared: ['b'], before, now: before })).toEqual(['moves: 2 typings asked by 3 doors in 0.0 seconds, 1 of this shape and 1 of other shapes that it may answer: nothing moved; 0 of 6 answers are this shape where no shape led.', RUN_THE_WALKS])
  })

  it('stops past its seconds and says how many typings it asked', () => {
    let at = 0
    const lines = movedLines({ ...steady, typings: ['a', 'b', 'c'], before: () => NOWHERE, now: () => NOWHERE, clock: () => (at += 25_000) })
    expect(lines).toEqual(['moves: STOPPED: more than 60 seconds passed after 2 of 3 typings: the rest was not asked.', 'moves: 2 typings asked by 3 doors in 100.0 seconds, 3 of this shape and 0 of other shapes that it may answer: nothing moved; 0 of 6 answers are this shape where no shape led.', RUN_THE_WALKS])
  })

  it('holds a draft that is laid into the folder of a cloud pack once in the table of the products, with no word of its own, in the set that its order gives; a draft of another folder stands in no table', async () => {
    const laid = draftOf(TIDE_TABLE)
    const table = await tableWith(laid)
    const ofThePack = table.MAKER_SHAPES.map(([id]) => id).filter((id) => id.startsWith('gcp-'))
    expect(table.MAKER_SHAPES.filter(([id]) => id === laid.id)).toEqual([[laid.id, []]])
    expect(table.PRODUCT_SHAPES.filter((id) => id !== laid.id)).toEqual(PRODUCTS.PRODUCT_SHAPES)
    expect(table.PRODUCT_SHAPES.filter((id) => id === laid.id)).toHaveLength(1)
    expect(table.makerTableFaults()).toEqual([])
    // It begins no set, so it is of the set of the shape that its order puts it behind.
    expect(table.makerSetOf(laid.id)).toEqual(PRODUCTS.makerSetOf(ofThePack[ofThePack.indexOf(laid.id) - 1] ?? ''))
    expect(table.makerSetOf(laid.id)).not.toBeUndefined()
    expect([PRODUCTS.aProductGivesWay(laid.id, 'tide'), table.aProductGivesWay(laid.id, 'tide')]).toEqual([false, true])
    expect([table.aProductGivesWay('gcp-apigee', 'apigee'), table.aProductGivesWay('gcp-apigee', 'tide')]).toEqual([false, true])
    // “cdn” is the own word of another product: a label of several words that holds it leads where it is typed whole.
    const labelOf = (id: string): string | undefined => (id === laid.id ? 'Made-up CDN' : undefined)
    expect(['made-up cdn', 'made-up cd', 'made-up'].map((typed) => table.aWholeLabelLeads(typed, labelOf)(laid.id))).toEqual([true, false, false])
    const elsewhere = await tableWith({ ...laid, pack: 'architecture' })
    expect(elsewhere.PRODUCT_SHAPES).toEqual(PRODUCTS.PRODUCT_SHAPES)
    expect(elsewhere.makerSetOf(laid.id)).toBeUndefined()
  })

  it('holds a draft whose order stands behind the last shape of its folder as the newest shape of its pack, in the last set of the pack', async () => {
    const folder = `${ROOT}builtin/gcp/shapes/`
    const orders = readdirSync(folder).filter((file) => file.endsWith('.json')).map((file) => (JSON.parse(readFileSync(`${folder}${file}`, 'utf8')) as { order: number }).order)
    const newest = draftOf(TIDE_TABLE, { order: Math.max(...orders) + 10 })
    const table = await tableWith(newest)
    const sets = table.MAKER_SETS.find(([pack]) => pack === 'gcp')?.[1] ?? []
    expect(table.MAKER_SHAPES.at(-1)).toEqual([newest.id, []])
    expect(table.makerSetOf(newest.id)).toEqual({ pack: 'gcp', set: sets.length })
    expect(table.PRODUCT_SHAPES[table.PRODUCT_SHAPES.indexOf(newest.id) - 1]).toBe(PRODUCTS.MAKER_SHAPES.at(-1)?.[0])
  })

  it('names the file of the labels that a search lists among those of a hand for a shape of the packs whose shapes it lists, and for a shape of no other cloud pack: the line says the count of the files that it names', () => {
    const rows = readFileSync(`${ROOT}${LABELS_LISTED.file}`, 'utf8')
    const pathsIn = (line: string): string[] => [...line.matchAll(/src\/\S+?\.(?:ts|json)/g)].map(([path]) => path)
    for (const { id: pack } of cloudMakers()) {
      const hand = of(said({ ...draftOf(TIDE_TABLE), pack }), 'hand')
      const listed = (LABELS_LISTED.packs as readonly string[]).includes(pack)
      expect(pathsIn(hand[0]), pack).toEqual(listed ? [...TURNED.cloud, LABELS_LISTED.file] : TURNED.cloud)
      expect(hand[0].includes(` typed in each of ${pathsIn(hand[0]).length} files: `), pack).toBe(pathsIn(hand[0]).length > 1)
      expect(hand[0].includes(` typed in ${TURNED.cloud[0]}: `), pack).toBe(pathsIn(hand[0]).length === 1)
      expect(hand.filter((line) => line.includes(LABELS_LISTED.file)), pack).toHaveLength(listed ? 1 : 0)
      expect(rows.includes(`['${pack} `), pack).toBe(listed)
    }
    expect(LABELS_LISTED.packs.filter((pack) => rows.includes(`['${pack} `))).toHaveLength(LABELS_LISTED.packs.length)
  })

  it('writes no file: no source of the command calls a function that writes', () => {
    for (const file of ['shapeOwes.ts', 'shapeMoves.ts', 'shapeAsked.ts', 'shapeDrafts.ts']) {
      expect(readFileSync(`${ROOT}src/testing/${file}`, 'utf8'), file).not.toMatch(/\b(write|append|mkdir|unlink|rm|rename|copy)\w*\(/i)
    }
  })
})

describe('which typing a draft moves, asked of the catalogue with the draft laid in', () => {
  const PAIR = 'a shape of a pack of a cloud maker led: a pair to type and to say.'
  const RULING = 'no shape of a cloud maker led: a ruling of a person.'
  const AS_ITS_ROW = 'moves: the draft is laid in as the table of the products reads it from its folder: at the place of its order in its pack, with no word of its own.'

  it('says for a draft of a pack of a cloud maker that it is laid in with its row, each typing that moved under its door, how much it asked, and last that the walks are to be run', async () => {
    const tideTable = draftOf(TIDE_TABLE)
    const laid = await laidIn(tideTable)
    const lines = of(said(tideTable, undefined, laid), 'moves')
    const moved = lines.slice(1, -3)
    expect(lines[0]).toBe(AS_ITS_ROW)
    expect((await import('../model/productShapes')).PRODUCT_SHAPES).toContain(tideTable.id)
    expect(PRODUCTS.PRODUCT_SHAPES).not.toContain(tideTable.id)
    for (const line of moved) expect(line).toMatch(/^moves: (in the Library|in the search of an agent|for a name in an operation, taken or suggested first): "[^"]+"(, "[^"]+")*: .+ \(\S+\) -> (this shape|no shape|.+ \(\S+\)): [^:]+: [^:]+\.$/)
    // The name typed whole found a shape of Google Cloud before, and a typing that begins with “cloud” a shape of no maker.
    expect(moved.filter((line) => line.startsWith('moves: in the search of an agent: ') && line.includes(`"${TIDE_TABLE.said.name.toLowerCase()}"`) && line.endsWith(` -> this shape: ${PAIR}`))).toHaveLength(1)
    expect(moved.some((line) => line.endsWith(` -> this shape: ${RULING}`))).toBe(true)
    const [, asked, own, shared] = /^moves: (\d+) typings asked by 3 doors in \d+\.\d seconds, (\d+) of this shape and (\d+) of other shapes that it may answer: (\d+) lines above; \d+ of (\d+) answers are this shape where no shape led\.$/.exec(lines.at(-3) ?? '') ?? []
    expect([Number(own), Number(asked) - Number(own), Number(shared) > 0]).toEqual([typingsFor(TIDE_TABLE.said).length, Number(shared), true])
    expect([lines.at(-3)?.includes(`: ${moved.length} lines above; `), lines.at(-3)?.includes(` of ${Number(asked) * 3} answers `)]).toEqual([true, true])
    expect(lines.slice(-2)).toEqual(['moves: a typed row of a test may pin a typing that moved: the command cannot know which.', RUN_THE_WALKS])
    expect(lines.join(' ')).not.toContain('STOPPED')
  })

  it('says the two rows of the labels that a search lists, as it lists them with the draft laid in: the label, then the label behind the word of its pack', async () => {
    const keyLedger = draftOf(KEY_LEDGER)
    const rows = of(said(keyLedger, undefined, await laidIn(keyLedger)), 'hand').at(-1) ?? ''
    expect(rows.startsWith("hand: the two rows of src/api/makerLabelsListed.test.ts, as the search lists them with this shape laid: ['sqs', 'aws-simple-queue-service', "), rows).toBe(true)
    expect(rows).toMatch(/\], \['gcp sqs', 'gcp-made-up-key-ledger', '[a-z0-9-]+', '[a-z0-9-]+'\],$/)
  })

  it('lays a draft of another pack as its file alone, and says no row of a label for it', async () => {
    const elsewhere = { ...draftOf(TIDE_TABLE), pack: 'architecture' }
    const lines = said(elsewhere, undefined, await laidIn(elsewhere))
    expect(of(lines, 'moves')).not.toContain(AS_ITS_ROW)
    expect(of(lines, 'moves').at(-1)).toBe(RUN_THE_WALKS)
    expect(of(lines, 'hand').join(' ')).not.toContain(LABELS_LISTED.file)
    expect((await import('../model/productShapes')).PRODUCT_SHAPES).toEqual(PRODUCTS.PRODUCT_SHAPES)
  })

  it('says nothing of typings where no second catalogue is handed', () => {
    expect(of(said(draftOf(TIDE_TABLE)), 'moves')).toEqual([])
  })
})

describe('the drafts under builtin', () => {
  const laidAlready = (id: string): string => `file: a shape of the id ${id} is laid already: a draft is a file whose id ${KEPT_IDS} does not hold.`
  const tideTable = draftOf(TIDE_TABLE)
  const packs = [{ id: 'gcp', manifest: '{}', shapes: [{ id: 'gcp-cloud-run', text: '{}' }, { id: tideTable.id, text: tideTable.text }] }]
  const kept = new Set(['gcp-cloud-run'])

  it('are the shape files whose id the kept list of ids does not hold', () => {
    expect(draftsAmong(packs, kept)).toEqual([tideTable])
    expect(laidAmong(packs, kept)).toEqual([{ id: 'gcp', manifest: '{}', shapes: [{ id: 'gcp-cloud-run', text: '{}' }] }])
    expect(laidWith(packs, kept, tideTable)).toEqual(packs)
    expect(laidWith(packs, kept, { pack: 'no-such-pack', id: 'x', text: '{}' })).toEqual(laidAmong(packs, kept))
  })

  it('are told by the kept list that a command writes, and the model of this file reads none of them', () => {
    expect(KEPT_IDS).toBe('src/model/kept/shape-ids.txt')
    expect(keptIds().has('gcp-cloud-run')).toBe(true)
    expect(draftsAmong(shippedPacks(), keptIds())).toEqual([])
  })

  it('are not the files whose id the kept list holds, whatever such a file says: the command says in one line that its shape is laid', () => {
    const laid = draft('gcp-cloud-run', TIDE_TABLE.said)
    expect(draftsAmong([{ id: laid.pack, manifest: '{}', shapes: [{ id: laid.id, text: laid.text }] }], keptIds())).toEqual([])
    expect(said(laid)).toEqual([laidAlready(laid.id)])
  })

  it('are none of the shape files that the app has: each of them is told that its shape is laid', () => {
    const files = shippedPacks().flatMap((pack) => pack.shapes.map((file) => ({ pack: pack.id, id: file.id, text: file.text })))
    expect(files.map((file) => file.id)).toContain('gcp-cloud-run')
    expect(files.filter((file) => said(file).join('\n') !== laidAlready(file.id)).map((file) => file.id)).toEqual([])
  })

  it('prints what each draft that lies in a folder owes; with none, one line where the command of package.json runs', async () => {
    const lying = await vi.importActual<typeof import('../packs/shipped')>('../packs/shipped')
    const drafts = draftsAmong(lying.shippedPacks(), keptIds())
    const lines: string[] = []
    for (const one of drafts) lines.push(`builtin/${one.pack}/shapes/${one.id}.json`, ...said(one, process.env.SHAPE_TWIN, await laidIn(one)).map((line) => `  ${line}`))
    // Under `npm run`, npm says which script of package.json runs.
    const asked = process.env.npm_lifecycle_event === 'shape:owes'
    if (lines.length === 0 && asked) lines.push(`No draft: every shape file under builtin stands in ${KEPT_IDS}.`)
    if (lines.length > 0) process.stdout.write(`${lines.join('\n')}\n`)
    for (const line of lines) expect(line).not.toContain('\n')
    // Each draft is asked for a minute at the most, and its catalogue is loaded first.
  }, 300_000)
})
