// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import type { Places } from '../../lanes'
import { createDocument } from '../../model/defaults'
import { KEPT_MOST, LANES_KEY, memoryId, placesFor, remember } from './memory'

const places = (x: number): Places => ({ shapes: { a: { was: { x, z: 0 }, put: { x: x + 100, z: 0 } } }, connectors: {} })

beforeEach(() => localStorage.clear())

describe('the places from before the lanes, kept in the browser', () => {
  it('are kept by the document’s id and the open diagram', () => {
    const doc = createDocument('One')
    expect(memoryId(doc, '')).toBe(`${doc.id}/`)
    expect(memoryId(doc, 'n1/n2')).toBe(`${doc.id}/n1/n2`)
    expect(remember(memoryId(doc, ''), places(1))).toBe('computer')
    expect(placesFor(memoryId(doc, ''))).toEqual(places(1))
    expect(placesFor(memoryId(doc, 'n1'))).toBeNull()
  })

  it('keep the drawings arranged last, twenty of them, the newest first', () => {
    for (let i = 0; i <= KEPT_MOST; i++) remember(`d${i}/`, places(i))
    expect(placesFor('d0/')).toBeNull()
    expect(placesFor('d1/')).toEqual(places(1))
    remember('d1/', places(50))
    const kept = JSON.parse(localStorage.getItem(LANES_KEY) as string) as Array<{ id: string }>
    expect(kept).toHaveLength(KEPT_MOST)
    expect(kept[0].id).toBe('d1/')
  })

  it('read nothing from a text that is not theirs', () => {
    localStorage.setItem(LANES_KEY, '{"not": "a list"}')
    expect(placesFor('d1/')).toBeNull()
    localStorage.setItem(LANES_KEY, '[{"id": "d1/"}, 7, {"id": "d2/", "places": {"shapes": {}, "connectors": {}}}]')
    expect(placesFor('d1/')).toBeNull()
    expect(placesFor('d2/')).toEqual({ shapes: {}, connectors: {} })
  })
})
