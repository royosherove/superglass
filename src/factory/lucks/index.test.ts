import { describe, expect, it } from 'vitest'
import { importsOf, loadedWith } from '../../testing/imports'
import * as face from './index'

/**
 * The pure face of "lucks" (two files, never one): `index.ts` is all that `src/api`,
 * the server and the other pure folders may import. This test follows the imports from it, as
 * `src/factory/simulate/index.test.ts` does for Simulate's face (a search for a word would be red on its first
 * run: words such as "Context window" stand in strings of the engine's closure).
 */

describe('the pure face of lucks', () => {
  const loaded = loadedWith('src/factory/lucks/index.ts')

  it('loads no package of the interface: no React, no store, no three.js', () => {
    expect([...loaded.packages.keys()]).toEqual([])
  })

  it('loads no file of the page: no store, no runtime, no stage, no playback, and neither the page\'s half nor the worker', () => {
    const forbidden = loaded.files.filter((file) => file.startsWith('src/store/') || ['src/factory/runStore.ts', 'src/factory/stage.ts', 'src/factory/playback.ts', 'src/factory/index.ts', 'src/factory/lucks/live.ts', 'src/factory/lucks/client.ts', 'src/factory/lucks/lucks.worker.ts'].includes(file))
    expect(forbidden).toEqual([])
    // It does load the engine, Simulate's face and the words: the loop that follows the imports sees them.
    expect(loaded.files).toContain('src/factory/engine/simulate.ts')
    expect(loaded.files).toContain('src/factory/simulate/index.ts')
    expect(loaded.files).toContain('src/factory/words/lucks.ts')
  })

  it('keeps the page\'s half apart: `live.ts` alone imports the worker\'s client, and the worker imports nothing of the page', () => {
    expect(importsOf('src/factory/lucks/live.ts').some((one) => one.from === './client' && one.runs)).toBe(true)
    for (const file of ['index.ts', 'one.ts', 'tally.ts', 'say.ts', 'work.ts', 'types.ts', 'lucks.worker.ts', 'client.ts']) {
      expect(importsOf(`src/factory/lucks/${file}`).filter((one) => one.runs && (one.from === './live' || (file !== 'live.ts' && one.from === './client')))).toEqual([])
    }
    const worker = loadedWith('src/factory/lucks/lucks.worker.ts')
    expect([...worker.packages.keys()]).toEqual([])
    expect(worker.files.filter((file) => file.startsWith('src/store/') || file === 'src/factory/runStore.ts' || file === 'src/factory/lucks/live.ts' || file === 'src/factory/lucks/client.ts')).toEqual([])
  })

  it('publishes the names the sisters and the server build on', () => {
    expect(Object.keys(face).sort()).toEqual(
      ['LUCKS', 'LUCK_GROUPS', 'MIXED_TIP', 'NO_LUCK', 'NO_LUCK_IN_A_TOUR', 'PAIR_SAME', 'SLICE_EVENTS', 'bestOf', 'countRuns', 'groupOf', 'luckOf', 'lucksText', 'mostCommon', 'namerOf', 'pairOf', 'sayCameTo', 'sayFilling', 'sayLucks', 'sayLucksTip', 'sayMet', 'sayMixed', 'sayMixedOnCard', 'sayNoLuck', 'sayOrder', 'sayPair', 'sayRunOfThose', 'saySample', 'saySpread', 'sayStanding', 'sayWhyNot', 'standingOf', 'summaryFrom', 'summaryOf', 'tallyDigest', 'tallyOf', 'typicalOf', 'worseFirst', 'worstOf'].sort(),
    )
    expect(face.LUCKS).toBe(40)
  })
})
