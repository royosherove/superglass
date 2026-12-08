import { describe, expect, it } from 'vitest'
import { createDocument, createNode } from './defaults'
import { expectSound } from '../persistence/testing/documents'
import { orderedExplanation, wordsOf } from './explanation'
import { EXPLAIN_LIMITS, pictureAllowance, pictureOf, readExplanation } from './explanationRead'
import { JPEG, PNG } from './testing/pictures'
import type { ExplanationBlock } from './types'
import { isEmbeddedImage, LIMITS, parseDocument, serializeDocument } from './validate'

/*
 * A picture in an explanation: which picture it may be (the hostile inputs 11 to 15 of the design), what the
 * reader keeps of a block, and the drawing's allowance for all of them together.
 */

const b64 = (words: string): string => Buffer.from(words, 'utf8').toString('base64')
/** The two other kinds a file may hold: the kind's first bytes and nothing more (a WebP: "RIFF", its size, "WEBP"). */
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
const WEBP = 'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA=='
/** A sound in the same wrapping as a WebP ("RIFF", its size, "WAVE") that calls itself one. */
const SOUND_AS_WEBP = 'data:image/webp;base64,UklGRiQAAABXQVZFZm10IA=='
const SVG_WITH_SCRIPT = `data:image/svg+xml;base64,${b64('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>')}`
/** A PNG of this many characters as it is embedded. */
const pngOf = (characters: number): string => `data:image/png;base64,iVBORw0KGgo${'A'.repeat(characters - 33)}`
const picture = (src: unknown, more: object = {}): unknown[] => [{ block: 'picture', src, alt: 'A shot', ...more }]

describe('a picture an explanation may hold', () => {
  it('is an embedded PNG, JPEG, GIF or WebP, and the app’s rule for an embedded picture holds for each', () => {
    for (const src of [PNG, JPEG, GIF, WEBP]) {
      expect(pictureOf(src), src.slice(0, 30)).toBe(src)
      expect(isEmbeddedImage(src)).toBe(true)
    }
  })

  it('11: is no SVG, with a script or without: a card depends on nothing but the list of four', () => {
    expect(isEmbeddedImage(SVG_WITH_SCRIPT)).toBe(true)
    expect(pictureOf(SVG_WITH_SCRIPT)).toBeNull()
    expect(pictureOf(`data:image/svg+xml;base64,${b64('<svg xmlns="http://www.w3.org/2000/svg"/>')}`)).toBeNull()
  })

  it('12: is not what calls itself one kind and is another: its first bytes are that kind’s', () => {
    expect(pictureOf(`data:image/png;base64,${b64('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')}`)).toBeNull()
    expect(pictureOf('data:image/png,<svg onload=alert(1)>')).toBeNull()
    expect(pictureOf('data:image/png;base64,iVBORw0KGgo" onerror="alert(1)')).toBeNull()
    expect(pictureOf(JPEG.replace('image/jpeg', 'image/png'))).toBeNull()
    expect(pictureOf('data:IMAGE/PNG;base64,iVBORw0KGgo=')).toBeNull()
    expect(pictureOf('data:image/png;charset=utf-8;base64,iVBORw0KGgo=')).toBeNull()
    // A WebP's wrapping is a sound's too: the name after its size says which.
    expect(pictureOf(SOUND_AS_WEBP)).toBeNull()
    expect(pictureOf('data:image/webp;base64,UklGRg==')).toBeNull()
  })

  it('what a picture shows that is written in anything but text is not kept, and that is said; none at all is no fault', () => {
    for (const alt of [42, { words: 'The gate' }, ['The gate'], true]) {
      const { blocks, notes } = readExplanation([{ block: 'picture', src: PNG, alt }])
      expect(blocks, JSON.stringify(alt)).toEqual([{ block: 'picture', src: PNG, alt: '' }])
      expect(notes, JSON.stringify(alt)).toEqual(['Block 1 does not say what the picture shows in words: it is kept without them.'])
    }
    expect(readExplanation([{ block: 'picture', src: PNG }]).notes).toEqual([])
    expect(readExplanation([{ block: 'picture', src: PNG, alt: null }]).notes).toEqual([])
  })

  it('13: is never an address of any server: nothing is asked of anybody when a card shows', () => {
    for (const src of ['https://tracker.example/pixel.png?who=reader', 'http://169.254.169.254/latest/meta-data/', '/api/documents', 'file:///etc/passwd', '//evil.example/x.png', 'blob:https://example.com/1'])
      expect(pictureOf(src), src).toBeNull()
  })

  it('14: is 1,500,000 characters at the most', () => {
    expect(pictureOf(pngOf(EXPLAIN_LIMITS.picture))).not.toBeNull()
    expect(pictureOf(pngOf(EXPLAIN_LIMITS.picture + 1))).toBeNull()
    expect(pictureOf(pngOf(2 * 1024 * 1024))).toBeNull()
  })

  it('is nothing that is no text, and never throws', () => {
    for (const value of [undefined, null, 7, {}, [PNG], true]) expect(pictureOf(value)).toBeNull()
  })
})

