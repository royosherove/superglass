// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { dataUrl } from '../files/base64'
import { FILE_LIMITS } from '../files/limits'
import { entry, factsOf } from '../files/table'
import type { DocFile } from '../files/table'
import { namedTableOf } from '../files/tableTestkit'
import { fileWords } from '../files/words'
import { createDocument } from '../model/defaults'
import type { ID, NodeItem } from '../model/types'
import { useDoc } from '../store/docStore'
import { useUI } from '../store/uiStore'
import { placeOnEntry } from '../ui/myShapes/place'
import { cutSelection, pasteText } from './clipboard'
import { doc, resetApp, select, toasts } from './defs/testkit'

vi.mock('./images', () => ({ addImageFromFile: vi.fn(async () => 'image-node') }))
vi.mock('../art/importSvg', () => ({ artworkShapeFromFile: vi.fn(async () => ({ id: 'artwork-node' })) }))
vi.mock('../persistence', () => ({ openFromText: vi.fn(), openFromFile: vi.fn(async () => {}) }))

/**
 * A card that is cut at a full table leaves an entry that nothing of the drawing names. Its paste finds that
 * entry for as long as it stands; once a new file took its room, the copy lays its file anew where there is
 * room, and says that the file did not come along where there is none.
 */

/** The card of a file whose bytes are inside it, as a copy carries it and its reader reckons it again. */
function card(name: string): DocFile {
  const bytes = new TextEncoder().encode(`the file of ${name}`)
  const facts = factsOf(bytes)
  return entry(`${name}.txt`, facts, { data: dataUrl(facts.type, bytes) })
}
const place = (name: string): ID | null => placeOnEntry(card(name), { label: name })
const table = () => doc().files ?? {}
const called = (label: string): NodeItem[] => Object.values(doc().nodes).filter((node) => node.label === label)
const saidOfFiles = (): string[] => toasts().filter((said) => said.includes('file'))

/** A drawing whose table is full: its last entries are named by cards of these names on the stage, their bytes inside, and the others inside the drawing. */
function fullWithCards(...names: string[]): ID[] {
  resetApp({ ...createDocument('Full'), ...namedTableOf(FILE_LIMITS.entries - names.length) })
  const cards = names.map((name) => place(name)!)
  useUI.setState({ toasts: [] })
  return cards
}

/** Cuts this card and answers the clipboard's text. */
function cut(id: ID): string {
  select([id])
  return cutSelection()!
}

describe('a card cut at a full table and pasted again', () => {
  it('names its entry again where no file took its room: nothing is let go, not the entry of another deleted card either, and nothing is said of files', () => {
    const [notes, spare] = fullWithCards('Notes', 'Spare', 'Last')
    useDoc.getState().removeNodes([spare])
    const text = cut(notes)
    const before = table()
    pasteText(text)
    expect(table()).toBe(before)
    expect(called('Notes').map((node) => node.file)).toEqual([`f${FILE_LIMITS.entries - 2}`])
    expect(saidOfFiles()).toEqual([])
  })

  it('says that its file did not come along where a dropped file took the room it left and the table is full again: the card lands without it', () => {
    const [notes] = fullWithCards('Notes', 'Last')
    const text = cut(notes)
    expect(place('Dropped')).not.toBeNull()
    pasteText(text)
    expect(saidOfFiles()).toEqual([fileWords.pastedWithoutFiles(1)])
    expect(called('Notes').map((node) => node.file)).toEqual([undefined])
    expect(Object.keys(table())).toHaveLength(FILE_LIMITS.entries)
  })

  it('comes whole where there is room after a dropped file took the room it left: its file is laid anew under a new id, with its bytes', () => {
    const [notes, spare] = fullWithCards('Notes', 'Spare', 'Last')
    useDoc.getState().removeNodes([spare])
    const text = cut(notes)
    expect(place('Dropped')).not.toBeNull()
    pasteText(text)
    expect(saidOfFiles()).toEqual([])
    const [pasted] = called('Notes')
    expect(pasted.file).toBe(`f${FILE_LIMITS.entries + 2}`)
    expect(table()[pasted.file!]).toEqual(card('Notes'))
  })
})
