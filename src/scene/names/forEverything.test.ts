import { Object3D } from 'three'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useUI } from '../../store/uiStore'
import { layNamesAsForEverything, nameAsDrawn, nameCounts, namesForEverything, registerSmallName, smallName } from './index'
import type { SmallName } from './index'

/*
 * A picture that keeps the frame of the whole diagram while "show only" has shapes out of sight lays the names
 * out as for everything, so that a name stands where the picture of everything has it. What the layout is
 * handed for that: which shapes it counts, and what it asks the name of a shape out of sight by. The name of
 * such a shape is counted and never drawn: only a small name on the stage has a plate (./ShapeNames.tsx).
 * That the names then stand at the same pixels is held in the browser (e2e/picture-only.spec.ts).
 */

const small = (drawnAt: number, lies = true): SmallName => ({ object: new Object3D(), drawnAt, lies, strength: 1 })
const showOnly = (ids: readonly string[] | null): void => useUI.getState().showOnly(ids)

/** The stage as "show only" leaves it: the names of `shown` stay, the names of `out` are taken back as their shapes go. */
function stageWith(shown: Record<string, SmallName>, out: Record<string, SmallName>): Array<() => void> {
  const takeBack = new Map<string, () => void>()
  for (const [id, name] of Object.entries({ ...shown, ...out })) takeBack.set(id, registerSmallName(id, name))
  showOnly(Object.keys(shown))
  for (const id of Object.keys(out)) takeBack.get(id)!()
  return Object.keys(shown).map((id) => takeBack.get(id)!)
}

let after: Array<() => void> = []

beforeEach(() => {
  useUI.setState({ names: true, shownNodeIds: null })
  after = []
})

afterEach(() => {
  for (const step of after) step()
  useUI.setState({ shownNodeIds: null })
})

describe('with nothing out of sight', () => {
  it('a picture in the frame of the whole diagram says nothing: the layout is handed what it is handed on any stage', () => {
    after.push(registerSmallName('a', small(9)))
    const takeBack = layNamesAsForEverything()
    expect(namesForEverything()).toBe(0)
    expect(nameCounts('a')).toBe(true)
    expect(nameAsDrawn('a')).toBe(smallName('a'))
    expect(nameAsDrawn('never')).toBeUndefined()
    takeBack()
    expect(namesForEverything()).toBe(0)
  })
})

describe('with shapes out of sight and no picture', () => {
  it('the layout counts the shapes on the stage alone and asks no name of a shape out of sight', () => {
    after = stageWith({ a: small(9) }, { gone: small(7, false) })
    expect(namesForEverything()).toBe(0)
    expect(nameCounts('a')).toBe(true)
    expect(nameCounts('gone')).toBe(false)
    expect(nameAsDrawn('a')).toBe(smallName('a'))
    expect(nameAsDrawn('gone')).toBeUndefined()
  })
})

describe('while a picture in the frame of the whole diagram is drawn with shapes out of sight', () => {
  it('the layout counts every shape, and asks the name of a shape out of sight by the size and the lie it had as the shape went', () => {
    after = stageWith({ a: small(9) }, { gone: small(7, false), zone: small(12) })
    after.push(layNamesAsForEverything())
    expect(namesForEverything()).toBeGreaterThan(0)
    expect(nameCounts('a')).toBe(true)
    expect(nameCounts('gone')).toBe(true)
    expect(nameAsDrawn('a')).toBe(smallName('a'))
    expect(nameAsDrawn('gone')).toEqual({ drawnAt: 7, lies: false })
    expect(nameAsDrawn('zone')).toEqual({ drawnAt: 12, lies: true })
  })

  it('a shape out of sight has no small name on the stage, a zone neither: nothing of its name can be drawn', () => {
    after = stageWith({ a: small(9) }, { gone: small(7), zone: small(12) })
    after.push(layNamesAsForEverything())
    expect(smallName('gone')).toBeUndefined()
    expect(smallName('zone')).toBeUndefined()
    expect(smallName('a')).toBeDefined()
  })

  it('a shape that was never on the stage is counted and has no name to ask', () => {
    after = stageWith({ a: small(9) }, {})
    after.push(layNamesAsForEverything())
    expect(nameCounts('never')).toBe(true)
    expect(nameAsDrawn('never')).toBeUndefined()
  })

  it('once the picture is made the layout is handed the shapes on the stage alone again', () => {
    after = stageWith({ a: small(9) }, { gone: small(7) })
    const takeBack = layNamesAsForEverything()
    takeBack()
    expect(namesForEverything()).toBe(0)
    expect(nameCounts('gone')).toBe(false)
    expect(nameAsDrawn('gone')).toBeUndefined()
  })

  it('each picture has a number of its own, and an earlier picture that ends late does not end a later one', () => {
    after = stageWith({ a: small(9) }, { gone: small(7) })
    const first = layNamesAsForEverything()
    const one = namesForEverything()
    first()
    const second = layNamesAsForEverything()
    after.push(second)
    const two = namesForEverything()
    expect(two).toBeGreaterThan(one)
    first()
    expect(namesForEverything()).toBe(two)
  })
})

describe('what is kept of a name that went out of sight', () => {
  it('a shape that is back on the stage is asked by the name it has now', () => {
    after = stageWith({ a: small(9) }, { gone: small(7) })
    showOnly(['a', 'gone'])
    after.push(registerSmallName('gone', small(8)))
    showOnly(['a'])
    after.push(layNamesAsForEverything())
    expect(nameAsDrawn('gone')).toEqual(smallName('gone'))
  })

  it('a name that is taken back while its shape stays on the stage leaves nothing', () => {
    after = stageWith({ a: small(9) }, {})
    const takeBack = registerSmallName('renamed', small(7))
    showOnly(['a', 'renamed'])
    takeBack()
    after.push(layNamesAsForEverything())
    expect(nameAsDrawn('renamed')).toBeUndefined()
  })

  it('with nothing out of sight again nothing is kept: a later set starts from the names of its own stage', () => {
    after = stageWith({ a: small(9) }, { gone: small(7) })
    showOnly(null)
    after.push(registerSmallName('other', small(5)))
    showOnly(['a'])
    after.push(layNamesAsForEverything())
    expect(nameAsDrawn('gone')).toBeUndefined()
  })
})
