import { describe, expect, it, vi } from 'vitest'
import { shapeThemes } from '../../art'
import { AWS_RESOURCE_CONCEPTS, CONCEPTS } from '../../model/defaults'
import { isSetCommand, themeCommands } from '../defs/themes'
import { typedWords } from '../fuzzy'
import type { Command } from '../registry'
import { shapesNamed } from './named'
import { whatRowIs } from './order'

/*
 * WHAT A KEY CANNOT CHANGE IS ASKED ONCE. The list is made anew at every key, for every command. What a shape's command is, and how its shape's name
 * is compared, stand with the command and the shape; which icon sets there are is a question for the id of a set's command alone. Counted, not timed.
 */

vi.mock('../../art', async (original) => {
  const art = await original<typeof import('../../art')>()
  return { ...art, shapeThemes: vi.fn(art.shapeThemes) }
})
vi.mock('../fuzzy', async (original) => {
  const fuzzy = await original<typeof import('../fuzzy')>()
  return { ...fuzzy, typedWords: vi.fn(fuzzy.typedWords) }
})

/** A shape whose label is not its name: its command is typed whole by either. */
const SHAPE = CONCEPTS.find((concept) => concept.name.toLowerCase() !== concept.label.toLowerCase())!
const arms = (concept: string): Command => ({ id: `insert.concept.${concept}`, title: concept, group: 'Insert', run: () => {} })
/** How often a text was cut into its words to be compared. */
const cutIntoWords = (text: string): number => vi.mocked(typedWords).mock.calls.filter(([cut]) => cut === text).length

describe('what a key cannot change is asked once', () => {
  it('what a shape’s command is: the one answer at every key, and nobody can write into it', () => {
    for (const id of [arms(SHAPE.id).id, arms('aws-lambda').id, arms(AWS_RESOURCE_CONCEPTS[0].id).id]) {
      expect(whatRowIs(id), id).toBe(whatRowIs(id))
      expect(Object.isFrozen(whatRowIs(id)), id).toBe(true)
    }
  })

  it('which icon sets there are: asked for the id of a set’s command, and for no other id', () => {
    const sets = themeCommands().map((command) => command.id).filter(isSetCommand)
    expect(sets.length).toBeGreaterThan(1)
    vi.mocked(shapeThemes).mockClear()
    for (const id of ['edit.undo', 'insert.connector', 'insert.cylinder', arms(SHAPE.id).id]) expect(whatRowIs(id).iconSet, id).toBeUndefined()
    expect(shapeThemes).not.toHaveBeenCalled()
    for (const id of sets) expect(whatRowIs(id), id).toEqual({ kind: 'command', iconSet: true })
    expect(shapeThemes).toHaveBeenCalledTimes(sets.length)
  })

  it('how a shape’s name and label are compared: cut into words once, however many keys are typed', () => {
    const shape = arms(SHAPE.id)
    const commands = [shape, arms('queue')]
    vi.mocked(typedWords).mockClear()
    const named = [SHAPE.name.toUpperCase(), SHAPE.label.toUpperCase(), ` ${SHAPE.name.toUpperCase()}`, 'zq'].map((typed) => shapesNamed(commands, typed).has(shape))
    expect(named).toEqual([true, true, true, false])
    expect([cutIntoWords(SHAPE.name), cutIntoWords(SHAPE.label)]).toEqual([1, 1])
  })
})
