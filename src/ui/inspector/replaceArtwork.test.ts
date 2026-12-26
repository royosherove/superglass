// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { importSvgArtwork } from '../../art/importSvg'
import { parseArtwork } from '../../art/parse'
import { createDocument, createNode } from '../../model/defaults'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { STRANGERS_NAME_SAID, strangersName, TURNS_OR_BREAKS } from '../../testing/strangersName'
import { replaceArtworkFromFile, replacedArtwork } from './replaceArtwork'

/** A square picture with a green body, and a wide one with a blue body, both in the artwork format. */
const SQUARE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect x="8" y="8" width="80" height="80" fill="#2fc55e" data-role="body"/></svg>'
const WIDE =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect x="10" y="10" width="180" height="80" fill="#3d6dff" data-role="body"/>' +
  '<circle cx="100" cy="50" r="20" fill="#ffd23f"/></svg>'

const doc = () => useDoc.getState().doc
const node = () => doc().nodes.own
const toasts = () => useUI.getState().toasts.map((t) => `${t.tone}: ${t.message}`)
const file = (text: string, name = 'picture.svg') => new File([text], name, { type: 'image/svg+xml' })

beforeEach(() => {
  const fresh = createDocument('Replace')
  fresh.nodes.own = createNode({ id: 'own', layerId: fresh.layers[0].id, artSvg: SQUARE, label: 'Mine', size: { width: 144, depth: 144 } })
  fresh.nodes.box = createNode({ id: 'box', layerId: fresh.layers[0].id, kind: 'box' })
  useDoc.getState().setDocument(fresh)
  useUI.setState({ toasts: [] })
})

describe('replacing the artwork of a shape', () => {
  it('keeps the shape as large as it was and gives it the proportions and colour of the new picture', () => {
    expect(replacedArtwork(node(), WIDE)).toEqual({ artSvg: WIDE, size: { width: 144, depth: 72 }, style: { fill: '#3d6dff' } })
  })

  it('keeps a body colour the person chose', () => {
    useDoc.getState().updateNodes(['own'], { style: { fill: '#ff6b63' } })
    expect(replacedArtwork(node(), WIDE)).toEqual({ artSvg: WIDE, size: { width: 144, depth: 72 } })
  })

  it('never makes a shape smaller than artwork may be, and refuses text that is not artwork', () => {
    useDoc.getState().updateNodes(['own'], { size: { width: 24, depth: 24 } })
    expect(replacedArtwork(node(), WIDE)?.size).toEqual({ width: 48, depth: 24 })
    expect(replacedArtwork(node(), '<p>not a picture</p>')).toBeNull()
  })

  it('reads a file, replaces the picture in one undo step and can be undone', async () => {
    expect(await replaceArtworkFromFile('own', file(WIDE))).toBe(true)
    expect(node().artSvg).not.toBe(SQUARE)
    expect(node().artSvg).toContain('viewBox="0 0 200 100"')
    expect(node().size).toMatchObject({ width: 144, depth: 72 })
    expect(node().style.fill).toBe('#3d6dff')
    expect(node().label).toBe('Mine')
    expect(useDoc.getState().past).toHaveLength(1)
    useDoc.getState().undo()
    expect(node().artSvg).toBe(SQUARE)
    expect(node().size).toMatchObject({ width: 144, depth: 144 })
  })

  it('keeps a word of the file as outlines of its letters, and says in which font they were drawn', async () => {
    const worded = WIDE.replace('</svg>', '<text x="100" y="85" font-size="20" text-anchor="middle" fill="#ffffff">Depot</text></svg>')
    expect(await replaceArtworkFromFile('own', file(worded))).toBe(true)
    expect(node().artSvg).toContain('<path')
    expect(node().artSvg).not.toContain('<text')
    expect(toasts()).toEqual([expect.stringContaining("Words were drawn in the app's monospace font. For the exact lettering, convert them to outlines in a drawing tool.")])
  })

  it('leaves the parts of a file at the heights that the reader gives them where it leaves the word out, the word one step above the part it lies on', async () => {
    const heights = (artSvg = ''): Array<number | null> => parseArtwork(artSvg).artwork?.elements.map((element) => element.raise ?? null) ?? []
    const worded = WIDE.replace('</svg>', '<text x="100" y="86" font-size="16" text-anchor="middle" fill="#ffffff">Depot</text></svg>')
    expect(heights((await importSvgArtwork(worded))?.svg)).toEqual([0, 1])
    expect(await replaceArtworkFromFile('own', file(worded))).toBe(true)
    expect(heights(node().artSvg)).toEqual([0, 1, 1])
  })

  it('says why a file cannot be used and leaves the shape as it is', async () => {
    expect(await replaceArtworkFromFile('own', file('just some words', 'notes.svg'))).toBe(false)
    expect(await replaceArtworkFromFile('own', file('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>', 'empty.svg'))).toBe(false)
    expect(node().artSvg).toBe(SQUARE)
    expect(useDoc.getState().past).toHaveLength(0)
    expect(toasts()).toHaveLength(2)
    expect(toasts()[0]).toContain('error: “notes.svg” is not an SVG picture')
    expect(toasts()[1]).toContain('“empty.svg”')
  })

  it.each<[string, (name: string) => File, string]>([
    ['is too big', (name) => new File([' '.repeat(5_000_001)], name), 'is too big to make a shape from.'],
    ['cannot be read', (name) => Object.assign(new File([''], name), { text: () => Promise.reject(new Error('unreadable')) }), 'could not be read.'],
    ['is no SVG picture', (name) => new File(['just some words'], name), 'is not an SVG picture.'],
    ['has nothing to make a picture from', (name) => new File(['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>'], name), 'has no shapes to make a picture from:'],
  ])('says a file that %s by its name cut, on one line and between quotation marks, where a stranger laid marks that turn the words and break the line in a name of the greatest length', async (_, chosen, then) => {
    expect(await replaceArtworkFromFile('own', chosen(strangersName('.svg')))).toBe(false)
    const said = `error: ${STRANGERS_NAME_SAID} ${then}`
    expect(toasts().map((message) => message.slice(0, said.length))).toEqual([said])
    expect(toasts()[0]).not.toMatch(TURNS_OR_BREAKS)
  })

  it('does nothing to a shape that is gone or is no longer artwork', async () => {
    expect(await replaceArtworkFromFile('missing', file(WIDE))).toBe(false)
    expect(await replaceArtworkFromFile('box', file(WIDE))).toBe(false)
    expect(doc().nodes.box.artSvg).toBeUndefined()
    expect(useDoc.getState().past).toHaveLength(0)
  })
})
