import { beforeEach, describe, expect, it, vi } from 'vitest'
import { importsOf, sourcesOf } from '../testing/imports'
import type { PackHanded, PackShape } from './shapesHere'

/**
 * The shapes of the packs of a workspace as a process with no page keeps them: what the last look handed, whole,
 * for one workspace, and never changed by whoever asks.
 */

/** The module as a process that has just started holds it: each row names its own workspace, or none. */
let here: typeof import('./shapesHere')

beforeEach(async () => {
  vi.resetModules()
  here = await import('./shapesHere')
})

const shape = (id: string, more: Partial<PackShape> = {}): PackShape => ({ id, name: `The ${id}`, group: 'Work and code', kind: 'box', label: `The ${id}`, hint: 'Made up for a row.', ...more })
/** A pack that is read, the first of its shapes with a picture beside it. */
const pack = (folder: string, ...shapes: PackShape[]): PackHanded => ({ folder, name: `Pack ${folder}`, stands: 'read', shapes: shapes.map((made, at) => ({ file: made.id, shape: made, picture: at === 0 })) })
const withAFault = (folder: string): PackHanded => ({ folder, name: folder, stands: 'unreadable', shapes: [] })
const looked = (...packs: PackHanded[]): unknown => ({ look: 'made', packs: new Map(packs.map((handed) => [handed.folder, handed])) })

describe('the shapes of installed packs that a process keeps', () => {
  it('tells a process that was handed no look from a workspace that was not looked at yet, and both from a look that found no pack', () => {
    expect(here.packsHere()).toEqual({ look: 'none' })
    const hand = here.keepShapesOfWorkspace()
    expect(here.packsHere()).toEqual({ look: 'not-yet' })
    hand([])
    expect(here.packsHere()).toEqual(looked())
  })

  it('answers what the last look handed, the same at every asking until a look hands again', () => {
    here.keepShapesOfWorkspace()([pack('kiln', shape('brick'), shape('tile')), withAFault('cellar')])
    const first = here.packsHere()
    expect(first).toEqual(looked(pack('kiln', shape('brick'), shape('tile')), withAFault('cellar')))
    expect(here.packsHere()).toEqual(first)
  })

  it('puts the next handing in the place of what stood, whole: a pack that went is gone and a pack that was emptied has no shape', () => {
    const hand = here.keepShapesOfWorkspace()
    hand([pack('kiln', shape('brick')), pack('forge', shape('anvil'), shape('tongs'))])
    hand([pack('forge'), pack('quarry', shape('block'))])
    expect(here.packsHere()).toEqual(looked(pack('forge'), pack('quarry', shape('block'))))
  })

  it('forgets what was kept the moment another workspace is named, and takes nothing more of the first', () => {
    const first = here.keepShapesOfWorkspace()
    first([pack('kiln', shape('brick'))])
    const second = here.keepShapesOfWorkspace()
    expect(here.packsHere()).toEqual({ look: 'not-yet' })
    first([pack('kiln', shape('brick'))])
    expect(here.packsHere()).toEqual({ look: 'not-yet' })
    second([pack('forge', shape('anvil'))])
    first([pack('kiln', shape('brick'))])
    expect(here.packsHere()).toEqual(looked(pack('forge', shape('anvil'))))
  })

  it('lets no asker change what is kept, and neither freezes nor changes a shape that it was handed', () => {
    // The size of a handed shape may be the very object of the shape of the app that its file says it is like.
    const ofTheApp = { width: 120, depth: 80 }
    const made = shape('brick', { size: ofTheApp })
    here.keepShapesOfWorkspace()([pack('kiln', made)])
    const answer = here.packsHere()
    if (answer.look !== 'made') throw new Error('no look was kept')
    const answered = answer.packs.get('kiln')?.shapes[0].shape as PackShape
    expect(answered.size).not.toBe(ofTheApp)
    Object.assign(answered.size as object, { width: 1 })
    answered.name = 'Another name'
    ;(answer.packs as Map<string, PackHanded>).clear()

    expect(here.packsHere()).toEqual(looked(pack('kiln', shape('brick', { size: { width: 120, depth: 80 } }))))
    expect(ofTheApp).toEqual({ width: 120, depth: 80 })
    expect([made, ofTheApp].map(Object.isFrozen)).toEqual([false, false])
  })

  it('keeps a pack under the name of its folder, whatever a property of an object that name is', () => {
    here.keepShapesOfWorkspace()([pack('__proto__', shape('brick')), pack('constructor')])
    const answer = here.packsHere()
    if (answer.look !== 'made') throw new Error('no look was kept')
    expect([...answer.packs.keys()]).toEqual(['__proto__', 'constructor'])
    expect(answer.packs.get('__proto__')?.shapes.map(({ file }) => file)).toEqual(['brick'])
  })
})