describe('a picture as the reader keeps it', () => {
  it('keeps the picture and what it shows, in the order a file writes them', () => {
    expect(readExplanation(picture(PNG))).toEqual({ blocks: [{ block: 'picture', src: PNG, alt: 'A shot' }], notes: [], unknown: [] })
    expect(Object.keys(readExplanation([{ alt: 'A shot', src: PNG, block: 'picture' }]).blocks[0])).toEqual(['block', 'src', 'alt'])
    expect(Object.keys(orderedExplanation({ id: 'x', blocks: [{ alt: 'A shot', src: PNG, block: 'picture' }] }).blocks[0])).toEqual(['block', 'src', 'alt'])
  })

  it('11 to 14: leaves a block out whose picture may not be held, and says the bound', () => {
    for (const src of [SVG_WITH_SCRIPT, 'data:image/png,<svg onload=alert(1)>', 'https://tracker.example/pixel.png', 'http://169.254.169.254/', '/api/documents', pngOf(2 * 1024 * 1024), 7, {}]) {
      const { blocks, notes } = readExplanation([...picture(src), { block: 'text', runs: ['kept'] }])
      expect(blocks, String(src).slice(0, 40)).toEqual([{ block: 'text', runs: [{ text: 'kept' }] }])
      expect(notes).toEqual(['Block 1 is not an embedded picture (a PNG, JPEG, GIF or WebP of 1,500,000 characters at most): it was left out.'])
    }
  })

  it('15: keeps four pictures of an explanation and says once that the rest were left out', () => {
    const { blocks, notes } = readExplanation(Array.from({ length: 6 }, () => picture(PNG)[0]))
    expect(blocks).toHaveLength(EXPLAIN_LIMITS.pictures)
    expect(notes).toEqual(['An explanation has 4 pictures at most: the rest were left out.'])
  })

  it('drops every field nobody asked for: a handler, a style, a second source', () => {
    const { blocks, unknown } = readExplanation(picture(PNG, { onerror: 'alert(1)', srcset: 'https://evil.example/x.png 2x', style: 'position:fixed;inset:0', title: 'x" onload="alert(1)' }))
    expect(blocks).toEqual([{ block: 'picture', src: PNG, alt: 'A shot' }])
    expect(unknown.map((one) => one.key).sort()).toEqual(['onerror', 'srcset', 'style', 'title'])
  })

  it('keeps a block with no picture at all: a picture that is not there keeps its place', () => {
    expect(readExplanation([{ block: 'picture', alt: 'The gate' }])).toEqual({ blocks: [{ block: 'picture', alt: 'The gate' }], notes: [], unknown: [] })
    expect(Object.hasOwn(orderedExplanation({ id: 'x', blocks: [{ block: 'picture', alt: 'The gate' }] }).blocks[0], 'src')).toBe(false)
  })

  it('what a picture shows is one line of 200 characters at the most, and nothing where it is no text', () => {
    const long = readExplanation(picture(PNG, { alt: `  The\ngate ${'!'.repeat(500)}` })).blocks[0]
    expect(long).toMatchObject({ block: 'picture' })
    expect((long as { alt: string }).alt.length).toBeLessThanOrEqual(EXPLAIN_LIMITS.alt)
    expect((long as { alt: string }).alt.startsWith('The gate !')).toBe(true)
    expect(readExplanation(picture(PNG, { alt: 7 })).blocks).toEqual([{ block: 'picture', src: PNG, alt: '' }])
    expect(readExplanation(picture(PNG, { alt: '" onerror="alert(1)' })).blocks).toEqual([{ block: 'picture', src: PNG, alt: '" onerror="alert(1)' }])
  })

  it('names a picture by what it shows where words alone are shown', () => {
    const blocks: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'See' }] }, { block: 'picture', src: PNG, alt: 'The gate' }, { block: 'picture', alt: '' }]
    expect(wordsOf(blocks)).toBe('See (picture: The gate) (picture)')
  })
})

