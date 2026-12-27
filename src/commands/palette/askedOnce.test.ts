import { describe, expect, it, vi } from 'vitest'
import { shapeThemes } from '../../art'
import { AWS_RESOURCE_CONCEPTS, CONCEPTS } from '../../model/defaults'
import { isSetCommand, themeCommands } from '../defs/themes'
import { fold, typedWords } from '../fuzzy'
import { commandHint } from '../meta'
import type { Command } from '../registry'
import { shapesNamed } from './named'
import { foundHow, known, LONGEST_TEXT_KEPT, MOST_TEXTS_KEPT, whatRowIs } from './order'
import { listed } from './testkit'

/*
 * WHAT A KEY CANNOT CHANGE IS ASKED ONCE. The list is made anew at every key, for every command. What a shape's command is, and how its shape's name
 * is compared, stand with the command and the shape; which icon sets there are is a question for the id of a set's command alone. Counted, not timed.
 * And what follows from the typing alone is not worked out again for a command that it cannot be about, nor the words of a text cut again while they are kept.
 * The kept words stand as long as the module: each row below asks with a command and typings of its own.
 */

vi.mock('../../art', async (original) => {
  const art = await original<typeof import('../../art')>()
  return { ...art, shapeThemes: vi.fn(art.shapeThemes) }
})
vi.mock('../fuzzy', async (original) => {
  const fuzzy = await original<typeof import('../fuzzy')>()
  return { ...fuzzy, typedWords: vi.fn(fuzzy.typedWords), fold: vi.fn(fuzzy.fold) }
})

/** A shape whose label is not its name: its command is typed whole by either. */
const SHAPE = CONCEPTS.find((concept) => concept.name.toLowerCase() !== concept.label.toLowerCase())!
const arms = (concept: string): Command => ({ id: `insert.concept.${concept}`, title: concept, group: 'Insert', run: () => {} })
/** A command that no table of other wordings names. */
const plain = (name: string): Command => ({ id: `made.up.${name}`, title: `Plain ${name}`, group: 'Insert', run: () => {} })
/** The command of a resource icon of AWS, made up: the id alone says what its row is. */
const icon = (name: string, title: string, keywords = ''): Command => ({ id: `insert.concept.aws-res-${name}`, title, keywords, group: 'Insert', run: () => {} })
/** The words a resource icon is found by, as the one text that is cut: its title, second line and keywords. */
const wordsOf = (command: Command): string => `${command.title} ${commandHint(command.id) ?? ''} ${command.keywords ?? ''}`
/** How often a text was folded to be compared. */
const folded = (text: string): number => vi.mocked(fold).mock.calls.filter(([one]) => one === text).length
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

  it('a command that has no other wording: what was typed is not cut into words to ask for one', () => {
    const one = known(plain('lantern'))
    expect([one.by.asked, one.by.debuggers]).toEqual([[], []])
    vi.mocked(typedWords).mockClear()
    expect(foundHow(one, 'zq xv')).toBeNull()
    expect(cutIntoWords('zq xv')).toBe(0)
  })

  it('a list twice as long, of commands that have no other wording: what was typed is cut into words no more often', () => {
    const made = Array.from({ length: 80 }, (_, at) => plain(`kettle ${at}`))
    const cuts = (commands: readonly Command[]): number => {
      vi.mocked(typedWords).mockClear()
      expect(listed(commands, 'zq xw')).toEqual([])
      return cutIntoWords('zq xw')
    }
    expect(cuts(made)).toBe(cuts(made.slice(0, 40)))
  })

  it('the words a resource icon is found by: cut once, however many keys are typed', () => {
    const lamp = icon('typing-once-lamp', 'Zorblat Quillfeather: Wimple', 'vexing')
    const one = known(lamp)
    const found = ['zor', 'zorblat  q', 'wim', 'vex', 'quill  wim', 'nothing  here'].map((typed) => foundHow(one, typed) !== null)
    expect(found).toEqual([true, true, true, true, true, false])
    expect(folded(wordsOf(lamp))).toBe(1)
  })

  it('what was typed: cut once for two resource icons, and a typing of marks alone is kept as any other', () => {
    const [fern, moss] = [icon('typing-once-fern', 'Marrow Thistle', 'bracken'), icon('typing-once-moss', 'Thistle Gable')].map((command) => known(command))
    expect([fern, moss].map((one) => foundHow(one, 'thist  gab') !== null)).toEqual([false, true])
    expect(folded('thist  gab')).toBe(1)
    expect([foundHow(fern, ':: --'), foundHow(fern, ':: --')]).toEqual([null, null])
    expect(folded(':: --')).toBe(1)
  })

  it('the kept words have a bound: where so many texts are kept the table is emptied, and a text is then cut once more', () => {
    const one = known(icon('typing-once-kiln', 'Ottoline Pumice'))
    foundHow(one, 'first  asked')
    expect(folded(wordsOf(one.command))).toBe(1)
    for (let at = 0; at < MOST_TEXTS_KEPT; at++) foundHow(one, `asked  ${at}`)
    for (const typed of ['asked  after', 'asked  later']) foundHow(one, typed)
    expect(folded(wordsOf(one.command))).toBe(2)
  })

  it('a text longer than the longest that is kept: cut at every asking, and it finds what it found', () => {
    const one = known(icon('typing-once-vane', 'Harrowgate Spindle'))
    const typing = (letters: number): string => 'harrowgate  spindle  '.repeat(letters).slice(0, letters)
    const [kept, tooLong] = [typing(LONGEST_TEXT_KEPT), typing(LONGEST_TEXT_KEPT + 1)]
    for (const typed of [kept, tooLong]) expect(foundHow(one, typed), `${typed.length} letters`).toStrictEqual(foundHow(one, typed))
    expect([folded(kept), folded(tooLong)]).toEqual([1, 2])
  })

  it('the same answer at the second asking as at the first: for the names of resource icons, and for the names of what every object has', () => {
    const icons = AWS_RESOURCE_CONCEPTS.filter((_, at) => at % Math.floor(AWS_RESOURCE_CONCEPTS.length / 10) === 0).slice(0, 10)
    const ones = [...icons.map((concept) => ({ ...arms(concept.id), title: concept.name })), icon('typing-once-proto', 'Proto Constructor Widget')].map((command) => known(command))
    let seed = 20261227
    const upTo = (most: number): number => {
      seed = (seed * 48271) % 2147483647
      return 1 + (seed % most)
    }
    const typings = [...icons.flatMap(({ name }) => [name, name.slice(0, upTo(name.length)), name.replace(' ', ': '), name.toUpperCase()]), 'constructor', '__proto__']
    for (const one of ones) for (const typed of typings) expect(foundHow(one, typed), `${one.command.id} for ${typed}`).toStrictEqual(foundHow(one, typed))
    expect(icons.map(({ name }, at) => foundHow(ones[at], name) !== null)).toEqual(icons.map(() => true))
    expect(foundHow(ones.at(-1)!, 'constructor')).not.toBeNull()
  })
})
