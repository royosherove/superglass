import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { isFormerFill, isShapeTheme, isUnknownSet, lookArtwork, packArtwork } from '../../art/registry'
import { accept, add, forgetExtensions, offer, putBack, setOn } from '../client'
import type { Extension } from '../format'
import { registerKind } from '../kinds'
import { knownById } from '../known'
import { forgetTaking, registerTaker } from '../taking'
import { iconsKind, iconsWork } from './kind'
import { papersAfter, papersOf } from './papers'
import { keepShelfSetsAtRest } from './rest'
import { take } from './take'
import { iconsWork as work } from './work'
import type { IconsContent } from './work'

/**
 * The papers a set had, from the kind's own answer through the mechanism's
 * real shelf to the registry; what a put that says "merge" comes to; and the shelf's sets that nobody draws,
 * kept at rest.
 */

const BLUE = '#0b3d91'
const GREEN = '#0b6b3a'
const RED = '#8a1c1c'
const example = (name: string): Record<string, unknown> =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`./examples/${name}.superglass-ext.json`, import.meta.url)), 'utf8')) as Record<string, unknown>
/** The grammar example under another id (each test its own: the registry remembers a set that was given back), with this paper. */
const set = (id: string, paper: string) => {
  const file = example('blueprint-grammar')
  return { ...file, id, content: { grammar: { ...(file.content as { grammar: object }).grammar, paper } } }
}
const grammar = (paper: string): IconsContent => ({ pictures: {}, grammar: { paper, ink: '#ffffff', pen: 2, dash: false, corner: 6, frames: {}, sign: 'glyph' } })
const kept = (id: string) => knownById(id)?.extension as Extension<IconsContent>

let takeBack: (() => void)[] = []
beforeEach(() => {
  takeBack = [registerKind(iconsKind, iconsWork), registerTaker('icons', take)]
})
afterEach(async () => {
  await forgetExtensions()
  forgetTaking()
  for (const back of takeBack) back()
})

describe('the papers a set had, as the kind answers them', () => {
  it('are the paper that gives way, after those before it, oldest first', () => {
    const first = papersAfter(undefined, grammar(BLUE), grammar(GREEN))
    expect(first).toEqual({ papers: [BLUE] })
    expect(papersAfter(first, grammar(GREEN), grammar(RED))).toEqual({ papers: [BLUE, GREEN] })
  })

  it('never hold the present paper: a paper the set has again is no former one', () => {
    expect(papersAfter({ papers: [BLUE] }, grammar(GREEN), grammar(BLUE))).toEqual({ papers: [GREEN] })
    expect(papersAfter({ papers: [BLUE] }, grammar(BLUE), grammar(BLUE))).toEqual({ papers: [] })
  })

  it('hold each paper once, and the newest twenty', () => {
    expect(papersAfter({ papers: [BLUE, GREEN] }, grammar(BLUE), grammar(RED))).toEqual({ papers: [GREEN, BLUE] })
    const many = Array.from({ length: 30 }, (_, i) => `#0000${String(i).padStart(2, '0')}`)
    const after = papersAfter({ papers: many }, grammar(BLUE), grammar(RED)).papers
    expect(after).toHaveLength(20)
    expect(after.at(-1)).toBe(BLUE)
  })

  it('are none for a set with no grammar, and for a kept answer that is not the kind\'s own', () => {
    expect(papersAfter(undefined, { pictures: {} }, grammar(BLUE))).toEqual({ papers: [] })
    for (const strange of [undefined, null, 'papers', 7, [], { papers: 'blue' }, { papers: [1, null] }]) expect(papersOf(strange)).toEqual([])
    expect(papersOf({ papers: [BLUE, 3, GREEN] })).toEqual([BLUE, GREEN])
  })
})

