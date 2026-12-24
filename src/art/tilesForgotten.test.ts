import { afterEach, describe, expect, it } from 'vitest'
import { CONCEPTS, conceptById, layCopiedConcepts } from '../model/defaults'
import type { ConceptSpec } from '../model/defaults'
import { copiedShapeId } from '../packs/id'
import { forgetTilesOf, lookArtwork, packArtwork, registerShapeTheme, restShapeTheme, themeArtId } from './registry'

/**
 * A concept that is laid for a while leaves nothing behind in the pictures: once its tiles are forgotten, the
 * next question about its id is answered by the concept that stands then, and no other id is touched.
 */

const SLATE = { id: 'row-slate', name: 'Slate', description: 'Made up for a row.' }
const KILN = copiedShapeId('pottery', 'kiln')!
const WHEEL = copiedShapeId('pottery', 'wheel')!
const DRAWN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect data-role="body" fill="#5d7a2d" width="24" height="24"/></svg>'

const made = (id: string, glyph: string): ConceptSpec => ({ ...conceptById('agent')!, id, name: 'Made up', glyph })
/** What the registry says of a concept in the row's theme, by its public questions. */
const asked = (concept: string) => ({ id: themeArtId(SLATE.id, concept), art: packArtwork(`${SLATE.id}/${concept}`) })

const givenBack: Array<() => void> = []
const theme = (artworks: Record<string, string> = {}): void => void givenBack.push(registerShapeTheme(SLATE, artworks))

afterEach(() => {
  layCopiedConcepts([])
  forgetTilesOf([KILN, WHEEL])
  for (const giveBack of givenBack.splice(0)) giveBack()
})

describe('forgetting the tiles of concepts that were laid for a while', () => {
  it('answers a tile for a laid shape with a glyph, and after the forgetting what it answered before the laying', () => {
    theme()
    const before = asked(KILN)
    expect(before).toEqual({ id: null, art: null })
    layCopiedConcepts([made(KILN, 'brain')])
    forgetTilesOf([KILN])
    const laid = asked(KILN)
    expect(laid.id).toBe(`${SLATE.id}/${KILN}`)
    expect(laid.art).not.toBeNull()
    layCopiedConcepts([])
    expect(asked(KILN), 'a kept tile outlives the shape until it is forgotten').toEqual(laid)
    forgetTilesOf([KILN])
    expect(asked(KILN)).toEqual(before)
  })

  it('answers the new tile, never the old, for a shape laid again under the same id with another glyph', () => {
    theme()
    layCopiedConcepts([made(KILN, 'brain')])
    const first = asked(KILN).art
    layCopiedConcepts([])
    forgetTilesOf([KILN])
    layCopiedConcepts([made(KILN, 'cpu')])
    const second = asked(KILN).art
    expect(second).not.toBeNull()
    expect(second).not.toEqual(first)
  })

  it('touches nothing of any other id: a shape of the app and another laid shape keep the very answers they had', () => {
    theme()
    layCopiedConcepts([made(KILN, 'brain'), made(WHEEL, 'cpu')])
    const app = asked('agent')
    const wheel = asked(WHEEL)
    asked(KILN)
    forgetTilesOf([KILN])
    expect(asked('agent').art).toBe(app.art)
    expect(asked(WHEEL).art).toBe(wheel.art)
    expect(asked('agent').id).toBe(app.id)
  })

  it('keeps the answer that came from a file of its own under the id', () => {
    theme({ [KILN]: DRAWN })
    layCopiedConcepts([made(KILN, 'brain')])
    const own = asked(KILN).art
    expect(own).not.toBeNull()
    forgetTilesOf([KILN])
    expect(asked(KILN).art).toBe(own)
  })

  it('draws a shape of the app the same before and after: in a set that has a picture for it and in one that makes its tile of a glyph', () => {
    theme({ agent: DRAWN })
    const glyphed = CONCEPTS.find((concept) => concept.glyph !== undefined && concept.kind !== 'zone' && concept.id !== 'agent')!
    layCopiedConcepts([made(KILN, 'brain')])
    const before = [asked('agent'), asked(glyphed.id), asked(KILN)]
    expect(before.map(({ art }) => art !== null)).toEqual([true, true, true])
    layCopiedConcepts([])
    forgetTilesOf([KILN])
    expect(asked('agent').art).toBe(before[0].art)
    expect(asked(glyphed.id).art).toBe(before[1].art)
    expect(asked(KILN).art).toBeNull()
  })

  it('forgets what a set at rest made of a laid concept, and keeps what the set drew itself', () => {
    const REST = 'x-row-rest'
    const pictureOf = (colour: string): string => DRAWN.replace('#5d7a2d', colour)
    restShapeTheme(REST, { [WHEEL]: DRAWN }, (concept) => (conceptById(concept)?.glyph === 'brain' ? pictureOf('#7a2d6b') : conceptById(concept)?.glyph === 'cpu' ? pictureOf('#a8432f') : undefined))
    layCopiedConcepts([made(KILN, 'brain')])
    const first = lookArtwork(`${REST}/${KILN}`)
    const drawn = lookArtwork(`${REST}/${WHEEL}`)
    layCopiedConcepts([made(KILN, 'cpu')])
    expect(lookArtwork(`${REST}/${KILN}`), 'kept until it is forgotten').toBe(first)
    forgetTilesOf([KILN, WHEEL])
    expect(lookArtwork(`${REST}/${KILN}`)).not.toEqual(first)
    expect(lookArtwork(`${REST}/${WHEEL}`)).toBe(drawn)
  })

  it('walks nothing for an empty list', () => {
    theme()
    const app = asked('agent').art
    forgetTilesOf([])
    expect(asked('agent').art).toBe(app)
  })
})
