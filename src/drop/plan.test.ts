import { describe, expect, it } from 'vitest'
import { FORMATS } from '../import/formats'
import { becomes, besideLast, isOwnWord, SVG_TYPE, typeTold } from './plan'
import { FORMS_READ } from './words'

describe('where the next file of a drop is aimed', () => {
  it('stands beside the shape the file before it became, on its right, a gap apart', () => {
    expect(besideLast({ x: -180, z: -40, width: 100 }, 120)).toEqual({ x: -50, z: -40 })
  })

  it('is aimed at the gap after the edge where its own width is not known yet', () => {
    expect(besideLast({ x: 0, z: 10, width: 64 })).toEqual({ x: 52, z: 10 })
  })
})

describe('what a told file becomes when it is let go', () => {
  it('makes a shape of an SVG, of a picture and of a file of parts, and opens a diagram', () => {
    expect(becomes('svg')).toBe('artwork')
    expect(becomes('picture')).toBe('image')
    expect(becomes('parts')).toBe('figure')
    expect(becomes('diagram')).toBe('document')
  })

  it('reads an STL, a 3MF, a PLY, a GLB, a glTF, an OBJ and an AMF as 3D models that stand: every form of model that is told; and takes no empty file', () => {
    for (const form of ['stl', '3mf', 'ply', 'glb', 'gltf', 'obj', 'amf'] as const) expect(becomes(form)).toBe('model')
    // What the plan stands as a model, the sentences name among the forms that are read.
    expect(FORMS_READ).toEqual(expect.arrayContaining(['STL', 'OBJ']))
    expect(becomes('empty')).toBe('other')
  })

  it('makes the shape of any SVG of an SVG that carries a draw.io drawing, by a word that no row of a list may take', () => {
    expect(becomes('svg-drawio')).toBe('artwork')
    expect(isOwnWord('svg-drawio')).toBe(true)
  })

  it('opens a draw.io file that is let go, as a diagram is opened', () => {
    expect(becomes('drawio')).toBe('document')
  })

  it('draws no shape from a CAD file: it is kept as a file', () => {
    for (const form of ['step', 'iges'] as const) expect(becomes(form)).toBe('other')
  })

  it('draws no shape from a file whose whole text is no diagram, and opens none: it is kept as a file, whatever its type and its name say', () => {
    expect(becomes('no-diagram')).toBe('other')
  })

  it('opens a file of every format of the list as a diagram', () => {
    for (const { word } of FORMATS) expect(becomes(word)).toBe('document')
  })

  it('draws no shape from a file of a format that its reader did not open and that is kept: it is the file it was', () => {
    expect(becomes('import-kept')).toBe('other')
  })

  it('leaves a file that was not told to its type and its name', () => {
    expect(becomes('unknown')).toBeUndefined()
  })
})

describe('the type a told file is handed on with', () => {
  it('is the browser\'s where it agrees with the bytes, or says nothing of them', () => {
    expect(typeTold('picture', 'image/png', 'image/png')).toBe('image/png')
    expect(typeTold('picture', 'image/jpg', 'image/jpeg')).toBe('image/jpg')
    expect(typeTold('svg', 'image/svg+xml', null)).toBe('image/svg+xml')
    expect(typeTold('unknown', 'application/pdf', null)).toBe('application/pdf')
    expect(typeTold('parts', 'application/json', null)).toBe('application/json')
  })

  it('is not a type that lies: an SVG says it is one, another picture says the type of its signature', () => {
    expect(typeTold('svg', 'text/plain', null)).toBe('image/svg+xml')
    expect(typeTold('svg', '', null)).toBe('image/svg+xml')
    expect(typeTold('picture', 'image/svg+xml', 'image/png')).toBe('image/png')
    expect(typeTold('picture', '', 'image/gif')).toBe('image/gif')
  })

  it('is the type of an SVG for one that carries a draw.io drawing, whatever type it came with', () => {
    expect(['image/svg+xml', 'text/xml', 'application/vnd.jgraph.mxfile', ''].map((type) => typeTold('svg-drawio', type, null))).toEqual(new Array(4).fill(SVG_TYPE))
  })

  it('keeps the type of a picture that only its name told', () => {
    expect(typeTold('picture', '', null)).toBe('')
  })
})
