import { describe, expect, it } from 'vitest'
import { CLASSIC_THEME, shapeThemes } from '../../art/registry'
import { conceptById, conceptLook } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import { CAST, standingFree } from './cast'
import type { ContainerKey } from './cast'

const KEYS = Object.keys(CAST) as ContainerKey[]

/** The shapes that the cast names for the kinds of its containers, each once: every shape that is not the C4 shape of its container. */
const KINDS = [...new Set(KEYS.map((key) => standingFree(key).concept as string).filter((shape, at) => shape !== CAST[KEYS[at]].concept))]

/** The icon sets that draw pictures: every set of the app but Classic shapes. */
const SETS = shapeThemes()
  .map((set) => set.id)
  .filter((set) => set !== CLASSIC_THEME)

describe('the cast of the bike share', () => {
  it('names the shape of its kind for seven containers, an app, a gateway, a queue, a service or a database, and none for the dock, which stays a C4 container', () => {
    expect(KEYS.map((key) => [key, standingFree(key).concept])).toEqual([
      ['riders_app', 'client'],
      ['workshop_page', 'client'],
      ['dock', 'c4-container'],
      ['gateway', 'gateway'],
      ['dock_events', 'queue'],
      ['rentals', 'service'],
      ['payments', 'service'],
      ['database', 'database'],
    ])
  })

  it('words a container that stands free of a machine with its two lines of C4 words', () => {
    expect(KEYS.map((key) => standingFree(key).label)).toEqual(KEYS.map((key) => CAST[key].label))
  })

  it('keeps the C4 shape of every container for where it stands in a machine: six containers, a message queue and a database', () => {
    expect(KEYS.map((key) => CAST[key].concept)).toEqual(['c4-container', 'c4-container', 'c4-container', 'c4-container', 'c4-queue', 'c4-container', 'c4-container', 'c4-database'])
  })

  it.each(KINDS)('names for a kind the shape "%s", which the app has: no plain shape and no zone, and a picture in every icon set that has pictures', (shape) => {
    const drawn = conceptById(shape) as ConceptSpec
    expect([drawn?.id, drawn?.plain ?? false, drawn?.kind === 'zone']).toEqual([shape, false, false])
    expect(SETS.length).toBeGreaterThan(1)
    expect(SETS.map((set) => [conceptLook(drawn, set).kind, conceptLook(drawn, set).art])).toEqual(SETS.map((set) => ['art', `${set}/${shape}`]))
  })

  it('draws the queue an eighth larger than its shape, in width and depth alike, and every other container at the size of its shape', () => {
    const larger = KEYS.flatMap((key) => {
      const { concept, size } = standingFree(key)
      const own = conceptLook(conceptById(concept) as ConceptSpec, CLASSIC_THEME).size
      return size ? [[key, (size.width ?? 0) / own.width, (size.depth ?? 0) / own.depth]] : []
    })
    expect(larger).toEqual([['dock_events', 1.125, 1.125]])
  })
})
