import { describe, expect, it } from 'vitest'
import { marks } from '../block/blockTestkit'
import { filesHead, weightLines, weightsOf } from './weights.ts'

const TOP = '/opt/checkout'
const MADE = `${marks(0)}helper.js`

describe('what weighs in the built scripts of the viewer', () => {
  const modules = [
    { id: `${TOP}/src/scene/names/plate.ts`, length: 200 },
    { id: `${TOP}/node_modules/three/build/three.module.js`, length: 500 },
    { id: `${TOP}/node_modules/@panes/sash/index.js`, length: 100 },
    { id: `${TOP}/src/scene/stage.ts`, length: 120 },
    { id: `${TOP}/node_modules/@panes/sash/face.woff?url`, length: 50 },
    { id: `${TOP}/src/name.mjs`, length: 20 },
    { id: `${TOP}/package.json`, length: 10 },
    { id: MADE, length: 5 },
  ]

  it('sums the modules by package and by the first two folders of a file of the repository, the heaviest first', () => {
    expect(weightsOf(modules, TOP)).toEqual([
      { name: 'three', length: 500 },
      { name: 'src/scene', length: 320 },
      { name: '@panes/sash', length: 150 },
      { name: 'src', length: 20 },
      { name: 'package.json', length: 10 },
      { name: 'made by the bundler', length: 5 },
    ])
  })

  it('counts a module once for each script that holds it, and orders parts of one length by their names', () => {
    const twice = [...modules, { id: `${TOP}/src/name.mjs`, length: 20 }, { id: `${TOP}/builtin/shop/shapes/till.json`, length: 40 }]
    expect(weightsOf(twice, TOP).slice(3)).toEqual([
      { name: 'builtin/shop', length: 40 },
      { name: 'src', length: 40 },
      { name: 'package.json', length: 10 },
      { name: 'made by the bundler', length: 5 },
    ])
  })

  it('refuses a module that is neither of a package nor of the repository', () => {
    expect(() => weightsOf([{ id: '/srv/elsewhere/part.ts', length: 1 }], TOP)).toThrow('neither of a package nor of the repository')
  })

  it('names a file of the repository by its path from the top where the table is by file, and a package by its name', () => {
    expect(weightsOf(modules, TOP, 'file')).toEqual([
      { name: 'three', length: 500 },
      { name: 'src/scene/names/plate.ts', length: 200 },
      { name: '@panes/sash', length: 150 },
      { name: 'src/scene/stage.ts', length: 120 },
      { name: 'src/name.mjs', length: 20 },
      { name: 'package.json', length: 10 },
      { name: 'made by the bundler', length: 5 },
    ])
    expect(() => weightsOf([{ id: '/srv/elsewhere/part.ts', length: 1 }], TOP, 'file')).toThrow('neither of a package nor of the repository')
  })

  it('says before the heaviest files how many they are and that a package is one line', () => {
    expect(filesHead(30)).toMatch(/^The 30 heaviest files of the viewer\b.*\bpackage\b/)
  })

  it('writes the heaviest each as its length, its share of all and its name, and the others together in a last line', () => {
    expect(weightLines(weightsOf(modules, TOP), 3)).toEqual(['500  49.8% three', '320  31.8% src/scene', '150  14.9% @panes/sash', ' 35   3.5% the 3 others'])
  })

  it('writes no line of others where every part is shown, and nothing of no module', () => {
    expect(weightLines(weightsOf(modules.slice(0, 2), TOP), 20)).toEqual(['500  71.4% three', '200  28.6% src/scene'])
    expect(weightLines([], 20)).toEqual([])
  })
})