describe('the allowance of a drawing for the pictures of its explanations', () => {
  const blocksOf = (...sizes: number[]): ExplanationBlock[] => sizes.map((size) => ({ block: 'picture', src: pngOf(size), alt: '' }))

  it('keeps pictures in the order they are read until they are past it, and a smaller one may still fit', () => {
    const allowance = pictureAllowance(1_000)
    const first = blocksOf(600)
    expect(allowance.within(first)).toBe(first)
    expect(allowance.within(blocksOf(500, 300)).map((block) => (block.block === 'picture' ? block.src?.length : 0))).toEqual([300])
    expect(allowance.within(blocksOf(200))).toEqual([])
    expect(allowance.leftOut()).toBe(2)
  })

  it('counts neither words nor a picture that is not there', () => {
    const allowance = pictureAllowance(10)
    const blocks: ExplanationBlock[] = [{ block: 'text', runs: [{ text: 'A long line of words that is no picture' }] }, { block: 'picture', alt: 'gone' }]
    expect(allowance.within(blocks)).toBe(blocks)
    expect(allowance.leftOut()).toBe(0)
  })

  /** A drawing of so many shapes, each showing an explanation of its own with pictures of these sizes. */
  function drawingOf(shapes: number, sizes: number[]): unknown {
    const doc = createDocument()
    const raw = JSON.parse(serializeDocument(doc))
    raw.nodes = Object.fromEntries(Array.from({ length: shapes }, (_, i) => [`n_${i}`, { ...createNode({ layerId: doc.layers[0].id, id: `n_${i}` }), explainedBy: `x_${i}` }]))
    raw.explanations = Object.fromEntries(Array.from({ length: shapes }, (_, i) => [`x_${i}`, { id: `x_${i}`, blocks: [{ block: 'text', runs: ['words'] }, ...blocksOf(...sizes)] }]))
    return raw
  }

  it('a drawing past it OPENS: the pictures past it are left out with ONE warning that says how many, and the words stay', () => {
    // Four pictures of 1,400,000 characters an explanation: 5,600,000 each, so the fourth explanation's third picture is the first past 20,000,000.
    const parsed = parseDocument(drawingOf(5, [1_400_000, 1_400_000, 1_400_000, 1_400_000]))
    const kept = Object.values(parsed.doc.explanations ?? {}).map((explanation) => explanation.blocks.filter((block) => block.block === 'picture').length)
    expect(kept).toEqual([4, 4, 4, 2, 0])
    expect(Object.values(parsed.doc.explanations ?? {}).every((explanation) => explanation.blocks[0].block === 'text')).toBe(true)
    expect(parsed.warnings).toEqual(['Left out 6 pictures of explanations: the pictures of all explanations of a drawing together may take 20,000,000 characters.'])
    expect(LIMITS.explanationPictures).toBe(20_000_000)
    // What it writes then is within the allowance, and is read back with no repair.
    expect(parseDocument(serializeDocument(parsed.doc)).repairs).toBe(0)
  })

  it('a drawing within it is read with no warning, every picture whole, and is a sound document', () => {
    const parsed = expectSound(drawingOf(3, [1_000_000, 1_000_000]))
    expect(parsed.warnings).toEqual([])
    expect(Object.values(parsed.doc.explanations ?? {}).flatMap((explanation) => explanation.blocks).filter((block) => block.block === 'picture' && block.src?.length === 1_000_000)).toHaveLength(6)
  })

  it('an explanation whose one picture is past it is no explanation, and its shape names none', () => {
    const raw = drawingOf(15, [1_400_000]) as { explanations: Record<string, { blocks: unknown[] }> }
    for (const explanation of Object.values(raw.explanations)) explanation.blocks.shift()
    const parsed = parseDocument(raw)
    expect(Object.keys(parsed.doc.explanations ?? {})).toHaveLength(14)
    expect(parsed.doc.nodes.n_14.explainedBy).toBeUndefined()
    expect(parsed.warnings.filter((warning) => warning.startsWith('Left out 1 picture of explanations'))).toHaveLength(1)
  })
})
