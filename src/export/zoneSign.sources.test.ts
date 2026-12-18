import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { signedConcepts, signOf } from '../cornerMark/signs'
import { sourcesOf } from '../testing/imports'

/*
 * Which zone wears which picture is said in one place (src/cornerMark/signs.ts) and asked through the list of
 * marks (src/cornerMark/worn.ts). Held by the sources of the folder that writes the files: a file there that
 * read the concept of a shape, or named a concept that wears a sign or its picture, would answer that question
 * a second time.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const textOf = (file: string): string => readFileSync(resolve(ROOT, file), 'utf8')

const NAMES = signedConcepts().flatMap((concept) => [concept, signOf({ kind: 'zone', concept })?.artwork ?? ''])
const ANSWERS = [/\.concept\b/, /\bisAccountZone\b/, ...NAMES.map((name) => new RegExp(`['"\`]${name}['"\`]`))]

/** The lines of a text at which it answers by itself which zone wears a sign. */
function answersAt(text: string): number[] {
  return text.split('\n').flatMap((line, at) => (ANSWERS.some((answer) => answer.test(line)) ? [at + 1] : []))
}

describe('the one place that says which zone wears which picture, held by the sources of the exports', () => {
  it('no file that writes a file reads a concept or names a concept that wears a sign or its picture', () => {
    const files = sourcesOf('src/export')
    expect(files.length).toBeGreaterThanOrEqual(60)
    expect(files.flatMap((file) => answersAt(textOf(file)).map((line) => `${file}:${line}`))).toEqual([])
  })

  it('the builder of the files is handed the marks by the one place', () => {
    expect(textOf('src/export/flat/symbols.ts')).toContain("import { marksOf } from '../../cornerMark/worn'")
    expect(textOf('src/export/flat/build.ts')).toMatch(/\bmarksWritten\(node, states\)/)
  })

  it.each([
    ["if (node.concept === 'aws-account') sign()", [1]],
    ['const a = 1\nconst art = officialArtwork("aws-res-organizations-account")', [2]],
    ['if (isAccountZone(node)) sign()', [1]],
    ['const worn = marksWritten(node, states)', []],
  ])('the finder finds %j', (text, lines) => {
    expect(answersAt(text)).toEqual(lines)
  })
})
