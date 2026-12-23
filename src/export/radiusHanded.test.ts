import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/** The builders of a body and of an outline that take the corner radius of a shape as their last argument. */
const BUILDERS = ['nodeParts', 'bodyOutlines', 'outlineLoops', 'flatTop', 'footprintOutline', 'cornerRadius']

/**
 * Every place under src/scene and src/export that calls a builder and hands no radius in, with how often and why
 * its corners are those of the kind. A new call that hands none is named here with its reason, or hands one in.
 */
const HAND_NONE: ReadonlyArray<readonly [file: string, builder: string, calls: number, why: string]> = [
  ['src/export/flat/pptxShapes.ts', 'cornerRadius', 2, 'the frame of a zone and the card of a picture, which say no radius'],
  ['src/export/flat/symbols.ts', 'bodyOutlines', 1, 'the line of a zone, which says no radius'],
  ['src/export/flat/symbols.ts', 'cornerRadius', 3, 'the floor and the wall of a zone and the frame of a picture, which say no radius'],
  ['src/export/flat/symbols.ts', 'footprintOutline', 2, 'the kinds with slanted sides and the plain box that a standing figure is seated in'],
  ['src/scene/nodes/NodePickTarget.tsx', 'bodyOutlines', 1, 'the border of a zone, which says no radius'],
  ['src/scene/nodes/badgeLayout.ts', 'bodyOutlines', 1, 'the chip of a diagram inside is seated on the face of the kind'],
]

/** The text between the bracket that opens at `from` and the one that closes it. */
function handedIn(text: string, from: number): string {
  let open = 0
  for (let at = from; at < text.length; at++) {
    if (text[at] === '(') open++
    else if (text[at] === ')' && --open === 0) return text.slice(from + 1, at)
  }
  return text.slice(from + 1)
}

/** The calls of the builders in a source that hand no radius in: one name of a builder for each. */
function handNone(text: string): string[] {
  const called = new RegExp(String.raw`(?<![.\w]|function )\b(${BUILDERS.join('|')})\(`, 'g')
  return [...text.matchAll(called)].filter((call) => !/\bradius/.test(handedIn(text, call.index + call[1].length))).map((call) => call[1])
}

describe('the corner radius of a shape, handed to what builds its body and its outline', () => {
  it('is handed in by every call under src/scene and src/export but those that are named with their reason', () => {
    const found: string[] = []
    for (const file of [...sourcesOf('src/scene'), ...sourcesOf('src/export')]) {
      const none = handNone(readFileSync(resolve(ROOT, file), 'utf8'))
      for (const builder of new Set(none)) found.push(`${file} ${builder} ${none.filter((one) => one === builder).length}`)
    }
    expect(found.sort()).toEqual(HAND_NONE.map(([file, builder, calls]) => `${file} ${builder} ${calls}`).sort())
    for (const [, , , why] of HAND_NONE) expect(why.length).toBeGreaterThan(20)
  })

  it('reads a call that hands a radius in as one that does, and a call that hands none as one that does not', () => {
    expect(handNone('const a = nodeParts(kind, size, 0)\nconst b = bodyOutlines(kind, width, depth, radius)')).toEqual(['nodeParts'])
    expect(handNone('flatTop(kind, sizeOf(shape), radiusDrawn(kind, size, style))\nflatTop(kind, sizeOf(shape))')).toEqual(['flatTop'])
    expect(handNone('export function cornerRadius(kind: ShapeKind): number {}\nthis.cornerRadius(kind)')).toEqual([])
  })
})
