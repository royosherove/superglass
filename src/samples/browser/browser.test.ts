import { describe, expect, it } from 'vitest'
import { loadSample } from '../index'
import { moveFocus } from './gridNav'
import type { CardRect } from './gridNav'
import { summarize, summaryText } from './summary'

/** Lays cards out like the browser does: `perRow` to a row, with an optional extra gap before the card at `breakAt`. */
function layout(count: number, perRow: number, breakAt = -1): CardRect[] {
  const rects: CardRect[] = []
  let top = 0
  let column = 0
  for (let i = 0; i < count; i++) {
    if (i === breakAt) {
      // A heading starts a new group on a fresh row.
      top += column > 0 ? 240 + 40 : 40
      column = 0
    } else if (column === perRow) {
      top += 240
      column = 0
    }
    rects.push({ left: column * 260, top, width: 250, height: 230 })
    column++
  }
  return rects
}

describe('moveFocus', () => {
  // Seven cards, three to a row:
  //   0 1 2
  //   3 4 5
  //   6
  const grid = layout(7, 3)
  const move = (index: number, key: string) => moveFocus(grid, index, key)

  it('steps left and right in reading order, running on to the next row', () => {
    expect(move(0, 'ArrowRight')).toBe(1)
    expect(move(2, 'ArrowRight')).toBe(3)
    expect(move(3, 'ArrowLeft')).toBe(2)
    expect(move(0, 'ArrowLeft')).toBe(0)
    expect(move(6, 'ArrowRight')).toBe(6)
  })

  it('keeps the column going up and down', () => {
    expect(move(1, 'ArrowDown')).toBe(4)
    expect(move(4, 'ArrowUp')).toBe(1)
    expect(move(1, 'ArrowUp')).toBe(1)
    expect(move(3, 'ArrowDown')).toBe(6)
    expect(move(6, 'ArrowUp')).toBe(3)
  })

  it('lands on the nearest card when the row below is shorter', () => {
    expect(move(4, 'ArrowDown')).toBe(6)
    expect(move(5, 'ArrowDown')).toBe(6)
    expect(move(6, 'ArrowDown')).toBe(6)
  })

  it('crosses a heading between two groups of cards', () => {
    // Five examples, then two more under a heading:
    //   0 1 2
    //   3 4
    //   -----
    //   5 6
    const grouped = layout(7, 3, 5)
    expect(moveFocus(grouped, 3, 'ArrowDown')).toBe(5)
    expect(moveFocus(grouped, 4, 'ArrowDown')).toBe(6)
    expect(moveFocus(grouped, 2, 'ArrowDown')).toBe(4)
    expect(moveFocus(grouped, 5, 'ArrowUp')).toBe(3)
    expect(moveFocus(grouped, 6, 'ArrowUp')).toBe(4)
    expect(moveFocus(grouped, 4, 'ArrowRight')).toBe(5)
  })

  it('goes down into a stack of smaller cards in the last cell, and back up', () => {
    // Three to a row; the last cell holds a heading and two short cards:
    //   0 1 2
    //   3 4 [5]
    //       [6]
    const stacked: CardRect[] = [
      ...layout(5, 3),
      { left: 520, top: 240 + 28, width: 250, height: 60 },
      { left: 520, top: 240 + 28 + 68, width: 250, height: 60 },
    ]
    expect(moveFocus(stacked, 2, 'ArrowDown')).toBe(5)
    expect(moveFocus(stacked, 5, 'ArrowDown')).toBe(6)
    expect(moveFocus(stacked, 6, 'ArrowDown')).toBe(6)
    expect(moveFocus(stacked, 6, 'ArrowUp')).toBe(5)
    expect(moveFocus(stacked, 5, 'ArrowUp')).toBe(2)
    expect(moveFocus(stacked, 1, 'ArrowDown')).toBe(4)
    // Nothing lies below the full-height card next to the stack.
    expect(moveFocus(stacked, 4, 'ArrowDown')).toBe(4)
    expect(moveFocus(stacked, 4, 'ArrowRight')).toBe(5)
    expect(moveFocus(stacked, 5, 'ArrowLeft')).toBe(4)
  })

  it('prefers the card straight below over a nearer one off to the side', () => {
    //   0 1 2
    //   3 4
    //   5 6 7
    const gappy = [...layout(5, 3), ...layout(3, 3).map((r) => ({ ...r, top: 480 }))]
    expect(moveFocus(gappy, 2, 'ArrowDown')).toBe(7)
    expect(moveFocus(gappy, 7, 'ArrowUp')).toBe(2)
    expect(moveFocus(gappy, 1, 'ArrowDown')).toBe(4)
  })

  it('jumps to the ends with Home and End', () => {
    expect(move(4, 'Home')).toBe(0)
    expect(move(1, 'End')).toBe(6)
  })

  it('ignores other keys and survives odd input', () => {
    expect(move(4, 'Enter')).toBe(4)
    expect(move(4, 'a')).toBe(4)
    expect(move(99, 'ArrowLeft')).toBe(5)
    expect(move(-5, 'ArrowRight')).toBe(1)
    expect(moveFocus([], 2, 'ArrowDown')).toBe(0)
  })

  it('works as a single row and as a single column', () => {
    const row = layout(4, 4)
    expect(moveFocus(row, 1, 'ArrowDown')).toBe(1)
    expect(moveFocus(row, 1, 'ArrowUp')).toBe(1)
    const column = layout(4, 1)
    expect(moveFocus(column, 1, 'ArrowDown')).toBe(2)
    expect(moveFocus(column, 1, 'ArrowRight')).toBe(2)
    expect(moveFocus(column, 3, 'ArrowUp')).toBe(2)
  })

  it('treats cards a fraction of a pixel apart as one row', () => {
    const wobbly = layout(6, 3).map((r, i) => ({ ...r, top: r.top + (i % 2) * 0.4 }))
    expect(moveFocus(wobbly, 0, 'ArrowDown')).toBe(3)
    expect(moveFocus(wobbly, 1, 'ArrowDown')).toBe(4)
    expect(moveFocus(wobbly, 4, 'ArrowUp')).toBe(1)
  })
})

