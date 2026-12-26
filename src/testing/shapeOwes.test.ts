import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { drawableConcepts, signOf } from '../art/grammar'
import { CONCEPTS, conceptById } from '../model/defaults'
import { shippedPacks } from '../packs/shipped'
import { takePack } from '../packs/take'
import { draftsAmong, KEPT_IDS, keptIds, laidAmong } from './shapeDrafts'
import type { Draft } from './shapeDrafts'
import { handedFor, owes, TURNED } from './shapeOwes'

/**
 * What a new shape owes, said from its file alone: `npm run shape:owes` runs this file. Lay a draft at
 * builtin/<pack>/shapes/<id>.json, touch nothing else, and the last row prints one line a finding: what the
 * reader makes of the file, who wears its sign, what its name finds today, which services of AWS run as it and
 * what a command and a hand will turn. With the variable `SHAPE_TWIN` set to the id or the name of a service
 * of AWS, the command says whether that service runs the same. Nothing is written.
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

/** The draft of a made-up service, with the words that a row adds to its file. */
const draftOf = (service: MadeUp, more: Record<string, unknown> = {}): Draft => draft(service.id, { ...service.said, ...more })

/**
 * What a draft owes, the file read by the loader of a pack on the road of the packs that come with the app. A
 * test names that road here; of the sources, the model alone does.
 */
function said(draft: Draft, twin?: string): string[] {
  const handed = handedFor(draft)
  return owes(draft, handed && takePack(handed.found, 'shipped', handed.lists), twin)
}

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
    for (const { id, said: { name } } of [TIDE_TABLE, KEY_LEDGER, MOAT, ROPE_BRIDGE, CRYSTAL_BALL]) {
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
    expect(of(inFactory, 'hand')[0]).toBe('hand: two allowances are typed: the row "Shape pack" of e2e/examples-read.spec.ts and the row "factory-pack" of src/model/saysWorkCensus.test.ts.')
    const outside = said(draftOf(TIDE_TABLE))
    expect(of(outside, 'made').slice(1)).toEqual(['made: its family Architecture is none of the factory: the example "Shape pack", its kept texts and the two typed allowances stay.', counted])
    expect(of(outside, 'hand').join(' ')).not.toContain('docs/extensions.md')
  })

  it('names for a shape of a pack of a cloud maker every file in which a hand types a row or a count, and two more where its family is one of the left bar\'s', () => {
    const cloud = `hand: a shape of a pack of a cloud maker needs a row or a count typed in each of ${TURNED.cloud.length} files: ${TURNED.cloud.join(', ')}: in each, find the newest shape of the pack and do the same.`
    expect(of(said(draftOf(TIDE_TABLE)), 'hand')).toEqual([cloud])
    expect(of(said(draftOf(MOAT, { glyph: 'tornado' })), 'hand').slice(1)).toEqual([cloud, `hand: its family Access and safety is one of the left bar's: a count is typed in ${TURNED.bar.join(' and ')} too.`])
    const elsewhere = said({ ...draftOf(TIDE_TABLE), pack: 'architecture' })
    expect(of(elsewhere, 'made')[0]).toContain('builtin/architecture/README.md')
    expect(of(elsewhere, 'hand')).toEqual([])
  })

  it('names those files as the page of the packs names them under its steps: the same paths in the same order, the two of the left bar after the words that say so', () => {
    const page = readFileSync(`${ROOT}builtin/README.md`, 'utf8')
    const sentence = page.slice(page.indexOf('A shape of a cloud pack'), page.indexOf('### Names and ids'))
    const [always, bar, ...more] = sentence.split('where its family is one of the left bar')
    const pathsOf = (words: string): string[] => [...words.matchAll(/`([a-z0-9]+\/[^`]+)`/g)].map(([, path]) => path)
    expect(more).toEqual([])
    expect([pathsOf(always), pathsOf(bar)]).toEqual([TURNED.cloud, TURNED.bar])
    expect(pathsOf(always).length).toBeGreaterThan(0)
  })

  it('names files that are on the disk, the two allowances by the rows that they hold, the page by its count and no file twice', () => {
    const paths = [...TURNED.kept, ...TURNED.examples, ...TURNED.allowances.map(({ file }) => file), ...TURNED.cloud, ...TURNED.bar, TURNED.counted, TURNED.drawn, 'builtin/README.md', 'builtin/gcp/README.md']
    for (const path of paths) expect(existsSync(`${ROOT}${path}`), path).toBe(true)
    for (const { file, row } of TURNED.allowances) expect(readFileSync(`${ROOT}${file}`, 'utf8'), file).toContain(`'${row}': `)
    expect(readFileSync(`${ROOT}${TURNED.counted}`, 'utf8').split(`${drawableConcepts().length} `).length - 1).toBeGreaterThanOrEqual(2)
    expect(new Set(paths).size).toBe(paths.length)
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
    const lines = drafts.flatMap((one) => [`builtin/${one.pack}/shapes/${one.id}.json`, ...said(one, process.env.SHAPE_TWIN).map((line) => `  ${line}`)])
    // Under `npm run`, npm says which script of package.json runs.
    const asked = process.env.npm_lifecycle_event === 'shape:owes'
    if (lines.length === 0 && asked) lines.push(`No draft: every shape file under builtin stands in ${KEPT_IDS}.`)
    if (lines.length > 0) process.stdout.write(`${lines.join('\n')}\n`)
    for (const line of lines) expect(line).not.toContain('\n')
  })
})
