// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { conceptById } from '../../model/defaults'
import { registerEveryCommand } from '../defs/everyCommand'
import { conceptAdded } from '../defs/insert'
import { whatRowIs } from './order'
import { enter, offered } from './tableStates'
import { underTheFold } from './testkit'

/*
 * Every shape of the packs that come with the app, typed by its whole name as “/” opens the list. A new pack is
 * walked with no new line.
 */

vi.mock('../../export', async () => (await import('../defs/standIns')).exportStandIn())
vi.mock('../../persistence', async () => (await import('../defs/standIns')).persistenceStandIn())
vi.mock('../../scene/interaction', async () => (await import('../defs/standIns')).interactionStandIn())

beforeAll(async () => {
  await registerEveryCommand()
}, 240_000)

describe('a shape typed by its whole name', () => {
  it('stands among the rows the list shows at once: every shape of the packs that come with the app, by its name and, but for a resource icon of AWS, by its label', () => {
    enter('B0')
    const shapes = offered().flatMap((command) => {
      const concept = conceptById(conceptAdded(command.id))
      return concept === undefined ? [] : [{ command: command.id, typings: whatRowIs(command.id).resource ? [concept.name] : [concept.name, concept.label] }]
    })
    expect(shapes.length).toBeGreaterThan(1000)
    expect(shapes.flatMap(({ command, typings }) => underTheFold(offered(), command, typings))).toEqual([])
  }, 240_000)
})
