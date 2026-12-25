// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { applyOps } from '../../api/ops'
import { readPackWithPictures, readShape, wayToRead } from '../../api/testing/laidPacksKit'
import { importSvgArtwork } from '../../art/importSvg'
import { takePackSetsHere } from '../../extend/icons/packSetsHere'
import { createDocument, layCopiedConcepts } from '../../model/defaults'
import type { ArchDocument, NodeItem } from '../../model/types'
import { conceptOfReadShape } from '../../packs/concept'
import { keepShapesOfWorkspace } from '../../packs/shapesHere'
import { useDoc } from '../../store/docStore'
import { shapeAsPicked } from '../connectedShape'
import { copiedShapePicked, layCopiedShapeCommands } from './packs'

/*
 * A shape of an installed pack whose picture is written in the artwork format, placed by the operation addShape
 * with its id alone and picked by hand in the app: the two shapes are equal field by field, but for the id and
 * the place, and the picture that the batch keeps is the one that the importer of the page answers for the file.
 */

vi.mock('../../export', async () => (await import('./standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('./standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('./standIns')).interactionStandIn())

const WICKYARD = '/srv/wickyard'
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect data-role="body" width="120" height="80" fill="#2f6fde"/><circle cx="60" cy="40" r="20" fill="#ffd23f"/></svg>'

type Said = Parameters<typeof readShape>[1]
const files: [string, Said][] = [
  ['with no glyph', { kind: 'diamond', label: 'Snuffer', size: { width: 150, depth: 90, height: 24 }, style: { fill: '#8e47ff' } }],
  ['with a glyph', { kind: 'hexagon', label: 'Snuffer', glyph: 'scale' }],
  ['whose file says the kind zone', { kind: 'zone', label: 'Snuffer' }],
]
const rows = ['classic', 'tiles'].flatMap((theme) => files.map(([what, said]): [string, string, Said] => [what, theme, said]))

afterEach(() => {
  layCopiedConcepts([])
  layCopiedShapeCommands([])
  takePackSetsHere(() => null)
})

describe('a shape of an installed pack with a picture that is written in the artwork format', () => {
  it.each(rows)('placed by addShape with its id alone is the shape that a pick by hand makes, %s, in the shape theme %s', async (_what, theme, said) => {
    const shape = readShape('snuffer', said)
    const laid = conceptOfReadShape('chandlery', 'snuffer', shape, 'The chandlery')!
    const id = laid.concept.id
    const drawing: ArchDocument = applyOps(createDocument(), [{ op: 'setSettings', shapeTheme: theme }]).doc
    useDoc.getState().setDocument(drawing)

    // By hand: the page lays the shape with the picture as its importer answers it, and a pick arms it.
    const imported = await importSvgArtwork(PICTURE)
    layCopiedConcepts([laid.concept])
    layCopiedShapeCommands([{ concept: laid.concept, artSvg: imported?.svg }])
    const spec = await copiedShapePicked(`insert.concept.${id}`)
    const picked = shapeAsPicked(spec!, drawing.layers[0].id)
    layCopiedConcepts([])
    layCopiedShapeCommands([])

    // By an operation: a process with no page, handed the same file by the look.
    takePackSetsHere(() => null)
    keepShapesOfWorkspace(WICKYARD)([readPackWithPictures('chandlery', 'The chandlery', ['snuffer'], shape)], wayToRead(new Map([['chandlery/snuffer', PICTURE]])))
    const answer = applyOps(drawing, [{ op: 'addShape', concept: id }], { packsOf: WICKYARD })
    const placed: NodeItem = Object.values(answer.doc.nodes)[0]

    expect(placed.artSvg).toBe(imported?.svg)
    expect([picked.kind, picked.concept]).toEqual(['art', id])
    expect({ ...placed, id: '', position: null }).toEqual({ ...picked, id: '', position: null })
    expect(answer.warnings).toEqual([])
  })
})
