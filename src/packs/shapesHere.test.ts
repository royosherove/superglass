import { beforeEach, describe, expect, it, vi } from 'vitest'
import { importsOf, sourcesOf } from '../testing/imports'
import type { PackHanded, PackShape } from './shapesHere'

/**
 * The shapes of the packs of a workspace as a process with no page keeps them: what the last look handed, whole,
 * for one workspace, and never changed by whoever asks.
 */

/** The module as a process that has just started holds it: each row names its own workspace, or none. */
let here: typeof import('./shapesHere')

/** The folder of the workspace that the rows name and ask for. */
const YARD = '/srv/yard'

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
    const hand = here.keepShapesOfWorkspace(YARD)
    expect(here.packsHere()).toEqual({ look: 'not-yet' })
    hand([])
    expect(here.packsHere()).toEqual(looked())
  })

  it('answers what the last look handed, the same at every asking until a look hands again', () => {
    here.keepShapesOfWorkspace(YARD)([pack('kiln', shape('brick'), shape('tile')), withAFault('cellar')])
    const first = here.packsHere()
    expect(first).toEqual(looked(pack('kiln', shape('brick'), shape('tile')), withAFault('cellar')))
    expect(here.packsHere()).toEqual(first)
  })

  it('puts the next handing in the place of what stood, whole: a pack that went is gone and a pack that was emptied has no shape', () => {
    const hand = here.keepShapesOfWorkspace(YARD)
    hand([pack('kiln', shape('brick')), pack('forge', shape('anvil'), shape('tongs'))])
    hand([pack('forge'), pack('quarry', shape('block'))])
    expect(here.packsHere()).toEqual(looked(pack('forge'), pack('quarry', shape('block'))))
  })

  it('forgets what was kept the moment another workspace is named, and takes nothing more of the first', () => {
    const first = here.keepShapesOfWorkspace(YARD)
    first([pack('kiln', shape('brick'))])
    const second = here.keepShapesOfWorkspace(YARD)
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
    here.keepShapesOfWorkspace(YARD)([pack('kiln', made)])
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
    here.keepShapesOfWorkspace(YARD)([pack('__proto__', shape('brick')), pack('constructor')])
    const answer = here.packsHere()
    if (answer.look !== 'made') throw new Error('no look was kept')
    expect([...answer.packs.keys()]).toEqual(['__proto__', 'constructor'])
    expect(answer.packs.get('__proto__')?.shapes.map(({ file }) => file)).toEqual(['brick'])
  })
})

