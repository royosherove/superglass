import * as fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { lay, opened, openedUntil } from '../../server/packInstall/testing/laid'
import type { Laid } from '../../server/packInstall/testing/laid'
import { listPacks } from '../../server/packs'
import { LEFT_SAYS, MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import { PLAN_SAYS } from '../../src/extend/packs/planMembers'
import { checkedFirst, firings, IN_WORKSPACE_FIRST, NOT_ADDED_FIRST, NOTHING_KEPT, RULE_ALSO, RULE_SAYS, VIEW_SAYS } from '../../src/extend/packs/testing/potteryMembers'
import { fileEndsRead } from '../../src/model/fileEnds'
import { markWritten } from '../../src/model/formatMarks'
import { NAME } from '../../src/name.mjs'
import { EXIT } from '../errors'
import type { Io } from '../io'
import { run } from '../run'

/**
 * `pack check` of a pack in a folder of this computer that says that it brings extensions: each view and rule
 * of its folder "extensions" is said in a line of its own, a file that the door refuses is said as left out,
 * and nothing is added or written. No other verb opens such a file.
 */

const [END] = fileEndsRead('extension')
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><circle cx="4" cy="4" r="3"/></svg>'
const KILN = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const VIEW_FILE = `x-firings${END}`
const RULE_FILE = `x-checked-first${END}`
const REFUSED_FILE = `x-glazes${END}`
const MEMBERS: { [name: string]: Laid } = { [VIEW_FILE]: JSON.stringify(firings()), [RULE_FILE]: JSON.stringify(checkedFirst()), [REFUSED_FILE]: '{ not json' }

const RULE_LINE = `  Rule "Checked first" (x-checked-first): ${NOT_ADDED_FIRST} ${RULE_SAYS} ${RULE_ALSO}`
const VIEW_LINE = `  View "Firings" (x-firings): ${NOT_ADDED_FIRST} ${VIEW_SAYS}`
const REFUSED_LINE = `  Left out: "extensions/${REFUSED_FILE}" was left: This is not an extension: the text is not JSON.`
const PLAIN_LINE = `  Views and rules: 1 view and 1 rule. ${NAME.command} pack install asks before it adds them.`
/** What the list before an install says besides. */
const COUNT_LINE = `  Left out: ${LEFT_SAYS.extensionsNotAdded(3)}`

let root: string
let made = 0

beforeAll(() => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pottery-members-'))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

function fresh(name: string): string {
  made += 1
  const folder = path.join(root, `${name}-${made}`)
  fs.mkdirSync(folder)
  return folder
}

/** A pack with one shape and one picture in `folder`; `key` is what its small file says under "extensions", and `extensions` what lies under that name. */
function pack(folder: string, { key = { contract: 1 }, extensions = MEMBERS, shape = true }: { key?: Record<string, unknown> | null; extensions?: Laid | null; shape?: boolean } = {}): string {
  const brings = { ...(shape && { shapes: { contract: 1 }, icons: { contract: 1 } }), ...(key !== null && { extensions: key }) }
  return lay(folder, {
    [PACK_FILE]: JSON.stringify({ format: markWritten('pack'), version: 1, name: 'Pottery', brings }),
    ...(shape && { shapes: { 'kiln.json': KILN }, icons: { 'wheel.svg': SVG } }),
    ...(extensions !== null && { extensions }),
  })
}

interface Ran {
  code: number
  out: string[]
  err: string
}

/** Runs `pack` with these arguments, with nobody at a terminal. */
async function ran(args: string[]): Promise<Ran> {
  const said: string[] = []
  const io: Io = { out: (text) => said.push(`out ${text}`), err: (text) => said.push(`err ${text}`), outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: root, home: root }
  const code = await run(['pack', ...args], io)
  const of = (stream: string): string => said.filter((text) => text.startsWith(stream)).map((text) => text.slice(4)).join('\n')
  return { code, out: of('out').split('\n'), err: of('err') }
}

/** What `pack` says with these arguments, and the names of the files that it opened in a folder "extensions". */
async function ranCounting(args: string[]): Promise<Ran & { openedOfExtensions: string[] }> {
  const { files, answer } = await openedUntil(() => ran(args))
  return { ...answer, openedOfExtensions: files.filter(({ file }) => file.endsWith(END)).map(({ file }) => path.basename(file)).sort() }
}

interface CheckedJson {
  packs: { id: string; left: string[]; extensions?: { id: string; kind: string; name: string; says: string }[] }[]
}
const jsonOf = (answer: Ran): CheckedJson => JSON.parse(answer.out.join('\n')) as CheckedJson

describe(`${NAME.command} pack check of a pack that says that it brings extensions`, () => {
  it('says each view and rule in a line of its own after the facts of the card, their count under them and then a refused file, and ends with exit 1', async () => {
    const checked = await ran(['check', pack(path.join(fresh('from'), 'pottery'))])
    expect(checked.out.slice(checked.out.indexOf('  Samples: "Kiln".'))).toEqual([
      '  Samples: "Kiln".',
      RULE_LINE,
      VIEW_LINE,
      PLAIN_LINE,
      REFUSED_LINE,
      `${NAME.display} takes this pack, but not everything in it: see the 1 line that begins with Left out.`,
    ])
    expect(checked.code).toBe(EXIT.failed)
  })

  it('of a pack whose files are each read says the count as a plain line, nothing as left out, and ends with exit 0', async () => {
    const { [REFUSED_FILE]: _refused, ...clean } = MEMBERS
    const folder = pack(path.join(fresh('from'), 'pottery'), { extensions: clean })
    const checked = await ran(['check', folder])
    expect(checked.out.slice(-4)).toEqual([RULE_LINE, VIEW_LINE, PLAIN_LINE, `${NAME.display} takes this pack.`])
    expect(checked.code).toBe(EXIT.ok)
    const json = await ran(['check', folder, '--json'])
    expect([json.code, jsonOf(json).packs[0]]).toEqual([EXIT.ok, expect.objectContaining({ taken: true, left: [], extensionsSaid: PLAIN_LINE.trim().slice('Views and rules: '.length) })])
    const page = await ran(['check', folder, '--page'])
    expect([page.code, page.err]).toEqual([EXIT.ok, ''])
  })

  it('says one view alone as it', async () => {
    const checked = await ran(['check', pack(path.join(fresh('from'), 'pottery'), { extensions: { [VIEW_FILE]: JSON.stringify(firings()) } })])
    expect(checked.out.at(-2)).toBe(`  Views and rules: 1 view. ${NAME.command} pack install asks before it adds it.`)
    expect(checked.code).toBe(EXIT.ok)
  })

  /** The lines of a check of a pack with these files of extensions that say what was left out, and its exit code. */
  async function leftOf(extensions: { [name: string]: Laid }, key?: Record<string, unknown> | null): Promise<{ code: number; left: string[]; out: string[] }> {
    const { code, out } = await ran(['check', pack(path.join(fresh('from'), 'pottery'), { extensions, ...(key !== undefined && { key }) })])
    return { code, out, left: out.filter((line) => line.startsWith('  Left out: ')).map((line) => line.slice('  Left out: '.length)) }
  }
  const view = (id: string, over: Record<string, unknown> = {}): { [name: string]: string } => ({ [`${id}${END}`]: JSON.stringify({ ...firings(id), ...over }) })

  it('says how many files of the folder have no name of an extension file, but for one that begins with a dot, and ends with exit 1', async () => {
    const { code, left, out } = await leftOf({ ...view('x-firings'), 'x-costs.json': '{}', [`x-glazes${END.toUpperCase()}`]: '{}', '.DS_Store': '' })
    expect([code, left]).toEqual([EXIT.failed, [MEMBER_LEFT.misnamed(2)]])
    expect(out).toContain(`  Views and rules: 1 view. ${NAME.command} pack install asks before it adds it.`)
    expect(await leftOf({ ...view('x-firings'), '.DS_Store': '' })).toMatchObject({ code: EXIT.ok, left: [] })
  })

  it('says a key at the top of a file that the reader of extensions passes over as a plain line, and ends with exit 0', async () => {
    const { code, left, out } = await leftOf(view('x-firings', { colour: 'red' }))
    expect([code, left]).toEqual([EXIT.ok, []])
    expect(out).toContain(`  "extensions/x-firings${END}": Ignored the unknown property "colour".`)
  })

  it('leaves out a view with the name of one that the app ships, and the second of one name, in the words of an install, and ends with exit 1', async () => {
    const { code, left, out } = await leftOf({ ...view('x-firings'), ...view('x-more', { name: 'Bottleneck' }), ...view('x-twice') })
    expect([code, left]).toEqual([EXIT.failed, [`View "Bottleneck" (x-more): ${PLAN_SAYS.shipsName}`, `View "Firings" (x-twice): ${PLAN_SAYS.earlierName}`]])
    expect(out).toContain(`  Views and rules: 1 view. ${NAME.command} pack install asks before it adds it.`)
    expect(out.filter((line) => line.startsWith('  View '))).toEqual([VIEW_LINE])
  })

  it('says how many extension files lie in a pack whose pack file does not say that it brings them, and how it says so, and ends with exit 1', async () => {
    const { code, left } = await leftOf(MEMBERS, null)
    expect([code, left]).toEqual([EXIT.failed, [MEMBER_LEFT.notSaid(3)]])
    expect(MEMBER_LEFT.notSaid(3)).toBe('3 extension files in its folder "extensions" were passed over: superglass-pack.json does not say that the pack brings them. Put "extensions": { "contract": 1 } under "brings".')
    expect(await leftOf({ 'notes.txt': 'Fired at dusk.' }, null)).toMatchObject({ code: EXIT.ok, left: [] })
  })

  it('more files than a pack brings: the ones that were read are counted, the rest is left out, and it ends with exit 1', async () => {
    const thirteen = Object.fromEntries(Array.from({ length: PACK_LIMITS.extensionFiles + 1 }, (_, at) => [`x-kiln-${at}${END}`, JSON.stringify(firings(`x-kiln-${at}`, `Firings ${at}`))]))
    const checked = await ran(['check', pack(path.join(fresh('from'), 'pottery'), { extensions: thirteen })])
    expect(checked.out.slice(-3)).toEqual([
      `  Views and rules: ${PACK_LIMITS.extensionFiles} views. ${NAME.command} pack install asks before it adds them.`,
      `  Left out: ${LEFT_SAYS.manyExtensions(1)}`,
      `${NAME.display} takes this pack, but not everything in it: see the 1 line that begins with Left out.`,
    ])
    expect(checked.code).toBe(EXIT.failed)
  })

  it('--json has the key "extensions" on the pack: the id, the kind, the name and what each adds', async () => {
    const [pottery] = jsonOf(await ran(['check', pack(path.join(fresh('from'), 'pottery')), '--json'])).packs
    expect(pottery.extensions).toEqual([
      { id: 'x-checked-first', kind: 'rule', name: 'Checked first', says: `${NOT_ADDED_FIRST} ${RULE_SAYS} ${RULE_ALSO}` },
      { id: 'x-firings', kind: 'view', name: 'Firings', says: `${NOT_ADDED_FIRST} ${VIEW_SAYS}` },
    ])
    expect(pottery.left).toEqual([REFUSED_LINE.slice('  Left out: '.length)])
  })

  it('opens one file for each that counts, and writes nothing into the folder that it reads', async () => {
    const folder = pack(path.join(fresh('from'), 'pottery'))
    const before = fs.readdirSync(folder, { recursive: true }).sort()
    const checked = await ranCounting(['check', folder])
    expect(checked.openedOfExtensions).toEqual([RULE_FILE, VIEW_FILE, REFUSED_FILE].sort())
    expect(fs.readdirSync(folder, { recursive: true }).sort()).toEqual(before)
  })

  it('inside a folder of packs the lines stand under their own pack, and a pack that does not say the key has no key and one line', async () => {
    const several = fresh('several')
    pack(path.join(several, 'bowls'), { key: null })
    pack(path.join(several, 'pottery'))
    const checked = await ranCounting(['check', several])
    const at = (line: string): number => checked.out.indexOf(line)
    expect(at('"bowls": "Pottery"')).toBeLessThan(at('"pottery": "Pottery"'))
    expect(at('"pottery": "Pottery"')).toBeLessThan(at(RULE_LINE))
    expect(checked.out.filter((line) => line.includes('extension') || line.includes('x-') || line.includes('Views and rules'))).toEqual([`  Left out: ${MEMBER_LEFT.notSaid(3)}`, RULE_LINE, VIEW_LINE, PLAIN_LINE, REFUSED_LINE])
    expect(checked.openedOfExtensions).toHaveLength(3)
    const packs = jsonOf(await ran(['check', several, '--json'])).packs
    expect(packs.map(({ id, extensions }) => [id, extensions?.length])).toEqual([['bowls', undefined], ['pottery', 2]])
  })

  it('a pack that does not say the key and holds such a folder: one line that counts its files, no key, and no file of the folder is opened', async () => {
    const folder = pack(path.join(fresh('from'), 'pottery'), { key: null })
    const checked = await ranCounting(['check', folder])
    expect(checked.out.filter((line) => line.includes('extension') || line.includes('x-'))).toEqual([`  Left out: ${MEMBER_LEFT.notSaid(3)}`])
    expect([checked.code, checked.openedOfExtensions]).toEqual([EXIT.failed, []])
    expect(jsonOf(await ran(['check', folder, '--json'])).packs[0]).not.toHaveProperty('extensions')
  })

  it('a pack with a fault that says the key: none of its files is opened, and no line and no key is laid', async () => {
    const folder = pack(path.join(fresh('from'), 'pottery'), { shape: false })
    const checked = await ranCounting(['check', folder])
    expect(checked.out.at(-1)).toBe(`${NAME.display} does not take this pack: 1 fault.`)
    expect(checked.out.filter((line) => line.includes('x-'))).toEqual([])
    expect(checked.openedOfExtensions).toEqual([])
    expect(jsonOf(await ran(['check', folder, '--json'])).packs[0]).not.toHaveProperty('extensions')
  })

  it('what else stands under the key names no file: with "files", "run" and "order" there the check opens the same, and says one line more that names the first of them', async () => {
    const plain = await ranCounting(['check', pack(path.join(fresh('from'), 'pottery'))])
    const outside = path.join(fresh('outside'), VIEW_FILE)
    fs.writeFileSync(outside, JSON.stringify(firings()))
    const wordy = await ranCounting(['check', pack(path.join(fresh('from'), 'pottery'), { key: { contract: 1, files: [outside, `../${PACK_FILE}`], run: outside, order: [REFUSED_FILE] } })])
    const BESIDE = '  Left out: Beside "contract", "brings.extensions" says "files" and 2 other keys: this app reads the contract alone there, and the rest was left.'
    expect(wordy.out).toEqual([...plain.out.slice(0, -1), BESIDE, plain.out.at(-1)!.replace('the 1 line that begins', 'the 2 lines that begin')])
    expect(wordy.out.join('\n')).not.toContain(path.basename(path.dirname(outside)))
    expect(wordy.openedOfExtensions).toEqual(plain.openedOfExtensions)
  })

  it.each<[string, Laid | null, string]>([
    ['no folder "extensions"', null, LEFT_SAYS.noFolder('extensions', MEMBER_LEFT.holds)],
    ['an empty one', {}, MEMBER_LEFT.none],
    ['only names that were left', { 'notes.txt': 'made up' }, MEMBER_LEFT.none],
  ])('a pack that says the key and holds no file that counts (%s) gets one line that begins Left out, and exit 1', async (_what, extensions, sentence) => {
    const checked = await ran(['check', pack(path.join(fresh('from'), 'pottery'), { extensions })])
    expect(checked.out.filter((line) => line.includes('Left out'))).toEqual([`  Left out: ${sentence}`, `${NAME.display} takes this pack, but not everything in it: see the 1 line that begins with Left out.`])
    expect(checked.code).toBe(EXIT.failed)
  })

  it('where the check says a line of that folder already (a file past its bytes), no second line is laid', async () => {
    const checked = await ran(['check', pack(path.join(fresh('from'), 'pottery'), { extensions: { [`x-heavy${END}`]: PACK_LIMITS.extensionBytes + 1 } })])
    expect(checked.out.filter((line) => line.includes('Left out:'))).toEqual([`  Left out: ${LEFT_SAYS.heavyExtensions(1)}`])
  })
})

describe(`${NAME.command} pack check of a folder "extensions" that holds what is no plain file`, () => {
  const mixed = (): string => pack(path.join(fresh('from'), 'pottery'), { extensions: { [VIEW_FILE]: JSON.stringify(firings()), [`x-away${END}`]: { link: VIEW_FILE }, [`x-pipe${END}`]: 'fifo', inner: {} } })
  const LINK_LINE = '1 link in its folder "extensions" was passed over: a pack brings its own files, and a link points at another place.'
  const NOT_PLAIN_LINE = `2 names in its folder "extensions" that are no plain file were passed over: an extension is a plain file <id>${END}.`

  it('says the links in one line and the other names that are no plain file in another, each by its count and none by its name', async () => {
    const folder = mixed()
    const checked = await ranCounting(['check', folder])
    expect(checked.out.filter((line) => line.includes('Left out:'))).toEqual([`  Left out: ${LINK_LINE}`, `  Left out: ${NOT_PLAIN_LINE}`])
    expect(checked.out.join('\n')).not.toMatch(/x-away|x-pipe|inner/)
    expect(checked.openedOfExtensions).toEqual([VIEW_FILE])
    expect(checked.code).toBe(EXIT.failed)
    const [pottery] = jsonOf(await ran(['check', folder, '--json'])).packs
    expect(pottery.left).toEqual([LINK_LINE, NOT_PLAIN_LINE])
  })

  it('says one of a kind as one, and no line where every name is a plain file', async () => {
    const one = await ran(['check', pack(path.join(fresh('from'), 'pottery'), { extensions: { [VIEW_FILE]: JSON.stringify(firings()), 'a-pipe': 'fifo' } })])
    expect(one.out.filter((line) => line.includes('passed over'))).toEqual([`  Left out: 1 name in its folder "extensions" that is no plain file was passed over: an extension is a plain file <id>${END}.`])
    const plain = await ran(['check', pack(path.join(fresh('from'), 'pottery'))])
    expect(plain.out.filter((line) => line.includes('passed over'))).toEqual([])
  })

  it('the list before an install says what its own look passed over, and not these lines beside it', async () => {
    const dry = await ran(['install', mixed(), '--dir', fresh('ws'), '--dry-run'])
    expect(dry.out.filter((line) => line.includes('passed over'))).toEqual(['  Left out: 1 link was passed over: a pack brings its own files, and a link points at another place.', '  Left out: 2 names of a kind that is no file were passed over.'])
  })
})

describe('the doors that open no file of a pack\'s extensions', () => {
  it('pack list and the list of the server open none of a pack that stands with its folder; a check of it opens one for each that counts', async () => {
    const workspace = fresh('ws')
    pack(path.join(workspace, 'packs', 'pottery'))
    const listed = await ranCounting(['list', '--dir', workspace])
    expect(listed.out.join('\n')).toContain('pottery')
    expect(listed.openedOfExtensions).toEqual([])
    let rows = listPacks(workspace)
    const files = opened(() => {
      rows = listPacks(workspace)
    })
    expect(files.filter(({ file }) => file.endsWith(END))).toEqual([])
    const [row] = rows.packs.filter(({ id }) => id === 'pottery')
    expect(row.left).toEqual([LEFT_SAYS.extensionsNotAdded(3)])
    expect(row).not.toHaveProperty('extensions')
    expect((await ranCounting(['check', path.join(workspace, 'packs', 'pottery')])).openedOfExtensions).toHaveLength(3)
  })

  it('the list before an install says the lines of the check for each with what the workspace keeps, and the count by its own line, opens one file for each that counts, and the install writes no file of the folder into the workspace', async () => {
    const workspace = fresh('ws')
    const kept = `${IN_WORKSPACE_FIRST} ${NOTHING_KEPT}`
    const NOBODY_ASKED = `1 view and 1 rule were not added: no person could be asked. A person can run the command at a terminal, or add each with File, Extensions, "Add from a file", or with ${NAME.command} extension add <file>.`
    const from = pack(path.join(fresh('from'), 'pottery'))
    const dry = await ranCounting(['install', from, '--dir', workspace, '--dry-run'])
    expect(dry.out.filter((line) => line.includes('extension') || line.includes('x-'))).toEqual([`${RULE_LINE} ${kept}`, `${VIEW_LINE} ${kept}`, REFUSED_LINE, COUNT_LINE])
    expect(fs.readdirSync(workspace)).toEqual([])
    const installed = await ranCounting(['install', from, '--dir', workspace, '--yes'])
    // Nobody sits at a terminal: the last line says that the view and the rule were not added, and how a person adds them.
    expect(installed.out.filter((line) => line.includes('extension') || line.includes('x-'))).toEqual([`${RULE_LINE} ${kept}`, `${VIEW_LINE} ${kept}`, REFUSED_LINE, COUNT_LINE, NOBODY_ASKED])
    // A file that the door refuses never refuses the pack and never turns the exit code of an install.
    expect([dry.openedOfExtensions.length, installed.openedOfExtensions.length, dry.code, installed.code]).toEqual([3, 3, EXIT.ok, EXIT.ok])
    const [listed] = jsonOf(await ran(['install', from, '--dir', workspace, '--dry-run', '--json'])).packs
    expect(listed.extensions?.map(({ id }) => id)).toEqual(['x-checked-first', 'x-firings'])
    const written = fs.readdirSync(path.join(workspace, 'packs', 'pottery'), { recursive: true }).sort()
    expect(written).toEqual(['icons', path.join('icons', 'wheel.svg'), 'shapes', path.join('shapes', 'kiln.json'), PACK_FILE].sort())
    expect(fs.readdirSync(workspace)).toEqual(['packs'])
  })

  it('one check of a folder of packs opens the files of 20 packs, 12 each, at the most', { timeout: 120_000 }, async () => {
    const several = fresh('several')
    const thirteen = Object.fromEntries(Array.from({ length: 13 }, (_, at) => [`x-kiln-${String(at).padStart(2, '0')}${END}`, JSON.stringify(firings(`x-kiln-${String(at).padStart(2, '0')}`))]))
    for (let at = 0; at < 22; at += 1) pack(path.join(several, `pottery-${String(at).padStart(2, '0')}`), { extensions: thirteen })
    const checked = await ranCounting(['check', several])
    expect(checked.openedOfExtensions).toHaveLength(20 * PACK_LIMITS.extensionFiles)
  })
})
