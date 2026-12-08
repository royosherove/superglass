// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { registerEveryCommand } from '../defs/everyCommand'
import { enter, offered } from './tableStates'
import { listed } from './testkit'
import { WALKED_AS_IT_WAS } from './walkAsItWas'
import { walkTypings } from './walkTypings'

/*
 * THE WALK BETWEEN LAYERS, by every wording ./walkTypings.ts puts together, on the real registry with the middle
 * layer in hand. Whatever led with a row that walks before the list had pairs that end (./walkAsItWas.ts) leads
 * with that row still: never with a row that changes the drawing. Without exception: “a” or “an” before a typing
 * changes nothing of what it leads with (“a layer above” walks, as “layer above” does).
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

const WALKS = ['layer.up', 'layer.down'] as const

/** The typings that walked and do not lead as they must, each with the row that leads. */
function ledAstray(walk: (typeof WALKS)[number]): string[] {
  enter('MID')
  const commands = offered()
  return WALKED_AS_IT_WAS[walk].flatMap((typed) => {
    const first = listed(commands, typed)[0]?.command.id
    return first === walk ? [] : [`“${typed}”: ${first}`]
  })
}

describe('a typing that walked to a layer before the list had pairs', () => {
  it('is one the test generates: the typings and what main gave for them stay in step', () => {
    const generated = new Set(walkTypings())
    expect(WALKS.flatMap((walk) => WALKED_AS_IT_WAS[walk]).filter((typed) => !generated.has(typed))).toEqual([])
  })

  // Some five hundred lists on the whole registry: the time of a test is not the measure here.
  it.each(WALKS)('walks still (%s leads), after an article too: no row that changes the drawing leads unasked', (walk) => {
    expect(ledAstray(walk)).toEqual([])
  }, 240_000)
})