describe('the papers a set had, through the shelf to the registry', () => {
  it('are kept with the set at each change of its paper, and the registry knows them the moment the set is taken in again', async () => {
    const id = 'x-papers-kept'
    expect((await add(set(id, BLUE))).ok).toBe(true)
    expect(kept(id).remembered).toBeUndefined()
    expect(isFormerFill(id, BLUE)).toBe(false)

    expect((await add(set(id, GREEN))).ok).toBe(true)
    expect(kept(id).remembered).toEqual({ papers: [BLUE] })
    expect(isFormerFill(id, BLUE)).toBe(true)
    expect(isFormerFill(id, BLUE.toUpperCase())).toBe(true)
    expect(isFormerFill(id, GREEN)).toBe(false)

    expect((await add(set(id, RED))).ok).toBe(true)
    expect(kept(id).remembered).toEqual({ papers: [BLUE, GREEN] })
    expect(isFormerFill(id, GREEN)).toBe(true)
  })

  it('stay known while the set is switched off', async () => {
    const id = 'x-papers-off'
    await add(set(id, BLUE))
    await add(set(id, GREEN))
    await setOn(id, false)
    expect(isShapeTheme(id)).toBe(false)
    expect(isFormerFill(id, BLUE)).toBe(true)
  })

  it('are kept through "Put back", which makes the paper that gives way a former one', async () => {
    const id = 'x-papers-back'
    await add(set(id, BLUE))
    await add(set(id, GREEN))
    expect((await putBack(id)).ok).toBe(true)
    expect(kept(id).content.grammar?.paper).toBe(BLUE)
    expect(kept(id).remembered).toEqual({ papers: [GREEN] })
    expect(isFormerFill(id, GREEN)).toBe(true)
    expect(isFormerFill(id, BLUE)).toBe(false)
  })

  it('are never taken from a caller: a file that says them is read without them', async () => {
    const id = 'x-papers-said'
    expect((await add({ ...set(id, BLUE), remembered: { papers: [RED] } })).ok).toBe(true)
    expect(kept(id).remembered).toBeUndefined()
    expect(isFormerFill(id, RED)).toBe(false)
  })
})

describe('a put that says "merge"', () => {
  it('lays the sent pictures over the kept ones and keeps the grammar where none was sent', () => {
    const picture = (fill: string) => `<svg viewBox="0 0 100 100"><rect x="1" y="1" width="98" height="98" fill="${fill}" data-role="body"/></svg>`
    const keptSet: IconsContent = { ...grammar(BLUE), pictures: { inbox: picture(BLUE), queue: picture(RED) } }
    expect(work.merges?.(keptSet, { pictures: { inbox: picture(GREEN), developer: picture(GREEN) } })).toEqual({
      pictures: { inbox: picture(GREEN), queue: picture(RED), developer: picture(GREEN) },
      grammar: keptSet.grammar,
    })
    expect(work.merges?.(keptSet, grammar(GREEN))).toEqual({ pictures: keptSet.pictures, grammar: grammar(GREEN).grammar })
    expect(work.merges?.({ pictures: { inbox: picture(BLUE) } }, { pictures: { queue: picture(RED) } })).toEqual({ pictures: { inbox: picture(BLUE), queue: picture(RED) } })
  })
})

describe('the sets of the shelf that nobody draws', () => {
  it('are at rest from the moment the shelf holds them: an offered set and a switched-off one are known, and nothing of them is drawn', async () => {
    keepShelfSetsAtRest()
    const id = 'x-rest-offered'
    expect(isUnknownSet(id)).toBe(true)
    expect((await offer(set(id, GREEN))).ok).toBe(true)
    expect(isShapeTheme(id)).toBe(false)
    expect(isUnknownSet(id)).toBe(false)
    // A new shape's look is the set's own (its paper), while Icon tiles' picture is what is drawn.
    expect(lookArtwork(`${id}/inbox`)?.bodyFill).toBe(GREEN)
    expect(packArtwork(`${id}/inbox`)).toBe(packArtwork('tiles/inbox'))

    await accept(id)
    expect(isShapeTheme(id)).toBe(true)
    expect(packArtwork(`${id}/inbox`)?.bodyFill).toBe(GREEN)
  })

  it('rest with the state the shelf has now, and with the papers it had', async () => {
    keepShelfSetsAtRest()
    const id = 'x-rest-changed'
    await add(set(id, BLUE))
    await setOn(id, false)
    // Changed while it is off: nobody takes it in, and what rests is the new state.
    expect((await add(set(id, GREEN))).ok).toBe(true)
    expect(isShapeTheme(id)).toBe(false)
    expect(lookArtwork(`${id}/inbox`)?.bodyFill).toBe(GREEN)
    expect(isFormerFill(id, BLUE)).toBe(true)
  })
})
