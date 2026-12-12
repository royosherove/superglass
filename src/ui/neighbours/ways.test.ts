import { beforeEach, describe, expect, it } from 'vitest'
import { flowOf } from '../../hoverFlow/rule'
import { createLayer, createNode } from '../../model/defaults'
import { neighboursOf } from '../../model/neighbours'
import { drawing, wire } from '../../model/testing/drawing'
import type { ArchDocument } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { keptFromHand } from '../connectTo/reach'
import { sidesOf } from './map'
import { onStageOf, wayOfTile } from './ways'

/** "hub" hands off to "seen", to "leftOut" and to "unseen", which stands on a layer whose eye is closed. */
function hubOfThree(): ArchDocument {
  const doc = drawing(['hub', 'seen', 'leftOut'], [wire('toSeen', 'hub', 'seen'), wire('toLeftOut', 'hub', 'leftOut'), wire('toUnseen', 'hub', 'unseen')])
  doc.layers.push({ ...createLayer('Closed', 1, 'closed'), visible: false })
  doc.nodes.unseen = createNode({ id: 'unseen', layerId: 'closed', kind: 'box', label: 'unseen', x: 0, z: 200 })
  return doc
}

/** The connectors of "hub" that the drawing shows a way for. */
const onTheDrawing = (doc: ArchDocument) => flowOf(doc, 'hub', onStageOf(doc)).map(({ connector }) => connector.id)

/** The connectors of "hub" whose stroke in the card wears a way. */
const inTheCard = (doc: ArchDocument) =>
  sidesOf(doc, neighboursOf(doc, 'hub'), keptFromHand(doc))
    .out.filter((tile) => wayOfTile(tile) !== null)
    .flatMap((tile) => tile.joined.map(({ connector }) => connector.id))

describe('whether a shape is on the stage, as the drawing asks it', () => {
  beforeEach(() => {
    useDoc.setState({ doc: hubOfThree() })
    useUI.setState({ appMode: 'factory', presenting: false, focusLayerIds: [], ghostLayerIds: [], shownNodeIds: null, selection: { nodeIds: [], edgeIds: [] } })
  })

  it('leaves out a neighbour on a layer whose eye is closed, and the card wears no way beside it: the two agree', () => {
    const { doc } = useDoc.getState()

    expect(onTheDrawing(doc)).toEqual(['toSeen', 'toLeftOut'])
    expect(inTheCard(doc)).toEqual(onTheDrawing(doc))
  })

  it('leaves out a neighbour that "show only" leaves out, and the card wears no way beside it: the two agree', () => {
    useUI.setState({ shownNodeIds: ['hub', 'seen'] })
    const { doc } = useDoc.getState()

    expect(onTheDrawing(doc)).toEqual(['toSeen'])
    expect(inTheCard(doc)).toEqual(onTheDrawing(doc))
  })
})
