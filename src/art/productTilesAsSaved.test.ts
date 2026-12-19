import { describe, expect, it } from 'vitest'
import { conceptById, conceptLook, createNode } from '../model/defaults'

/**
 * What the file of a drawing held of a product's shape while the app still made its tile, to the letter: the id
 * of the picture, its size and its style, never the picture. Icon tiles has drawn these tiles since. A new shape
 * must still be this text, so that a drawing saved before is not changed by a save and shows the drawn tile.
 */
const SAVED_BEFORE: Record<string, string> = {
  jira: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Jira","position":{"x":0,"z":0},"lift":0,"size":{"width":96,"depth":96,"height":18},"rotation":0,"style":{"fill":"#0c4fb3","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"jira","art":"tiles/jira"}',
  linear: '{"id":"a-shape","layerId":"a-layer","kind":"art","label":"Linear","position":{"x":0,"z":0},"lift":0,"size":{"width":96,"depth":96,"height":18},"rotation":0,"style":{"fill":"#4f52b8","stroke":"auto","strokeWidth":0,"textColor":"auto","fontSize":17,"bold":false,"italic":false,"opacity":1},"concept":"linear","art":"tiles/linear"}',
}

/** A new shape of the product in Icon tiles as a file holds it, under a name of its own that every laying shares. */
const laidToday = (concept: string): string =>
  JSON.stringify({ ...createNode({ concept, ...conceptLook(conceptById(concept)!, 'tiles'), layerId: 'a-layer' }), id: 'a-shape' })

describe('a product whose tile Icon tiles has drawn since its shape came', () => {
  it.each(Object.keys(SAVED_BEFORE))('%s: a new shape is, in the file of a drawing, what it was while the app made its tile', (concept) => {
    expect(laidToday(concept)).toBe(SAVED_BEFORE[concept])
  })

  it.each(Object.keys(SAVED_BEFORE))('%s: the file of a drawing names the picture and holds no part of it', (concept) => {
    expect(SAVED_BEFORE[concept]).toContain(`"art":"tiles/${concept}"`)
    expect(SAVED_BEFORE[concept]).not.toMatch(/<svg|data-role|artSvg/)
  })
})