describe('diagram summary', () => {
  it('counts layers, shapes, connectors and the diagrams inside', () => {
    expect(summarize(loadSample('tiny')!)).toEqual({ phases: 0, layers: 1, shapes: 3, connectors: 2, diagrams: 0 })
    expect(summarize(loadSample('line-to-finish')!)).toEqual({ phases: 0, layers: 1, shapes: 11, connectors: 10, diagrams: 0 })
    // What a card says of an example (its layers, its shapes, the diagrams inside) is held here; how many
    // connectors an example has is its own business, and is only counted: what is in the diagram on top.
    expect(summarize(loadSample('workflow-3d')!)).toMatchObject({ layers: 3, shapes: 20, diagrams: 3 })
    expect(summarize(loadSample('whiteboard-workflow')!)).toMatchObject({ layers: 3, shapes: 25, diagrams: 3 })
    expect(summarize(loadSample('ai-software-factory')!)).toMatchObject({ layers: 4, diagrams: 3 })
    for (const id of ['workflow-3d', 'whiteboard-workflow', 'ai-software-factory', 'agent-platform-2027']) {
      const doc = loadSample(id)!
      expect(summarize(doc).connectors, id).toBe(Object.keys(doc.edges).length)
      expect(summarize(doc).shapes, id).toBe(Object.keys(doc.nodes).length)
    }
  })

  it('reads naturally in the singular and the plural', () => {
    expect(summaryText({ phases: 0, layers: 3, shapes: 25, connectors: 26, diagrams: 0 })).toBe('3 layers, 25 shapes')
    expect(summaryText({ phases: 0, layers: 1, shapes: 1, connectors: 0, diagrams: 0 })).toBe('1 layer, 1 shape')
    expect(summaryText({ phases: 0, layers: 1, shapes: 0, connectors: 0, diagrams: 0 })).toBe('1 layer, 0 shapes')
  })

  it('says how many diagrams shapes explode into, when there are any', () => {
    expect(summaryText({ phases: 0, layers: 3, shapes: 25, connectors: 26, diagrams: 3 })).toBe('3 layers, 25 shapes, 3 diagrams inside')
    expect(summaryText({ phases: 0, layers: 1, shapes: 4, connectors: 3, diagrams: 1 })).toBe('1 layer, 4 shapes, 1 diagram inside')
  })

  it('says the phases first, of a drawing that has them', () => {
    const phased = summarize(loadSample('ticket-in-three-phases')!)
    expect(phased).toMatchObject({ phases: 3, layers: 1, shapes: 7, diagrams: 1 })
    expect(summaryText(phased)).toBe('3 phases, 1 layer, 7 shapes, 1 diagram inside')
    expect(summaryText({ phases: 1, layers: 2, shapes: 4, connectors: 3, diagrams: 0 })).toBe('1 phase, 2 layers, 4 shapes')
  })
})
