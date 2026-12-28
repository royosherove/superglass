import fs from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { registerBuiltInKinds } from '../../src/extend/builtInKinds'
import { workOf } from '../../src/extend/kinds'
import { LEFT_SAYS, MEMBER_LEFT } from '../../src/extend/packs/leftSays'
import { PACK_FILE, PACK_LIMITS } from '../../src/extend/packs/manifest'
import { checkedFirst, firings } from '../../src/extend/packs/testing/potteryMembers'
import { leftSaid } from '../../src/extend/packs/tree'
import { kindsWithRow } from '../../src/extend/ways'
import { fileEndsRead } from '../../src/model/fileEnds'
import { sha256Of } from '../linkedCopies'
import { bytesOf, readPack } from '../packs'
import { lookAt } from './look'
import type { Looked } from './look'
import { extensionsHeld, membersOfPack } from './packMembers'
import { foldersOpened, lay, opened, smallFile } from './testing/laid'
import type { Laid } from './testing/laid'

/**
 * The folder "extensions" of a pack in a folder of this computer, as a check reads it: each file that counts is
 * opened once, through the folder as it is held, and is a member or a sentence; nothing else of the folder is
 * opened.
 */

const [END] = fileEndsRead('extension')
const KILN = JSON.stringify({ name: 'Kiln', hint: 'Fires what the wheel made', group: 'Work and code', kind: 'box', size: { width: 100, depth: 80, height: 40 } })
const VIEW = JSON.stringify(firings())
const RULE = JSON.stringify(checkedFirst())
const VIEW_FILE = `x-firings${END}`
const RULE_FILE = `x-checked-first${END}`
const NOT_STAYED = '"extensions" of this pack did not stay the folder that was looked at while it was read: it was passed over.'

let root: string
let made = 0

/** The members of the pack in a folder, by a holding of its folder of extensions that is made for the one reading. */
const membersIn = (folder: string, bytesAt?: typeof bytesOf): ReturnType<typeof membersOfPack> => membersOfPack(extensionsHeld(folder), bytesAt)

beforeAll(async () => {
  root = fs.mkdtempSync(path.join(tmpdir(), 'pack-members-'))
  registerBuiltInKinds()
  await Promise.all(kindsWithRow().map((kind) => workOf(kind.id)))
})

