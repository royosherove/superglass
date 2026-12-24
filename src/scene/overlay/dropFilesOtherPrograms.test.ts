import { describe, expect, it } from 'vitest'
import { toldByName } from '../../drop/tell'
import { classifyFile, dragHint, planDrop, withFileShapes } from './dropFiles'

const NAMES = ['crate.fbx', 'crate.dae', 'crate.usd', 'crate.usda', 'crate.usdc', 'crate.usdz', 'crate.blend']
const file = (name: string, type = '', size = 300) => ({ name, type, size })

describe('a dropped file of another 3D program in the plan of a drop', () => {
  it('is kept as a file once it was told, whatever type the browser gave it: the told word speaks before the type', () => {
    for (const type of ['', 'image/png', 'image/svg+xml', 'application/json', 'model/vnd.usdz+zip']) {
      expect(NAMES.map((name) => classifyFile(file(name, type), false, toldByName(name)))).toEqual(NAMES.map(() => 'other'))
    }
  })

  it('becomes a file shape beside a picture, in the order of the drop', () => {
    const dropped = [file('crate.fbx'), file('photo.png', 'image/png'), file('crate.blend')]
    const plan = withFileShapes(planDrop(dropped, { told: new Map(dropped.map((one) => [one, toldByName(one.name)])) }), dropped)
    expect([plan.pictures.map(({ file: one, as }) => [one.name, as]), plan.skipped]).toEqual([[['crate.fbx', 'file'], ['photo.png', 'image'], ['crate.blend', 'file']], []])
  })
})

describe('the letters of a hint over the stage', () => {
  it('are 109 at the most, of a held file of another 3D program whose type names it as of everything that was held before', () => {
    const types = ['model/vnd.collada+xml', 'model/vnd.usda', 'model/vnd.usdz+zip', 'application/x-blender']
    const held = ['', 'model/stl', 'model/step', 'application/pdf', 'text/vnd.graphviz', 'image/png', ...types]
    const sets = [...held.map((type) => [type]), ...held.flatMap((a) => held.map((b) => [a, b])), types]
    const hints = [false, true].flatMap((traces) => [
      ...(['document', 'images', 'artwork', 'pictures'] as const).flatMap((content) => [1, 2, 60].flatMap((count) => [false, true].map((flat) => dragHint(content, count, flat, traces)))),
      ...sets.map((set) => dragHint('files', set.length, false, traces, set)),
    ])
    const longest = Math.max(...hints.map((hint) => hint.length))
    // The longest is said of a held JSON file in AI factory, as before.
    expect([longest, [...new Set(hints.filter((hint) => hint.length === longest))]]).toEqual([109, [dragHint('document', 1, false, true)]])
  })
})
