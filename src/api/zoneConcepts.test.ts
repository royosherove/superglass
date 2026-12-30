import { describe, expect, it } from 'vitest'
import { shapeThemes } from '../art/registry'
import { createNode } from '../model/defaults'
import { catalogue, listAwsConcepts } from './catalogue'
import { drawnAs, DREW_A_ZONE, idInOverview, isDrawnAsZone, noSign, noSignMeans, ZONE_COLUMN_MEANS, ZONE_MARK_MEANS } from './zoneConcepts'

const THEMES = [...shapeThemes().map((theme) => theme.id), 'a-theme-the-app-does-not-have']

describe('a concept that is drawn as a zone', () => {
  it('is one whose own kind is zone, such as sandbox, boundary and agent-runtime, and no other', () => {
    const concepts = catalogue().concepts
    const zones = concepts.filter(isDrawnAsZone)
    expect(zones.map((concept) => concept.id)).toEqual(expect.arrayContaining(['sandbox', 'boundary', 'agent-runtime']))
    expect(zones.every((concept) => concept.kind === 'zone')).toBe(true)
    expect(concepts.filter((concept) => !isDrawnAsZone(concept)).some((concept) => concept.kind === 'zone')).toBe(false)
    expect(isDrawnAsZone(concepts.find((concept) => concept.id === 'service')!)).toBe(false)
  })

  it.each(THEMES)('is a zone and no picture in the shape theme %s, where a new shape of it with no kind is a zone', (theme) => {
    const zones = catalogue(theme).concepts.filter(isDrawnAsZone)
    expect(zones.map((concept) => concept.id)).toEqual(catalogue().concepts.filter(isDrawnAsZone).map((concept) => concept.id))
    for (const concept of zones) {
      expect(concept.picture).toBe(false)
      expect(drawnAs(concept)).toBe('zone')
      expect(createNode({ concept: concept.id, theme, layerId: 'l1' }).kind).toBe('zone')
    }
  })

  it('is one of the shapes of AWS: the zone AWS account', () => {
    expect(listAwsConcepts().filter(isDrawnAsZone).map((concept) => concept.id)).toEqual(['aws-account'])
  })
})

describe('the word after the id of a concept', () => {
  it('is picture where the shape theme draws a picture and the kind of the concept where it draws none', () => {
    for (const concept of catalogue().concepts) expect(drawnAs(concept)).toBe(concept.picture ? 'picture' : concept.kind)
    expect(catalogue().concepts.some((concept) => drawnAs(concept) === 'picture')).toBe(true)
  })

  it('is explained in one line where a row says that a picture has no sign, and in none elsewhere', () => {
    const [van, service, sandbox] = ['everyday-van', 'service', 'sandbox'].map((id) => catalogue().concepts.find((concept) => concept.id === id)!)
    expect([van, service, sandbox].map(noSign)).toEqual(['no sign', '', ''])
    expect(noSignMeans([service, van])).toEqual(['"no sign": "style.markColor" has nothing to colour on that picture. "fill" colours it.'])
    expect(noSignMeans([service, sandbox])).toEqual([])
  })

  it('marks the id of an overview with (zone), seven letters, for a concept that is drawn as a zone alone', () => {
    for (const concept of catalogue().concepts) expect(idInOverview(concept)).toBe(isDrawnAsZone(concept) ? `${concept.id} (zone)` : concept.id)
  })
})

describe('the words that say what a zone concept is', () => {
  const ids = catalogue().concepts.map((concept) => concept.id)
  const namesAConcept = (text: string): boolean => ids.some((id) => new RegExp(`(^|[^a-z-])${id}($|[^a-z-])`).test(text))

  it.each([
    ['the sentence of an overview', ZONE_MARK_MEANS, 160, '"kind"', '"roundedBox"'],
    ['the sentence of a terminal', ZONE_COLUMN_MEANS, 160, '--kind', '--kind roundedBox'],
    ['the clause of an answer', DREW_A_ZONE, 120, '"kind"', '"roundedBox"'],
  ])('%s says a zone, a region that holds other shapes, and the field that draws a plain shape, in one line of fixed words', (_what, text, most, field, example) => {
    expect(text).toContain('drawn as a zone, a region that holds other shapes')
    expect(text).toContain(field)
    expect(text).toContain(example)
    expect(text).toContain('a plain shape')
    expect(text.length).toBeLessThanOrEqual(most)
    expect(text).not.toContain('\n')
    expect(namesAConcept(text)).toBe(false)
  })
})
