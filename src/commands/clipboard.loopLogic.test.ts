import { beforeEach, describe, expect, it } from 'vitest'
import { createDocument } from '../model/defaults'
import { isLoop } from '../model/loopLogic'
import { useDoc } from '../store/docStore'
import { copySelection, cutSelection, pasteText } from './clipboard'
import { doc, resetApp, select } from './defs/testkit'
import { parseFragment } from './fragment'

/** A loop that says its logic, cut or copied and pasted: the loop comes with its shape and says what it said. */

const loops = () => Object.values(doc().edges).filter(isLoop)

/** A loop on the shape "a" that says "While … is true", with what is true as its text. */
function drawLoop(): string {
  const id = useDoc.getState().addEdge({ source: 'a', target: 'a', sourceSide: 'e', label: 'tests fail' })!
  useDoc.getState().updateEdge(id, { logic: 'while' })
  return id
}

beforeEach(() => resetApp())

describe('a loop that says its logic, cut or copied and pasted', () => {
  it('copy and paste: the copy has a loop of its own that says the same, and the first loop says what it said', () => {
    const first = drawLoop()
    select(['a'])
    pasteText(copySelection()!)
    expect(loops().map((loop) => [loop.logic, loop.label])).toEqual([
      ['while', 'tests fail'],
      ['while', 'tests fail'],
    ])
    expect(loops().find((loop) => loop.id !== first)!.source.nodeId).not.toBe('a')
  })

  it('cut and paste: the loop comes back with its shape and says the same', () => {
    drawLoop()
    select(['a'])
    const text = cutSelection()!
    expect(loops()).toEqual([])
    pasteText(text)
    expect(loops().map((loop) => [loop.logic, loop.label])).toEqual([['while', 'tests fail']])
  })

  it('a cut pasted into another drawing, where only its text arrives, says the same', () => {
    drawLoop()
    select(['a'])
    const text = cutSelection()!
    resetApp(createDocument('Another drawing'))
    pasteText(text)
    expect(loops().map((loop) => loop.logic)).toEqual(['while'])
  })

  it('a text that says a logic on a line between two shapes, or a word nobody knows on a loop, lays none', () => {
    drawLoop()
    select(['a', 'b'])
    const copied = JSON.parse(copySelection()!) as { edges: Array<{ source: { nodeId: string }; target: { nodeId: string }; logic?: unknown }> }
    expect(copied.edges).toHaveLength(2)
    for (const edge of copied.edges) edge.logic = edge.source.nodeId === edge.target.nodeId ? 'until' : 'while'
    expect(parseFragment(JSON.stringify(copied))!.edges.map((edge) => 'logic' in edge)).toEqual([false, false])
  })
})
