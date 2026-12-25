import { describe, expect, it } from 'vitest'
import { fileEndsRead } from '../../model/fileEnds'
import { CARD_SAYS } from './card'
import { PACK_FILE, PACK_LIMITS } from './manifest'
import { judgeEntries, leftSaid, readTree, withoutExtensionFiles } from './tree'
import type { EntryKind, PackEntry } from './tree'

/** The files of extensions at the top of a folder that holds no pack: the judge counts them by their names alone, and one sentence says where they go. */

const [END, EARLIER_END] = fileEndsRead('extension')
const entry = (path: string, kind: EntryKind = 'file'): PackEntry => ({ path, kind, bytes: kind === 'file' ? 40 : null })
const judged = (...entries: PackEntry[]) => {
  const answer = judgeEntries(entries)
  if (!answer.ok) throw new Error(answer.fault)
  return { taken: answer.files.map((file) => file.as), left: answer.left, extensionFiles: answer.extensionFiles }
}

const BREAK = String.fromCharCode(0x0a)
const UNSEEN = String.fromCharCode(0x200b)
const TURN = String.fromCharCode(0x202e)

describe('the judge of a folder counts the files of extensions at its top', () => {
  it('two such files and no small file: their count stands beside the counts of what was left, which stay as they were', () => {
    expect(judged(entry(`costs${END}`), entry(`reviews${END}`))).toEqual({ taken: [], left: { elsewhere: 2 }, extensionFiles: 2 })
  })

  it('beside a picture the count is the same, and the picture is taken as before', () => {
    expect(judged(entry(`costs${END}`), entry('lamp.svg'), entry(`reviews${END}`), entry('notes.txt'))).toEqual({ taken: ['lamp.svg'], left: { elsewhere: 3 }, extensionFiles: 2 })
  })

  it('beside a small file none is counted: such a file is passed as a page is', () => {
    expect(judged(entry(PACK_FILE), entry(`costs${END}`), entry(`reviews${END}`))).toEqual({ taken: [PACK_FILE], left: {}, extensionFiles: 0 })
  })

  it('a file under the earlier ending counts as one under the ending of today', () => {
    expect(EARLIER_END).not.toBe(END)
    expect(judged(entry(`costs${EARLIER_END}`), entry(`reviews${END}`)).extensionFiles).toBe(2)
  })

  it('a name that begins with a dot, a link, a folder and a name in other capitals are not counted', () => {
    expect(judged(entry(END), entry(`.kept${END}`), entry(`linked${END}`, 'link'), entry(`folder${END}`, 'other'), entry(`folder2${END}/inside.txt`), entry(`LOUD${END.toUpperCase()}`))).toEqual({
      taken: [],
      left: { elsewhere: 4, links: 1, unknown: 1 },
      extensionFiles: 0,
    })
  })

  it('a name with the ending in a folder of a kind is not counted, and a picture whose name holds the ending before .svg is a picture', () => {
    expect(judged(entry(`icons/costs${END}`), entry(`shapes/costs${END}`), entry(`iconSet/costs${END}`), entry(`costs${END}.svg`))).toMatchObject({ taken: [`costs${END}.svg`], extensionFiles: 0 })
  })

  it('a name of a stranger is counted by its ending alone, whatever stands before it', () => {
    const names = [`two${BREAK}lines`, `not${UNSEEN}seen`, `turned${TURN}`, 'n'.repeat(300), '__proto__', 'constructor', 'toString', 'a b', '<script>']
    const answer = judged(...names.map((name) => entry(`${name}${END}`)))
    expect(answer).toEqual({ taken: [], left: { elsewhere: names.length }, extensionFiles: names.length })
    expect(Number.isInteger(answer.extensionFiles)).toBe(true)
  })

  it('a listing as git writes one is answered with the keys it had', () => {
    const line = (path: string): string => `100644 blob ${'a'.repeat(40)}      40\t${path}\0`
    const read = readTree(`${line(`costs${END}`)}${line(`reviews${END}`)}`)
    expect(read).toEqual({ ok: true, files: [], left: { elsewhere: 2 } })
  })
})

describe('what was left, as it reads without the files of extensions', () => {
  it('takes them from the files that are no part of a pack, and says no line where no other such file lies', () => {
    expect(withoutExtensionFiles({ elsewhere: 3, links: 1 }, 2)).toEqual({ elsewhere: 1, links: 1 })
    expect(withoutExtensionFiles({ elsewhere: 2, links: 1 }, 2)).toEqual({ links: 1 })
    expect(leftSaid(withoutExtensionFiles({ elsewhere: 2 }, 2))).toEqual([])
    expect(withoutExtensionFiles({ links: 1 }, 0)).toEqual({ links: 1 })
  })
})

describe('the sentence of a folder that holds files of extensions and no pack', () => {
  it('says how many there are and the two ways to add one, with no name of a file', () => {
    expect(CARD_SAYS.extensionFiles(2)).toBe('This folder holds 2 extension files and no pack: add each with File, Extensions, "Add from a file", or with superglass extension add <file>.')
  })

  it('says one file in the singular', () => {
    expect(CARD_SAYS.extensionFiles(1)).toBe('This folder holds 1 extension file and no pack: add it with File, Extensions, "Add from a file", or with superglass extension add <file>.')
  })

  it('has room in a row and in the answer of the dialog with the most names that a folder is looked at for', () => {
    const longest = CARD_SAYS.extensionFiles(PACK_LIMITS.names)
    expect(longest).toContain('10,000 extension files')
    expect(longest.length).toBeLessThan(400)
    expect(longest.length).toBeLessThan(PACK_LIMITS.sentence)
  })
})
