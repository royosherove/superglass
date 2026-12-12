// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseArtwork } from '../../art'
import { importSvgArtwork } from '../../art/importSvg'
import { readCopiedShape } from '../../packs/copied'
import { canNameShapes } from '../../packs/id'
import { shippedPacks } from '../../packs/shipped'
import { COPIED_SHAPE_LISTS } from './lists'
import { PACK_FILE, readManifest, SERVED_KINDS } from './manifest'
import { readPackPath } from './packPath'

/**
 * The packs of extra shapes (examples/extra-shapes): every folder there is one pack, and each is held by the
 * readers that the app reads a copied pack with. A new folder is held by these rows with no new line.
 */
const ROOT = resolve(import.meta.dirname, '../../../examples/extra-shapes')
/** The one web address that a picture must hold: the namespace on its root, which makes the file an SVG. */
const SVG_NAMESPACE = 'xmlns="http://www.w3.org/2000/svg"'
const WEB_ADDRESS = /[a-z][a-z0-9+.-]*:\/\/|www\./i

interface PackOnDisk {
  id: string
  /** Every file of the folder by its path from the folder, with forward slashes, and its text. */
  files: Map<string, string>
}

function filesUnder(folder: string, from = ''): [string, string][] {
  return readdirSync(resolve(folder, from), { withFileTypes: true }).flatMap((entry) => {
    const path = from === '' ? entry.name : `${from}/${entry.name}`
    return entry.isDirectory() ? filesUnder(folder, path) : [[path, readFileSync(resolve(folder, path), 'utf8')] as [string, string]]
  })
}

const PACKS: PackOnDisk[] = readdirSync(ROOT, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => ({ id: entry.name, files: new Map(filesUnder(resolve(ROOT, entry.name))) }))

/** Each file of every pack that the app's reader of paths takes as `kind`, as "<pack>/<path>" with the name the reader gives it and its text. */
function filesOf(kind: 'shape' | 'shapePicture' | 'icon'): { pack: PackOnDisk; where: string; name: string; text: string }[] {
  return PACKS.flatMap((pack) =>
    [...pack.files].flatMap(([path, text]) => {
      const read = readPackPath(path)
      return 'kind' in read && read.kind === kind ? [{ pack, where: `${pack.id}/${path}`, name: read.name, text }] : []
    }),
  )
}

/** Every shape of every pack as the reader of a copied pack reads its file, with the picture beside it where it has one. */
function shapesRead() {
  return filesOf('shape').map(({ pack, where, name, text }) => ({ where, said: JSON.parse(text) as Record<string, unknown>, read: readCopiedShape(name, text, COPIED_SHAPE_LISTS), picture: pack.files.get(`shapes/${name}.svg`) }))
}

const manifestOf = (pack: PackOnDisk) => readManifest(pack.files.get(PACK_FILE) ?? '', SERVED_KINDS)

describe('the packs of extra shapes (examples/extra-shapes)', () => {
  it('every small file says superglass-pack and is taken whole, nothing left', () => {
    expect(PACKS.length).toBeGreaterThan(0)
    for (const pack of PACKS) {
      expect(JSON.parse(pack.files.get(PACK_FILE) ?? '{}'), pack.id).toMatchObject({ format: 'superglass-pack' })
      expect(manifestOf(pack), pack.id).toMatchObject({ ok: true, said: { left: [] } })
    }
    const notOfAPack = PACKS.flatMap((pack) =>
      [...pack.files.keys()].filter((path) => {
        const read = readPackPath(path)
        return 'left' in read || read.kind === 'loosePicture' || (read.kind === 'shapePicture' && !pack.files.has(`shapes/${read.name}.json`))
      }).map((path) => `${pack.id}/${path}`),
    )
    expect(notOfAPack).toEqual([])
  })

  it("every shape's file is taken by the reader of a copied pack", () => {
    const shapes = shapesRead()
    expect(shapes.length).toBeGreaterThan(0)
    expect(shapes.filter(({ read }) => !read.ok || read.left.length > 0).map(({ where, read }) => ({ where, read }))).toEqual([])
  })

  it("every picture is in the app's own form: the importer says nothing", async () => {
    for (const { where, text } of [...filesOf('shapePicture'), ...filesOf('icon')]) {
      expect(parseArtwork(text).problems, where).toEqual([])
      const drawn = await importSvgArtwork(text)
      expect(drawn?.problems, where).toEqual([])
      expect(drawn?.svg, where).toContain('<svg')
    }
  })

  it("a shape with a picture says the picture's size and its body's colour in its file", () => {
    const differing = shapesRead().flatMap(({ where, read, picture }) => {
      const artwork = picture === undefined ? null : parseArtwork(picture).artwork
      if (!artwork || !read.ok) return []
      const drawn = { size: { width: artwork.width, depth: artwork.depth, height: artwork.height }, fill: artwork.bodyFill }
      const said = { size: read.shape.size, fill: read.shape.style?.fill }
      return JSON.stringify(said) === JSON.stringify(drawn) ? [] : [{ where, said, drawn }]
    })
    expect(differing).toEqual([])
  })

  it('no zone has a picture', () => {
    expect(shapesRead().filter(({ read, picture }) => read.ok && read.shape.kind === 'zone' && picture !== undefined).map(({ where }) => where)).toEqual([])
  })

  it('every sample names a shape of its pack', () => {
    const unknown = PACKS.flatMap((pack) => {
      const read = manifestOf(pack)
      const samples = read.ok ? (read.said.samples ?? []) : []
      return samples.filter((id) => !pack.files.has(`shapes/${id}.json`)).map((id) => `${pack.id}: ${id}`)
    })
    expect(unknown).toEqual([])
  })

  it('no file holds a character above 126 or a web address', () => {
    const holding = PACKS.flatMap((pack) =>
      [...pack.files].flatMap(([path, text]) => {
        // A picture's root names the namespace of SVG, once: that one address is taken out before the file is looked through.
        const looked = path.endsWith('.svg') ? text.replace(SVG_NAMESPACE, '') : text
        const above = [...text].some((character) => character.charCodeAt(0) > 126)
        return above || WEB_ADDRESS.test(looked) ? [`${pack.id}/${path}`] : []
      }),
    )
    expect(holding).toEqual([])
  })

  it("a folder's name can name shapes and is no folder of builtin/", () => {
    const builtin = shippedPacks().map((pack) => pack.id)
    expect(PACKS.map((pack) => pack.id).filter((id) => !canNameShapes(id) || builtin.includes(id))).toEqual([])
  })

  it('every run a shape says is taken whole', () => {
    const cut = shapesRead().flatMap(({ where, said, read }) => {
      const taken = read.ok ? { run: read.shape.run, sim: read.shape.sim } : {}
      return JSON.stringify(taken) === JSON.stringify({ run: said.run, sim: said.sim }) ? [] : [{ where, said: { run: said.run, sim: said.sim }, taken }]
    })
    expect(cut).toEqual([])
  })
})
