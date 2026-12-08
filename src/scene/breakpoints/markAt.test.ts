import { Mesh } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { breakMarks, onBreakMarks, setBreakMarks } from './markAt'

/** A stamp as `standAt` of ./BreakMarks.tsx leaves it. */
function stamp(shape: string, box: { x: number; y: number; width: number; height: number } | null): Mesh {
  const mesh = new Mesh()
  mesh.userData.standing = { shape }
  mesh.userData.box = box
  return mesh
}

const at = (x: number, y: number) => ({ x, y, width: 22, height: 27 })

describe('the marks of the breakpoints, as the page asks where they stand', () => {
  afterEach(() => setBreakMarks([], null))

  it('answers each mark of the last drawing with its shape, its room and whether it is the stop’s', () => {
    setBreakMarks([stamp('a', at(10, 20)), stamp('b', at(200, 40))], stamp('c', { x: 300, y: 300, width: 34, height: 33 }))
    expect(breakMarks()).toEqual([
      { shape: 'a', stopped: false, box: at(10, 20) },
      { shape: 'b', stopped: false, box: at(200, 40) },
      { shape: 'c', stopped: true, box: { x: 300, y: 300, width: 34, height: 33 } },
    ])
  })

  it('leaves out a mark that has no room on the stage', () => {
    setBreakMarks([stamp('a', null)], null)
    expect(breakMarks()).toEqual([])
  })

  it('speaks when a mark came, moved, changed its shape or became the stop’s, and says nothing of a drawing that hands the same', () => {
    const heard = vi.fn()
    const stop = onBreakMarks(heard)
    setBreakMarks([stamp('a', at(10, 20))], null)
    expect(heard).toHaveBeenCalledTimes(1)
    setBreakMarks([stamp('a', at(10, 20))], null)
    expect(heard).toHaveBeenCalledTimes(1)
    setBreakMarks([stamp('a', at(11, 20))], null)
    expect(heard).toHaveBeenCalledTimes(2)
    setBreakMarks([stamp('b', at(11, 20))], null)
    expect(heard).toHaveBeenCalledTimes(3)
    setBreakMarks([], stamp('b', at(11, 20)))
    expect(heard).toHaveBeenCalledTimes(4)
    setBreakMarks([], null)
    expect(heard).toHaveBeenCalledTimes(5)
    stop()
    setBreakMarks([stamp('a', at(10, 20))], null)
    expect(heard).toHaveBeenCalledTimes(5)
  })
})
