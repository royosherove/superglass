import { describe, expect, it } from 'vitest'
import { embedSaid as ofTheWindow, HEAVY_FROM as heavyOfTheWindow } from '../../export/dialog/embed/embedSaid'
import { EMBED_WORDS } from '../../export/dialog/embed/embedWords'
import type { DocFile } from '../../files/table'
import { createDocument, createNode } from '../../model/defaults'
import type { ArchDocument } from '../../model/types'
import { loadedWith } from '../../testing/imports'
import { BLOCK_SAID, embedSaid, HEAVY_FROM, notYetSaid } from './blockSaid'
import type { EmbedMade } from './blockSaid'

/** What is said of a block in the one place that the Export window and a tool of an agent both read. */

/** A made-up drawing of two shapes, under a name. */
function ferry(name = 'Ferry timetable'): ArchDocument {
  const doc = createDocument(name)
  for (const [index, id] of ['pier', 'hull'].entries()) doc.nodes[id] = createNode({ id, kind: 'box', layerId: doc.layers[0].id, x: index * 4 })
  return doc
}

/** An entry of the table of files whose bytes are not in the drawing, under a made-up hash. */
const stored = (name: string, type: DocFile['type'], digit: string): DocFile => ({ name, type, bytes: 2048, hash: digit.repeat(64) })
const model = (name: string, digit: string): DocFile => ({ ...stored(name, 'model/gltf-binary', digit), solid: { triangles: 8, box: [1, 1, 2] } })

/** The ferry with a table of files and a shape that shows each entry. */
function cargo(files: Record<string, DocFile>): ArchDocument {
  const doc = ferry('Cargo')
  doc.files = files
  for (const [index, [id, file]] of Object.entries(files).entries()) doc.nodes[`crate_${id}`] = { ...createNode({ id: `crate_${id}`, kind: file.solid ? 'art' : 'image', layerId: doc.layers[0].id, x: 8 + index * 4 }), file: id }
  return doc
}

const made = (doc: ArchDocument): EmbedMade => {
  const said = embedSaid(doc)
  if ('refused' in said) throw new Error(said.refused)
  return said
}

describe('the words on a block that stand whatever the drawing', () => {
  it.each(Object.keys(BLOCK_SAID) as (keyof typeof BLOCK_SAID)[])('"%s" is to the letter what the Export window shows', (key) => {
    expect(BLOCK_SAID[key]).toBe(EMBED_WORDS[key])
  })

  it('of a viewer that is not published there is one sentence, the one at the head of the panel, and of a published one none', () => {
    expect([notYetSaid(false), notYetSaid(true)]).toEqual([EMBED_WORDS.notYet, undefined])
    expect(BLOCK_SAID.notYet).toBe(EMBED_WORDS.notYet)
  })
})

describe('what is said of the block of a drawing', () => {
  it('is said by the Export window through this one function and this one length of a heavy block', () => {
    expect([ofTheWindow === embedSaid, heavyOfTheWindow]).toEqual([true, HEAVY_FROM])
  })

  it.each([
    ['none', {}, 0, 0],
    ['a picture', { f_gull: stored('gull.png', 'image/png', '1') }, 1, 0],
    ['two pictures and a 3D model', { f_gull: stored('gull.png', 'image/png', '1'), f_buoy: stored('buoy.jpg', 'image/jpeg', '2'), f_crane: model('crane.glb', '3') }, 2, 1],
    ['a stored file that is neither', { f_manifest: stored('manifest.pdf', 'application/pdf', '4') }, 0, 0],
  ] as const)('counts as numbers what the drawing shows from outside: %s', (_what, files, pictures, models) => {
    const said = made(cargo(files))
    expect([said.picturesOutside, said.modelsOutside]).toEqual([pictures, models])
    expect(said.lines).toHaveLength(pictures + models > 0 ? 1 : 0)
  })

  it('hands the line of a heavy block apart, and only where the block is heavy', () => {
    const heavy = made(ferry('k'.repeat(HEAVY_FROM)))
    expect(heavy.note).toMatch(/^This block is [0-9.]+ [A-Za-z]+: a page with it opens slower\.$/)
    expect(heavy.lines).toEqual([heavy.note])
    expect(Object.hasOwn(made(ferry()), 'note')).toBe(false)
  })

  it('loads nothing of the window, so that a program in Node says it too', () => {
    const { files } = loadedWith('src/embed/block/blockSaid.ts')
    expect(files.filter((file) => /^src\/(?:ui|scene|commands|store|remote|export|persistence|app|sim)\//.test(file))).toEqual([])
  })
})
