import { describe, expect, it } from 'vitest'
import { arrivalOf, CAME_LATER, leadsOnlyTypedWhole, leavesEverydayWords, packLettersCountLeast } from './arrivals'
import { CONCEPTS, SHIPPED_PACKS } from './defaults'

describe('when a shape came', () => {
  const place = new Map(CONCEPTS.map((concept, at) => [concept.id, at]))
  const places = (pack: string): number[] => (SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes ?? []).map((shape) => place.get(shape.id) ?? -1)
  const withTheFirst = CONCEPTS.filter((concept) => arrivalOf(concept.id) === 0).map((concept) => place.get(concept.id) ?? -1)

  it('names packs that come with the app and bring shapes, each once', () => {
    expect(CAME_LATER.filter((pack) => places(pack).length === 0)).toEqual([])
    expect(new Set(CAME_LATER).size).toBe(CAME_LATER.length)
  })

  // A pack that is new and not named would count with the first catalogue, and its shapes stand last: this row then names every pack before it.
  it('names every pack whose shapes stand in the catalogue after the first catalogue', () => {
    const lastOfTheFirst = Math.max(...withTheFirst)
    expect(CAME_LATER.filter((pack) => Math.min(...places(pack)) < lastOfTheFirst)).toEqual([])
  })

  it('is 0 for a shape of the first catalogue and the place of its pack for a later one', () => {
    expect(['ephemeral-agent', 'agent-loop', 'audit-log', 'database'].map(arrivalOf)).toEqual([0, 0, 0, 0])
    expect(arrivalOf('c4-container')).toBe(1)
    expect(arrivalOf('programs-log-file')).toBe(CAME_LATER.indexOf('programs') + 1)
    expect(arrivalOf('data-catalog')).toBe(CAME_LATER.indexOf('data-platforms') + 1)
    expect(arrivalOf('threat-step')).toBe(CAME_LATER.indexOf('threat') + 1)
    expect(arrivalOf('incident-evidence')).toBe(CAME_LATER.indexOf('incident') + 1)
    expect(arrivalOf('data-parts-pointer')).toBe(CAME_LATER.indexOf('data-parts') + 1)
    expect(arrivalOf('identity-parts-group')).toBe(CAME_LATER.indexOf('identity-parts') + 1)
    expect(arrivalOf('text-blocks-title')).toBe(CAME_LATER.length)
  })

  it('is nothing for a shape that no pack of the app brings', () => {
    expect(arrivalOf('no-such-shape')).toBeUndefined()
  })

  it('holds to whole words the shapes of the pack “Data platforms” and of the packs after it, and no shape before', () => {
    const held = CAME_LATER.filter((pack) => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.every((shape) => leadsOnlyTypedWhole(arrivalOf(shape.id) ?? 0)))
    expect(held).toEqual(CAME_LATER.slice(CAME_LATER.indexOf('data-platforms')))
    expect([0, CAME_LATER.indexOf('programs') + 1].map(leadsOnlyTypedWhole)).toEqual([false, false])
  })

  it('leaves everyday words to older shapes from the pack “Threat modelling” on, and with no shape before', () => {
    const leaving = CAME_LATER.filter((pack) => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.every((shape) => leavesEverydayWords(arrivalOf(shape.id) ?? 0)))
    expect(leaving).toEqual(CAME_LATER.slice(CAME_LATER.indexOf('threat')))
    expect([0, CAME_LATER.indexOf('data-platforms') + 1].map(leavesEverydayWords)).toEqual([false, false])
  })

  it('counts a word that only the letters of the id of a pack hold least from the pack “Text blocks” on, and for no shape before', () => {
    const least = CAME_LATER.filter((pack) => SHIPPED_PACKS.find((taken) => taken.id === pack)?.shapes.every((shape) => packLettersCountLeast(arrivalOf(shape.id) ?? 0)))
    expect(least).toEqual(CAME_LATER.slice(CAME_LATER.indexOf('text-blocks')))
    expect([0, CAME_LATER.indexOf('identity-parts') + 1].map(packLettersCountLeast)).toEqual([false, false])
  })

  it('is nothing for a service of AWS and for a shape of a copied pack, which no rule of an arrival holds', () => {
    expect(['aws-lambda', 'aws-s3', 'x-text-blocks.title'].map(arrivalOf)).toEqual([undefined, undefined, undefined])
  })
})