describe('the packs of a few folders that a process keeps', () => {
  it('answers the same three states as the whole ask', () => {
    expect(here.packsNamedHere(['kiln'], YARD)).toEqual({ look: 'none' })
    const hand = here.keepShapesOfWorkspace(YARD)
    expect(here.packsNamedHere(['kiln'], YARD)).toEqual({ look: 'not-yet' })
    hand([])
    expect(here.packsNamedHere(['kiln'], YARD)).toEqual(looked())
  })

  it('answers the named packs alone, and leaves out a folder that is not kept', () => {
    here.keepShapesOfWorkspace(YARD)([pack('kiln', shape('brick')), pack('forge', shape('anvil')), withAFault('cellar')])
    expect(here.packsNamedHere(['forge', 'quarry', 'cellar', 'forge'], YARD)).toEqual(looked(pack('forge', shape('anvil')), withAFault('cellar')))
    expect(here.packsNamedHere([], YARD)).toEqual(looked())
  })

  it('copies the shapes of the named packs and of no other', () => {
    here.keepShapesOfWorkspace(YARD)(Array.from({ length: 20 }, (_, at) => pack(`yard-${at}`, ...Array.from({ length: 200 }, (_unused, nth) => shape(`part-${nth}`)))))
    const copied = vi.spyOn(globalThis, 'structuredClone')
    try {
      here.packsNamedHere(['yard-7'], YARD)
      expect(copied.mock.calls.map(([value]) => (value as PackHanded).shapes.length)).toEqual([200])
    } finally {
      copied.mockRestore()
    }
  })

  it('lets no asker change what is kept', () => {
    const ofTheApp = { width: 120, depth: 80 }
    here.keepShapesOfWorkspace(YARD)([pack('kiln', shape('brick', { size: ofTheApp }))])
    const answer = here.packsNamedHere(['kiln'], YARD)
    if (answer.look !== 'made') throw new Error('no look was kept')
    const answered = answer.packs.get('kiln')?.shapes[0].shape as PackShape
    expect(answered.size).not.toBe(ofTheApp)
    Object.assign(answered.size as object, { width: 1 })
    answered.name = 'Another name'
    ;(answer.packs as Map<string, PackHanded>).clear()
    expect(here.packsNamedHere(['kiln'], YARD)).toEqual(looked(pack('kiln', shape('brick', { size: { width: 120, depth: 80 } }))))
    expect(ofTheApp).toEqual({ width: 120, depth: 80 })
  })

  it('answers that no pack is read here to an asker that says no workspace or another than the kept one, and copies nothing for it', () => {
    here.keepShapesOfWorkspace(YARD)([pack('kiln', shape('brick'))])
    const copied = vi.spyOn(globalThis, 'structuredClone')
    try {
      for (const asker of [undefined, '/srv/quay', '/srv/yard/', '/srv/Yard', '']) expect(here.packsNamedHere(['kiln'], asker)).toEqual({ look: 'none' })
      expect(copied).not.toHaveBeenCalled()
    } finally {
      copied.mockRestore()
    }
    expect(here.packsNamedHere(['kiln'], YARD)).toEqual(looked(pack('kiln', shape('brick'))))
  })

  it('keeps the packs of the workspace that was named last: the one before is answered none until it is named again', () => {
    here.keepShapesOfWorkspace(YARD)([pack('kiln', shape('brick'))])
    here.keepShapesOfWorkspace('/srv/quay')([pack('kiln', shape('tile'))])
    expect(here.packsNamedHere(['kiln'], YARD)).toEqual({ look: 'none' })
    expect(here.packsNamedHere(['kiln'], '/srv/quay')).toEqual(looked(pack('kiln', shape('tile'))))
    here.keepShapesOfWorkspace(YARD)([pack('kiln', shape('brick'))])
    expect(here.packsNamedHere(['kiln'], YARD)).toEqual(looked(pack('kiln', shape('brick'))))
    expect(here.packsNamedHere(['kiln'], '/srv/quay')).toEqual({ look: 'none' })
  })

  it('finds a pack by the name of its folder alone, whatever a property of an object that name is', () => {
    here.keepShapesOfWorkspace(YARD)([pack('constructor', shape('constructor')), pack('kiln', shape('brick'))])
    expect(here.packsNamedHere(['constructor'], YARD)).toEqual(looked(pack('constructor', shape('constructor'))))
    expect(here.packsNamedHere(['tostring', 'hasownproperty', '__proto__', 'valueOf'], YARD)).toEqual(looked())
  })

  it('says whether a shape of an installed pack is kept for a workspace: only for the one that is kept, once a look handed a read pack with a shape, and copies nothing', () => {
    expect(here.keepsAShapeOf(YARD)).toBe(false)
    const hand = here.keepShapesOfWorkspace(YARD)
    expect(here.keepsAShapeOf(YARD)).toBe(false)
    hand([pack('gallery'), withAFault('cellar')])
    expect(here.keepsAShapeOf(YARD)).toBe(false)
    hand([pack('gallery'), withAFault('cellar'), pack('weir', shape('sluice'))])
    const copies = vi.spyOn(globalThis, 'structuredClone')
    expect([here.keepsAShapeOf(YARD), here.keepsAShapeOf('/srv/sluices'), here.keepsAShapeOf(undefined)]).toEqual([true, false, false])
    expect(copies).not.toHaveBeenCalled()
    copies.mockRestore()
    here.keepShapesOfWorkspace('/srv/sluices')
    expect(here.keepsAShapeOf(YARD)).toBe(false)
  })
})

