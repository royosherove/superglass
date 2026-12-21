// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { DocFile, FileTable } from '../../files/table'
import { parseDocument, serializeDocument } from '../../model/validate'
import type { ArchDocument, NodeStyle } from '../../model/types'
import { handwritten } from '../../persistence/testing/documents'
import type { Raw } from '../../persistence/testing/documents'
import { useDoc } from '../../store/docStore'
import { runCommand } from '../registry'
import { registerAllCommands } from './index'
import { node, resetApp, select } from './testkit'

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

beforeAll(() => {
  registerAllCommands()
})

const hashOf = (at: number): string => at.toString(16).padStart(64, '0')
const BRICKS: DocFile = { name: 'bricks.png', type: 'image/png', bytes: 10, hash: hashOf(1) }
const MEADOW: DocFile = { name: 'meadow.png', type: 'image/png', bytes: 10, hash: hashOf(2) }
const LEAFLET: DocFile = { name: 'leaflet.pdf', type: 'application/pdf', bytes: 10, hash: hashOf(3) }
const PEBBLES: DocFile = { name: 'pebbles.png', type: 'image/png', bytes: 10, hash: hashOf(4) }

/** A drawing of two shapes over this table, read from a file with no sentence, whose first shape wears these words of a style. */
function drawing(files: FileTable, wears: Partial<NodeStyle> = {}): ArchDocument {
  const file = handwritten({ files })
  Object.assign((file.nodes as Record<string, Raw>).a, { style: wears })
  const read = parseDocument(file)
  expect(read.warnings.filter((said) => said.includes('icture'))).toEqual([])
  return read.doc
}

describe('a copied look carries the colours of a shape and never its picture', () => {
  it.each<[where: string, files: FileTable, wears: Partial<NodeStyle>, after: Partial<NodeStyle>]>([
    ['the same id names another picture', { f1: MEADOW }, {}, {}],
    ['the same id names a file that is no picture', { f1: LEAFLET }, {}, {}],
    ['no file has that id', { f5: PEBBLES }, {}, {}],
    ['the shape wears a picture of its own, which it keeps', { f1: MEADOW, f5: PEBBLES }, { picture: 'f5', pictureTile: 25 }, { picture: 'f5', pictureTile: 25 }],
  ])('pasted in another drawing, where %s', (_where, files, wears, after) => {
    resetApp(drawing({ f1: BRICKS }, { fill: '#112233', picture: 'f1', pictureTile: 60 }))
    select(['a'])
    runCommand('style.copy')
    useDoc.getState().setDocument(drawing(files, wears))
    select(['a'])
    runCommand('style.paste')
    expect(node('a').style.fill).toBe('#112233')
    expect({ picture: node('a').style.picture, pictureTile: node('a').style.pictureTile }).toEqual({ picture: undefined, pictureTile: undefined, ...after })
    const again = parseDocument(serializeDocument(useDoc.getState().doc))
    expect(again.warnings).toEqual([])
    expect(again.doc.nodes.a.style).toMatchObject({ fill: '#112233', ...after })
  })
})
