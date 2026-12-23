import { describe, expect, it } from 'vitest'
import { toldByName } from '../../drop/tell'
import { classifyFile, planDrop, withFileShapes } from './dropFiles'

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