describe('the picture of one listed shape', () => {
  /** A way to read that counts its askings and answers the two names that it was asked by. */
  const wayThatCounts = () => vi.fn((folder: string, file: string): string | null => `<svg>${folder}/${file}</svg>`)
  const chandlery = (): PackHanded => pack('chandlery', shape('snuffer'), shape('dipping'))

  it('answers nothing where no look handed a way to read: before a workspace is named, before its look, and after a handing of packs alone', () => {
    expect(here.pictureOfShapeHere('chandlery', 'snuffer', YARD)).toBeNull()
    const hand = here.keepShapesOfWorkspace(YARD)
    expect(here.pictureOfShapeHere('chandlery', 'snuffer', YARD)).toBeNull()
    hand([chandlery()])
    expect(here.pictureOfShapeHere('chandlery', 'snuffer', YARD)).toBeNull()
  })

  it('asks the way that the last look handed by the folder of the pack and the file of the shape, once for each asking, and answers what it answers', () => {
    const read = wayThatCounts()
    here.keepShapesOfWorkspace(YARD)([chandlery()], read)
    expect(here.pictureOfShapeHere('chandlery', 'snuffer', YARD)).toBe('<svg>chandlery/snuffer</svg>')
    read.mockReturnValueOnce(null)
    expect(here.pictureOfShapeHere('chandlery', 'snuffer', YARD)).toBeNull()
    expect(read.mock.calls).toEqual([
      ['chandlery', 'snuffer'],
      ['chandlery', 'snuffer'],
    ])
  })

  it('asks the way for no shape but one that the look listed with a picture, whatever a property of an object its names are', () => {
    const read = wayThatCounts()
    here.keepShapesOfWorkspace(YARD)([chandlery(), withAFault('cellar'), pack('constructor', shape('valueOf'), shape('toString'))], read)
    const notListed = [
      ['chandlery', 'dipping'],
      ['chandlery', 'wick'],
      ['chandlery', 'snuffer.svg'],
      ['chandlery', '../chandlery/snuffer'],
      ['chandlery', '__proto__'],
      ['chandlery', 'constructor'],
      ['glassworks', 'snuffer'],
      ['cellar', 'snuffer'],
      ['__proto__', 'snuffer'],
      ['toString', 'valueOf'],
      ['constructor', 'toString'],
      ['', ''],
    ]
    for (const [folder, file] of notListed) expect(here.pictureOfShapeHere(folder, file, YARD), `${folder}/${file}`).toBeNull()
    expect(read).not.toHaveBeenCalled()
    expect(here.pictureOfShapeHere('constructor', 'valueOf', YARD)).toBe('<svg>constructor/valueOf</svg>')
  })

  it('answers nothing to an asker that says no workspace or another than the kept one, and does not ask the way for it', () => {
    const read = wayThatCounts()
    here.keepShapesOfWorkspace(YARD)([chandlery()], read)
    for (const asker of [undefined, '/srv/quay', '/srv/yard/', '/srv/Yard', '']) expect(here.pictureOfShapeHere('chandlery', 'snuffer', asker)).toBeNull()
    expect(read).not.toHaveBeenCalled()
  })

  it('forgets the way the moment another workspace is named, and takes no way that a handing of the workspace before brings after', () => {
    const read = wayThatCounts()
    const first = here.keepShapesOfWorkspace(YARD)
    first([chandlery()], read)
    const second = here.keepShapesOfWorkspace('/srv/quay')
    first([chandlery()], read)
    second([chandlery()])
    first([chandlery()], read)
    expect([YARD, '/srv/quay'].map((asker) => here.pictureOfShapeHere('chandlery', 'snuffer', asker))).toEqual([null, null])
    expect(read).not.toHaveBeenCalled()
  })

  it('puts the way of the next handing in the place of the one before, and keeps none after a handing that brings none', () => {
    const [before, after] = [wayThatCounts(), wayThatCounts()]
    const hand = here.keepShapesOfWorkspace(YARD)
    hand([chandlery()], before)
    hand([chandlery()], after)
    here.pictureOfShapeHere('chandlery', 'snuffer', YARD)
    expect([before.mock.calls.length, after.mock.calls.length]).toEqual([0, 1])
    hand([chandlery()])
    expect(here.pictureOfShapeHere('chandlery', 'snuffer', YARD)).toBeNull()
    expect([before.mock.calls.length, after.mock.calls.length]).toEqual([0, 1])
  })

  it('answers the packs as plain copies while a way is kept: the way is kept beside them and never copied', () => {
    here.keepShapesOfWorkspace(YARD)([chandlery()], wayThatCounts())
    expect(here.packsHere()).toEqual(looked(chandlery()))
    expect(here.packsNamedHere(['chandlery'], YARD)).toEqual(looked(chandlery()))
  })
})

describe('what loads the module', () => {
  const FILE = 'src/packs/shapesHere.ts'

  it('loads no code: nothing of node, no store and no folder reader, only types', () => {
    expect(importsOf(FILE).filter(({ runs }) => runs)).toEqual([])
    expect(importsOf(FILE).filter(({ from }) => from.startsWith('node'))).toEqual([])
  })

  it('is loaded by three files alone: the reader of the packs, the batch that runs with their shapes laid and what that batch was answered', () => {
    const loads = (file: string): boolean => importsOf(file).some(({ from }) => /(^|\/)shapesHere$/.test(from))
    expect(['src', 'server', 'cli', 'mcp'].flatMap((folder) => sourcesOf(folder)).filter(loads)).toEqual(['src/api/packsAnswered.ts', 'src/api/packsForBatch.ts', 'server/packs.ts'])
  })
})