afterAll(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

/** A pack "pottery" with one shape that says that it brings extensions, with `extensions` under that name. */
function pottery(extensions: Laid | null): string {
  made += 1
  return lay(path.join(root, `case-${made}`, 'pottery'), { [PACK_FILE]: smallFile('Pottery', 'shapes', 'extensions'), shapes: { 'kiln.json': KILN }, ...(extensions !== null && { extensions }) })
}

/** What was opened that is no opening of a folder: the folder of the pack and its folder of extensions are held, the rest are files. */
const filesOpened = (files: readonly { file: string; flags: unknown }[]): { file: string; flags: unknown }[] => files.filter((one) => !foldersOpened([one]).length)

/** The names of the files that were opened, without the folder that each was opened through. */
const namesOpened = (files: readonly { file: string; flags: unknown }[]): string[] => filesOpened(files).map(({ file }) => path.basename(file)).sort()

describe('the members of a pack in a folder of this computer', () => {
  it('a view, a rule and a file that the door refuses: two members, each with the SHA-256 of its bytes, and one sentence', () => {
    const folder = pottery({ [VIEW_FILE]: VIEW, [RULE_FILE]: RULE, [`x-glazes${END}`]: '{ not json' })
    const { members, left } = membersIn(folder)
    expect(members.map(({ member, sha256 }) => [member.extension.id, member.extension.kind, sha256])).toEqual([
      ['x-checked-first', 'rule', sha256Of(RULE)],
      ['x-firings', 'view', sha256Of(VIEW)],
    ])
    expect(left).toEqual([`"extensions/x-glazes${END}" was left: This is not an extension: the text is not JSON.`])
  })

  it('opens each file that counts once, following no link and waiting on no pipe, and opens no other name of the folder', () => {
    const folder = pottery({
      [VIEW_FILE]: VIEW,
      [RULE_FILE]: RULE,
      'notes.txt': VIEW,
      [`.x-hidden${END}`]: VIEW,
      [`x-linked${END}`]: { link: `../${PACK_FILE}` },
      [`x-pipe${END}`]: 'fifo',
      [`x-folder${END}`]: { [`x-inside${END}`]: VIEW },
      [`x-heavy${END}`]: PACK_LIMITS.extensionBytes + 1,
    })
    const asked: number[] = []
    const files = opened(() => membersIn(folder, (file, most, seen) => (asked.push(most), bytesOf(file, most, seen))))
    expect(namesOpened(files)).toEqual([RULE_FILE, VIEW_FILE])
    expect(asked).toEqual([PACK_LIMITS.extensionBytes, PACK_LIMITS.extensionBytes])
    // The two folders are opened too, each once: the pack's under its own name, and "extensions" through it, never by a name joined to the pack's.
    expect(foldersOpened(files).map(({ file }) => (file === folder ? 'the pack' : path.basename(file)))).toEqual(['the pack', 'extensions'])
    expect(foldersOpened(files).every(({ file, flags }) => file !== path.join(folder, 'extensions') && (Number(flags) & fs.constants.O_NOFOLLOW) !== 0)).toBe(true)
    for (const { file, flags } of filesOpened(files)) {
      expect(file.startsWith(path.join(folder, 'extensions'))).toBe(false)
      expect(Number(flags) & fs.constants.O_NOFOLLOW).toBe(fs.constants.O_NOFOLLOW)
      expect(Number(flags) & fs.constants.O_NONBLOCK).toBe(fs.constants.O_NONBLOCK)
    }
  })

  it('hands how many names of the folder are a link and how many are no plain file otherwise, by the one listing, and opens none of them', () => {
    const folder = pottery({ [VIEW_FILE]: VIEW, [`x-away${END}`]: { link: VIEW_FILE }, [`x-pipe${END}`]: 'fifo', inner: { [RULE_FILE]: RULE } })
    const read = membersIn(folder)
    expect(read.notFiles).toEqual({ links: 1, others: 2 })
    expect(read.members.map(({ member }) => member.extension.id)).toEqual(['x-firings'])
    expect(namesOpened(opened(() => membersIn(folder)))).toEqual([VIEW_FILE])
    expect(membersIn(pottery({ [`x-pipe${END}`]: 'fifo' }))).toEqual({ members: [], left: [MEMBER_LEFT.none], notFiles: { links: 0, others: 1 } })
    expect(membersIn(pottery({ [VIEW_FILE]: VIEW })).notFiles).toBeUndefined()
  })

  it('says how many plain files have no name of an extension file, and names that not every disk keeps or that two files share as in every folder of a pack; a name with a dot in front is not said', () => {
    const more = { 'notes.txt': 'Fired at dusk.', 'x-costs.json': VIEW, [`con${END}`]: VIEW, [`X-FIRINGS${END}`]: VIEW, '.DS_Store': '' }
    const folder = pottery({ [VIEW_FILE]: VIEW, ...more })
    expect(namesOpened(opened(() => membersIn(folder)))).toHaveLength(1)
    expect(membersIn(folder).left.slice(-2)).toEqual(leftSaid({ device: 1, twins: 1 }))
    expect(membersIn(folder).left.at(-3)).toBe(MEMBER_LEFT.misnamed(2))
    expect(membersIn(pottery({ [`x-heavy${END}`]: PACK_LIMITS.extensionBytes + 1, 'notes.txt': '' })).left).toEqual([MEMBER_LEFT.misnamed(1)])
    expect(membersIn(pottery({ [VIEW_FILE]: VIEW, '.DS_Store': '' })).left).toEqual([])
  })

  it('hands a sentence for a key of a member file that the door passed over, beside the member', () => {
    const read = membersIn(pottery({ [VIEW_FILE]: JSON.stringify({ ...firings(), colour: 'red' }), [RULE_FILE]: RULE }))
    expect([read.members.length, read.left, read.notes]).toEqual([2, [], [`"extensions/${VIEW_FILE}": Ignored the unknown property "colour".`]])
  })

  it('13 files: twelve are opened and twelve are members, never a thirteenth', () => {
    const folder = pottery(Object.fromEntries(Array.from({ length: 13 }, (_, at) => [`x-kiln-${String(at).padStart(2, '0')}${END}`, JSON.stringify(firings(`x-kiln-${String(at).padStart(2, '0')}`))])))
    let members = 0
    const files = opened(() => {
      members = membersIn(folder).members.length
    })
    expect([namesOpened(files).length, members]).toEqual([12, 12])
    expect(namesOpened(files)).not.toContain(`x-kiln-12${END}`)
  })

  it('a file that was written after it was listed is not read: it is said as a file that cannot be read', () => {
    const folder = pottery({ [VIEW_FILE]: VIEW })
    const written = (file: string, most: number, seen?: fs.Stats): Buffer | null => {
      fs.appendFileSync(path.join(folder, 'extensions', path.basename(file)), ' ')
      return bytesOf(file, most, seen)
    }
    expect(membersIn(folder, written)).toEqual({ members: [], left: [LEFT_SAYS.unread(`"extensions/${VIEW_FILE}"`)] })
  })

  it('the folder is moved away and another laid under its name while it is read: no member, and one sentence says so', () => {
    const folder = pottery({ [VIEW_FILE]: VIEW, [RULE_FILE]: RULE })
    let swapped = false
    const swapping = (file: string, most: number, seen?: fs.Stats): Buffer | null => {
      if (!swapped) {
        fs.renameSync(path.join(folder, 'extensions'), path.join(folder, 'moved-away'))
        lay(path.join(folder, 'extensions'), { [VIEW_FILE]: VIEW })
        swapped = true
      }
      return bytesOf(file, most, seen)
    }
    expect(membersIn(folder, swapping)).toEqual({ members: [], left: [NOT_STAYED], moved: true })
  })

  it('a link to a folder of such files under the name: nothing is opened, and one sentence says what stands there', () => {
    const folder = pottery({ link: '../elsewhere' })
    lay(path.join(folder, '..', 'elsewhere'), { [VIEW_FILE]: VIEW })
    let read = membersIn(folder)
    const files = opened(() => {
      read = membersIn(folder)
    })
    // The folder of the pack is opened to look at the name through it; nothing is opened under the link.
    expect(files.map(({ file }) => file)).toEqual([folder])
    expect(read).toEqual({ members: [], left: ['"extensions" of this pack is a link, not a folder of its own: it was passed over.'] })
  })

  it.each<[string, Laid | null, string]>([
    ['no folder of that name', null, LEFT_SAYS.noFolder('extensions', MEMBER_LEFT.holds)],
    ['a plain file under that name', VIEW, '"extensions" of this pack is a file, not a folder of its own: it was passed over.'],
    ['an empty folder', {}, MEMBER_LEFT.none],
    ['only names that were left', { 'notes.txt': VIEW, [`x-linked${END}`]: { link: `../${PACK_FILE}` }, [`X-LOUD${END.toUpperCase()}`]: VIEW }, MEMBER_LEFT.none],
  ])('a pack that says the key and holds no file that counts (%s): one sentence, in fixed words', (_what, extensions, sentence) => {
    const { members, left } = membersIn(pottery(extensions))
    expect({ members, left }).toEqual({ members: [], left: [sentence] })
    expect(sentence).not.toMatch(/notes|linked|loud/i)
  })

  it('where the only file is past its bytes, the reader of the pack has said so: no second sentence, and the file is not opened', () => {
    const folder = pottery({ [`x-heavy${END}`]: PACK_LIMITS.extensionBytes + 1 })
    let read = membersIn(folder)
    const files = opened(() => {
      read = membersIn(folder)
    })
    expect(namesOpened(files)).toEqual([])
    expect(read).toEqual({ members: [], left: [] })
  })

  it('the examples of a view and of a rule that ship are members where they lie under their ids', () => {
    const shipped = (file: string): string => fs.readFileSync(fileURLToPath(new URL(`../../src/extend/${file}`, import.meta.url)), 'utf8')
    const folder = pottery({ [`x-costs${END}`]: shipped(`view/examples/costs${END}`), [`x-gate-before-prod${END}`]: shipped(`rule/examples/gate-before-production${END}`) })
    const { members, left } = membersIn(folder)
    expect(members.map(({ member }) => [member.extension.kind, member.extension.name])).toEqual([['view', 'Costs'], ['rule', 'Gate before production']])
    expect(left).toEqual([])
  })
})

describe('the look before an install of such a pack', () => {
  const looked = (folder: string): Looked => {
    const look = lookAt(folder)
    if ('refused' in look) throw new Error(`refused: ${look.refused}`)
    return look
  }

  it('hands the members beside the files that would be written, never among them, and says a refused file first in what its card left out', () => {
    const folder = pottery({ [VIEW_FILE]: VIEW, [RULE_FILE]: RULE, [`x-glazes${END}`]: '{ not json' })
    const [pack] = looked(folder).packs
    expect(pack.members?.map(({ member, sha256 }) => [member.extension.id, sha256])).toEqual([['x-checked-first', sha256Of(RULE)], ['x-firings', sha256Of(VIEW)]])
    expect(pack.files.map((file) => file.as).sort()).toEqual(['shapes/kiln.json', PACK_FILE])
    expect(pack.card.left).toEqual([`"extensions/x-glazes${END}" was left: This is not an extension: the text is not JSON.`, LEFT_SAYS.extensionsNotAdded(3)])
  })

  it('the row and the keys of the card are those of the reader of a pack that stands: the writer of an install holds them against each other', () => {
    const folder = pottery({ [VIEW_FILE]: VIEW, [`x-glazes${END}`]: '{ not json' })
    const [pack] = looked(folder).packs
    const { mark: _moves, ...row } = pack.row
    const { mark: _moved, ...stands } = readPack(folder, 'pottery').row
    expect(row).toEqual(stands)
    expect(pack.card).not.toHaveProperty('extensions')
  })

  it('opens each file that counts once, and none of a pack that does not say the key or that has a fault', () => {
    const says = pottery({ [VIEW_FILE]: VIEW, [RULE_FILE]: RULE })
    expect(namesOpened(opened(() => lookAt(says))).filter((name) => name.endsWith(END))).toEqual([RULE_FILE, VIEW_FILE])
    made += 1
    const unsaid = lay(path.join(root, `case-${made}`, 'pottery'), { [PACK_FILE]: smallFile('Pottery', 'shapes'), shapes: { 'kiln.json': KILN }, extensions: { [VIEW_FILE]: VIEW } })
    made += 1
    const alone = lay(path.join(root, `case-${made}`, 'pottery'), { [PACK_FILE]: smallFile('Pottery', 'extensions'), extensions: { [VIEW_FILE]: VIEW } })
    for (const folder of [unsaid, alone]) {
      const files = opened(() => lookAt(folder))
      expect(namesOpened(files).filter((name) => name.endsWith(END))).toEqual([])
      expect(looked(folder).packs[0]).not.toHaveProperty('members')
    }
  })

  it('a pack that says the key and holds no file that counts has no member, and its card says no line more than the look said', () => {
    const [pack] = looked(pottery({ 'notes.txt': VIEW })).packs
    expect(pack.members).toEqual([])
    expect(pack.card.left).toEqual(pack.row.left)
  })

  it('the bytes of the files that count are asked of the bound of one look before one is opened', { timeout: 120_000 }, () => {
    made += 1
    const several = path.join(root, `case-${made}`)
    // Seven packs with twelve files of the most bytes each are more than one look takes in all.
    const full = Object.fromEntries(Array.from({ length: PACK_LIMITS.extensionFiles }, (_, at) => [`x-kiln-${String(at).padStart(2, '0')}${END}`, PACK_LIMITS.extensionBytes]))
    for (let at = 0; at < 7; at += 1) lay(path.join(several, `pottery-${at}`), { [PACK_FILE]: smallFile('Pottery', 'shapes', 'extensions'), shapes: { 'kiln.json': KILN }, extensions: full })
    let look = lookAt(several)
    const files = opened(() => {
      look = lookAt(several)
    })
    const openedOfThem = namesOpened(files).filter((name) => name.endsWith(END)).length
    expect(openedOfThem).toBe(6 * PACK_LIMITS.extensionFiles)
    expect(openedOfThem * PACK_LIMITS.extensionBytes).toBeLessThanOrEqual(16 * 1024 * 1024)
    expect('refused' in look ? 0 : look.packs.length).toBe(6)
  })
})
