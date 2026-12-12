import { describe, expect, it } from 'vitest'
import { homeLoopsOf } from '../model/homeLoop'
import { homeLoops } from '../samples/testing'
import { applyOps } from './ops'

/** What memory holds as the loops of the main diagram, by id: also a loop that no reader is handed. */
const held = (doc: ReturnType<typeof homeLoops>) => Object.keys(doc.loops ?? {})

describe('a loop follows its shapes through a batch', () => {
  it('a batch that removes a shape leaves no loop to it', () => {
    const { doc } = applyOps(homeLoops(), [{ op: 'removeShape', shape: 'n_east' }])
    expect(held(doc)).toEqual(['h_north', 'h_southwest'])
    expect('loops' in applyOps(homeLoops(), [{ op: 'removeShape', shape: 'n_home' }]).doc).toBe(false)
  })

  it('a batch that removes no shape of a loop hands on the very loops it was given', () => {
    const start = homeLoops()
    const { doc } = applyOps(start, [{ op: 'addShape', kind: 'roundedBox', label: 'New', id: 'n_new' }])
    expect(homeLoopsOf(doc)).toEqual(homeLoopsOf(start))
  })

  it('a later batch that adds a shape with that id gives it no loop', () => {
    const removed = applyOps(homeLoops(), [{ op: 'removeShape', shape: 'n_east' }]).doc
    const { doc } = applyOps(removed, [{ op: 'addShape', kind: 'roundedBox', label: 'East again', id: 'n_east' }])
    expect(homeLoopsOf(doc).map((loop) => loop.id)).toEqual(['h_north', 'h_southwest'])
  })

  it('two shapes that are wrapped and unwrapped again do not get their loop back', () => {
    const wrapped = applyOps(homeLoops(), [{ op: 'wrapShapes', shapes: ['n_home', 'n_east'], label: 'Both', id: 'n_both' }]).doc
    expect('loops' in wrapped).toBe(false)
    const { doc } = applyOps(wrapped, [{ op: 'unwrapShape', shape: 'n_both' }])
    expect(Object.keys(doc.nodes)).toEqual(expect.arrayContaining(['n_home', 'n_east']))
    expect(homeLoopsOf(doc)).toEqual([])
  })
})
