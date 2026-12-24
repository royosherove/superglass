import { describe, expect, it } from 'vitest'
import { createDocument, createEdge, createNode } from '../model/defaults'
import type { ArchDocument } from '../model/types'
import { edgeLook, strokeWidth, twoLines } from '../scene/edges/look'
import { buildGlb } from './glb'
import { renderSvg } from './svg'
import { meshPieces, readGlb, readMesh, withFileReader } from './testing/glbFile'

/**
 * The files that are drawn by their own code. The SVG, and the pages drawn like it, draw a connector that means
 * trust as the pair of lines of the stage (src/scene/edges/look.ts, `twoLines`), and so does a slide
 * (./pairInFiles.test.ts). The 3D model file has no eye to face: there the pair is two thin tubes of the same
 * measures beside the one arrowhead (./pairInModel.test.ts), and every other mesh is what it was.
 */

/** An account, a role and a ledger with two connectors, bent and straight. */
function drawing(): ArchDocument {
  const doc = createDocument('who trusts whom')
  const layer = doc.layers[0].id
  doc.nodes.account = createNode({ id: 'account', x: 0, z: 0, layerId: layer, label: 'Audit account' })
  doc.nodes.role = createNode({ id: 'role', x: 320, z: 180, layerId: layer, label: 'Billing role' })
  doc.nodes.ledger = createNode({ id: 'ledger', x: 640, z: 180, layerId: layer, label: 'Ledger' })
  doc.edges.trusts = createEdge({ id: 'trusts', source: 'account', target: 'role', label: 'may assume' })
  doc.edges.reads = createEdge({ id: 'reads', source: 'role', target: 'ledger', style: { dash: 'dotted' } })
  return doc
}

/** The same drawing with the word on its first connector. */
function withTheWord(doc: ArchDocument): ArchDocument {
  return { ...doc, edges: { ...doc.edges, trusts: { ...doc.edges.trusts, means: 'trusts' } } }
}

/** The lines of an SVG: those of the group of a connector, and all others. */
function byGroup(svg: string, id: string): { group: string[]; others: string[] } {
  const lines = svg.split('\n')
  const from = lines.findIndex((line) => line.includes(`data-id="${id}"`))
  const to = lines.findIndex((line, at) => at > from && line.trim() === '</g>')
  expect(from).toBeGreaterThan(-1)
  return { group: lines.slice(from, to + 1), others: [...lines.slice(0, from), ...lines.slice(to + 1)] }
}

const stroked = (lines: readonly string[]): string[] => lines.filter((line) => line.includes('fill="none"'))

describe('a connector that means trusts in the files drawn by their own code', () => {
  withFileReader()

  it('is two lines in the SVG where the same connector without the word is one, and every other group is the same bytes', () => {
    const plain = drawing()
    const said = withTheWord(plain)
    expect(twoLines(said.edges.trusts, said.edges.trusts.style.width)).not.toBeNull()
    const pair = byGroup(renderSvg(said).svg, 'trusts')
    const single = byGroup(renderSvg(plain).svg, 'trusts')
    expect(pair.others).toEqual(single.others)
    expect(stroked(single.group)).toHaveLength(1)
    expect(stroked(pair.group)).toHaveLength(2)
    // The head stands where it stood.
    expect(pair.group.filter((line) => !stroked(pair.group).includes(line))).toEqual(single.group.filter((line) => !stroked(single.group).includes(line)))
  })

  it('is two tubes in the 3D model file where the same connector without the word is one, and every other mesh is the same numbers', async () => {
    const plain = drawing()
    const said = withTheWord(plain)
    const bytes = async (doc: ArchDocument) => new Uint8Array(await (await buildGlb(doc, { base: false, sheets: false })).arrayBuffer())
    const [pair, single] = [await bytes(said), await bytes(plain)]
    const line = 'Audit account to Billing role line'
    // A tube and the arrowhead; two tubes and the arrowhead.
    expect(meshPieces(readMesh(single, line))).toHaveLength(2)
    expect(meshPieces(readMesh(pair, line))).toHaveLength(3)
    const others = (file: Uint8Array) => {
      const names = readGlb(file).json.nodes.flatMap((node) => (node.mesh === undefined || node.name === undefined || node.name === line ? [] : [node.name]))
      return names.map((name) => ({ name, mesh: readMesh(file, name) }))
    }
    expect(others(single).length).toBeGreaterThan(3)
    expect(others(pair)).toEqual(others(single))
  })

  it('reads of the stage what the word does not turn: the look of the line and the width of its stroke', () => {
    const plain = drawing()
    const { trusts } = withTheWord(plain).edges
    for (const state of [{ selected: false, hovered: false }, { selected: true, hovered: false }]) expect(edgeLook(trusts, '#0f2440', state)).toEqual(edgeLook(plain.edges.trusts, '#0f2440', state))
    expect(strokeWidth(trusts.style.dash, edgeLook(trusts, '#0f2440', { selected: false, hovered: false }).width)).toBe(trusts.style.width)
  })
})
