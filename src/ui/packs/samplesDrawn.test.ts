import { describe, expect, it } from 'vitest'
import { SET_RULES } from '../../art/check'
import { drawableConcepts } from '../../art/grammar'
import blueprint from '../../extend/icons/examples/blueprint.superglass-ext.json'
import type { PackSetFiles } from '../../extend/packs/manifest'
import { SET_SHOWN_LIMITS } from '../../extend/packs/sampleFiles'
import { conceptsDrawnIn } from './samplesDrawn'

/**
 * The few concepts that the list of "Install packs from GitHub" draws in the icon set of a pack: which, in what
 * order, and that a set which the check of a set faults draws nothing.
 */

interface Content {
  pictures?: Record<string, string>
  grammar?: unknown
}

/** The sets that the app keeps to try its check of a set with: each has a fault, most of them something that is no drawing. */
const FAULTED = import.meta.glob<{ content: Content }>('../../extend/icons/examples/hostile/*.superglass-ext.json', { eager: true, import: 'default' })

/** A set as an answer hands one: the grammar as a text, and the pictures by their concepts. */
const filesOf = ({ pictures = {}, grammar }: Content): PackSetFiles => ({ grammar: grammar === undefined ? null : JSON.stringify(grammar), pictures: Object.entries(pictures).map(([name, svg]) => ({ name, svg })) })

const CATALOGUE = drawableConcepts()
const SET_SHOWN_MOST = SET_SHOWN_LIMITS.pictures
const nameOf = (id: string): string => CATALOGUE.find((concept) => concept.id === id)!.name
/** The concepts that Blueprint draws by hand, in the order of the catalogue. */
const BY_HAND = CATALOGUE.flatMap(({ id }) => (Object.hasOwn(blueprint.content.pictures, id) ? [id] : []))
const pictures = (...ids: string[]): Record<string, string> => Object.fromEntries(ids.map((id) => [id, (blueprint.content.pictures as Record<string, string>)[id]]))
const names = (files: PackSetFiles): string[] => conceptsDrawnIn(files).map(({ name }) => name)

describe('the concepts drawn in the icon set of a pack before it is installed', () => {
  it(`draws ${SET_SHOWN_MOST} at the most: those that the set draws by hand in the order of the catalogue, then those that its grammar makes, each under the app's own name of it`, () => {
    const [first, second] = BY_HAND
    const made = CATALOGUE.filter(({ id }) => id !== first && id !== second).slice(0, SET_SHOWN_MOST - 2)
    expect(names(filesOf({ pictures: pictures(second, first), grammar: blueprint.content.grammar }))).toEqual([nameOf(first), nameOf(second), ...made.map(({ name }) => name)])

    expect(BY_HAND.length).toBeGreaterThan(SET_SHOWN_MOST)
    expect(names(filesOf(blueprint.content))).toEqual(BY_HAND.slice(0, SET_SHOWN_MOST).map(nameOf))
    expect(conceptsDrawnIn(filesOf(blueprint.content)).every(({ artwork }) => artwork.width > 0)).toBe(true)
  })

  it('draws of a set with no grammar its own pictures alone, and of a set with a grammar alone what the grammar makes of the first concepts', () => {
    expect(names(filesOf({ pictures: pictures(BY_HAND[2]) }))).toEqual([nameOf(BY_HAND[2])])
    expect(names(filesOf({ grammar: blueprint.content.grammar }))).toEqual(CATALOGUE.slice(0, SET_SHOWN_MOST).map(({ name }) => name))
  })

  it('draws nothing of a set that the check of a set faults: one with an element that is no drawing, a picture in a picture, a press, a load, an address of another place or a picture past its bound', () => {
    expect(Object.keys(FAULTED).length).toBeGreaterThan(10)
    expect(Object.entries(FAULTED).flatMap(([file, { content }]) => (conceptsDrawnIn(filesOf(content)).length > 0 ? [file] : []))).toEqual([])

    const [first] = BY_HAND
    const good = pictures(first)[first]
    const elsewhere = `fill="url(${['https', '//elsewhere.example/paint'].join(String.fromCodePoint(0x3a))})"`
    const past = good.replace(' d="', ` d="${'M1 1'.repeat(SET_RULES.picture / 4)}`)
    expect(past.length).toBeGreaterThan(SET_RULES.picture)
    expect(past).not.toBe(good)
    for (const svg of [good.replace(/fill="[^"]*"/, elsewhere), past]) expect(conceptsDrawnIn(filesOf({ pictures: { [first]: svg }, grammar: blueprint.content.grammar }))).toEqual([])
    expect(names(filesOf({ pictures: { [first]: good } }))).toEqual([nameOf(first)])
  })
})