describe('the packs of a few folders that a process keeps', () => {
  it('answers the same three states as the whole ask', () => {
    expect(here.packsNamedHere(['kiln'])).toEqual({ look: 'none' })
    const hand = here.keepShapesOfWorkspace()
    expect(here.packsNamedHere(['kiln'])).toEqual({ look: 'not-yet' })
    hand([])
    expect(here.packsNamedHere(['kiln'])).toEqual(looked())
  })

  it('answers the named packs alone, and leaves out a folder that is not kept', () => {
    here.keepShapesOfWorkspace()([pack('kiln', shape('brick')), pack('forge', shape('anvil')), withAFault('cellar')])
    expect(here.packsNamedHere(['forge', 'quarry', 'cellar', 'forge'])).toEqual(looked(pack('forge', shape('anvil')), withAFault('cellar')))
    expect(here.packsNamedHere([])).toEqual(looked())
  })

  it('copies the shapes of the named packs and of no other', () => {
    here.keepShapesOfWorkspace()(Array.from({ length: 20 }, (_, at) => pack(`yard-${at}`, ...Array.from({ length: 200 }, (_unused, nth) => shape(`part-${nth}`)))))
    const copied = vi.spyOn(globalThis, 'structuredClone')
    try {
      here.packsNamedHere(['yard-7'])
      expect(copied.mock.calls.map(([value]) => (value as PackHanded).shapes.length)).toEqual([200])
    } finally {
      copied.mockRestore()
    }
  })

  it('lets no asker change what is kept', () => {
    const ofTheApp = { width: 120, depth: 80 }
    here.keepShapesOfWorkspace()([pack('kiln', shape('brick', { size: ofTheApp }))])
    const answer = here.packsNamedHere(['kiln'])
    if (answer.look !== 'made') throw new Error('no look was kept')
    const answered = answer.packs.get('kiln')?.shapes[0].shape as PackShape
    expect(answered.size).not.toBe(ofTheApp)
    Object.assign(answered.size as object, { width: 1 })
    answered.name = 'Another name'
    ;(answer.packs as Map<string, PackHanded>).clear()
    expect(here.packsNamedHere(['kiln'])).toEqual(looked(pack('kiln', shape('brick', { size: { width: 120, depth: 80 } }))))
    expect(ofTheApp).toEqual({ width: 120, depth: 80 })
  })

  it('finds a pack by the name of its folder alone, whatever a property of an object that name is', () => {
    here.keepShapesOfWorkspace()([pack('constructor', shape('constructor')), pack('kiln', shape('brick'))])
    expect(here.packsNamedHere(['constructor'])).toEqual(looked(pack('constructor', shape('constructor'))))
    expect(here.packsNamedHere(['tostring', 'hasownproperty', '__proto__', 'valueOf'])).toEqual(looked())
  })
})

describe('what loads the module', () => {
  const FILE = 'src/packs/shapesHere.ts'

  it('loads no code: nothing of node, no store and no folder reader, only types', () => {
    expect(importsOf(FILE).filter(({ runs }) => runs)).toEqual([])
    expect(importsOf(FILE).filter(({ from }) => from.startsWith('node'))).toEqual([])
  })

  it('is loaded by the reader of the packs and by the batch that runs with their shapes laid: no operation, rule or search asks it', () => {
    const loads = (file: string): boolean => importsOf(file).some(({ from }) => /(^|\/)shapesHere$/.test(from))
    expect(['src', 'server', 'cli', 'mcp'].flatMap((folder) => sourcesOf(folder)).filter(loads)).toEqual(['src/api/packsForBatch.ts', 'server/packs.ts'])
  })
})
