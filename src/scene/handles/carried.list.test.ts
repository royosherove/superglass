import { describe, expect, it } from 'vitest'
import { fileOf, importsOf, sourcesOf } from '../../testing/imports'

/**
 * THE ONE RULE of carried.ts, by name: whatever is DRAWN on or along a connector asks for the routes as they are
 * drawn now, so that it travels with a connector whose end is carried; whatever picks, frames or edits asks the
 * router and is not in this list. A file that joins the list, or leaves it, changes this test with it.
 */
describe('what is drawn on or along a connector', () => {
  it('asks for the routes as they are drawn: these thirteen files, and no other file of the app', () => {
    const asking = sourcesOf('src').filter((file) => importsOf(file).some(({ from }) => fileOf(from, file) === 'src/scene/handles/carried.ts'))
    expect(asking).toEqual([
      // The line with its arrowheads, its text and the tie it carries.
      'src/scene/EdgesView.tsx',
      // A callout, a connector's tags, the work on it, the card of a wait on it.
      'src/scene/factory/Callouts.tsx',
      'src/scene/factory/ConnectorTags.tsx',
      'src/scene/factory/RunItems.tsx',
      'src/scene/factory/WaitSigns.tsx',
      // The data flow.
      'src/scene/flow/PacketCloud.tsx',
      // Its handles.
      'src/scene/handles/EdgeHandles.tsx',
      // The marker on a selected connector, which stands over the middle of its line.
      'src/scene/hereMarker/HereMarker.tsx',
      // The dots that show which way the connectors of a shape carry, which move along its lines.
      'src/scene/hoverFlow/reads.ts',
      // The marks of an end that leads into a shape's diagram.
      'src/scene/inside/EndMarks.tsx',
      // The connectors lit for the shape the small map points at.
      'src/scene/peekMark/PeekMark.tsx',
      // The flows of a reach, lit step by step.
      'src/scene/reach/ReachMark.tsx',
      // The card that says what a connector is, opened by keys: it stands at the connector's text.
      'src/ui/whatIs/onStage.ts',
    ])
  })
})
