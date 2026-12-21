import { describe, expect, it, vi } from 'vitest'
import type { ModelBody, ModelPicture } from '../../solid/model'
import { fileOf, importsOf, loadedWith } from '../../testing/imports'
import { modelsHere, showModels } from './stageModels'
import type { ModelShown } from './stageModels'

const picture: ModelPicture = { width: 1, height: 1, rgba: new Uint8ClampedArray([255, 255, 255, 255]), seen: 'front' }
const here = (hash: string, painted: ModelPicture | null): ModelShown => ({ state: 'here', hash, body: { plain: true } as ModelBody, picture: painted })

describe('the door of the models that are here, for what is no view of a shape', () => {
  it('answers a model with its flat picture by the model\'s hash, and none for a model that is not here or has no picture yet', () => {
    showModels(new Map<string, ModelShown>([['n1', { state: 'asked' }], ['n2', here('a1'.repeat(32), null)], ['n3', here('b2'.repeat(32), picture)]]))
    expect(modelsHere.by('b2'.repeat(32))).toMatchObject({ hash: 'b2'.repeat(32), picture })
    expect(modelsHere.by('a1'.repeat(32))).toBeNull()
    expect(modelsHere.by('c3'.repeat(32))).toBeNull()
  })

  it('tells of each change once, until it is let go', () => {
    const told = vi.fn()
    const letGo = modelsHere.watch(told)
    showModels(new Map())
    letGo()
    showModels(new Map())
    expect(told).toHaveBeenCalledTimes(1)
  })
})

describe('what a tile of my shapes loads with the picture of a model', () => {
  const TILE = 'src/ui/myShapes/ModelFrontTile.tsx'
  const DOOR = 'src/scene/nodes/stageModels.ts'

  /** Every file that is loaded with `entry` by a line that runs, a lazy one too, walked up to `door` and not past it. */
  function loadedUpTo(entry: string, door: string): string[] {
    const files = new Set([entry])
    const queue = [entry]
    for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
      if (file === door) continue
      for (const { from, runs } of importsOf(file)) {
        const next = runs ? fileOf(from, file) : null
        if (next !== null && /[.]tsx?$/.test(next) && !files.has(next)) {
          files.add(next)
          queue.push(next)
        }
      }
    }
    return [...files]
  }

  it('is the door of the stage and nothing of the reader of models or of what holds them', () => {
    const loaded = loadedUpTo(TILE, DOOR)
    expect(loaded).toContain(DOOR)
    expect(loaded.filter((file) => file.startsWith('src/solid/model/') || file === 'src/scene/nodes/modelsHeld.ts')).toEqual([])
  })

  it('the door itself reads the types of the reader alone, and asks for the holder of the models when a shape that stands by one is drawn', () => {
    const { files } = loadedWith(DOOR)
    expect(files).toContain('src/scene/nodes/modelsHeld.ts')
    expect(importsOf(DOOR).filter((line) => line.runs && line.takes !== '').flatMap((line) => fileOf(line.from, DOOR) ?? []).filter((file) => file.startsWith('src/solid/model/') || file.endsWith('modelsHeld.ts'))).toEqual([])
  })
})
