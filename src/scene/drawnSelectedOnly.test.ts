import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Whatever draws a mark of the selection on the stage asks the one reader of what is drawn as selected
 * (store/canvasToolsHidden.ts), so that a film of a recording draws what it laid and never what the person
 * holds. These files draw such a mark; each is read as text.
 */
const DRAW_A_MARK = ['nodes/nodeState.ts', 'nodes/NodeHighlight.tsx', 'edges/EdgeMesh.tsx', 'sankey/BandPicked.tsx', 'handles/Handles.tsx']

/** A read of the selection of the store, of the person or of a film: the field after a dot. */
const READS_THE_STORE = /\.(selection|filmSelection)\b/
const ASKS_THE_READER = /\b(selectionDrawn|shapeDrawnSelected|connectorDrawnSelected)\b/

describe.each(DRAW_A_MARK)('%s', (file) => {
  const source = readFileSync(fileURLToPath(new URL(file, import.meta.url)), 'utf8')

  it('asks the one reader what is drawn as selected, and reads no selection of the store itself', () => {
    expect(source.match(READS_THE_STORE)).toBeNull()
    expect(source).toMatch(ASKS_THE_READER)
  })
})
