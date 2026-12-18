import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { sourcesOf } from '../testing/imports'

/*
 * A line by hand is the same line at every draw, on every machine: so nothing in this folder asks for chance
 * that no seed gave, for a clock, or for a function whose last bits differ from one machine to the next.
 */

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

const NEVER_HERE = /\bMath\s*\.\s*(?:random|sin|cos|hypot)\b|\bDate\b|\bperformance\b/

/** The lines of a source text that name what the folder keeps off, a comment's too: `line: text`. */
function namedIn(text: string): string[] {
  return text.split('\n').flatMap((line, at) => (NEVER_HERE.test(line) ? [`${at + 1}: ${line.trim()}`] : []))
}

describe('the sources of src/freehand', () => {
  it('name no chance without a seed, no sine, cosine or hypotenuse of the machine, and no clock', () => {
    const sources = sourcesOf('src/freehand')
    expect(sources).toContain('src/freehand/seed.ts')
    const named = sources.flatMap((file) => namedIn(readFileSync(resolve(ROOT, file), 'utf8')).map((line) => `${file}:${line}`))
    expect(named).toEqual([])
  })

  it('finds each of them where it is written', () => {
    const names = ['Math.random()', 'Math.sin(a)', 'Math.cos(a)', 'Math.hypot(x, z)', 'new Date()', 'Date.now()', 'performance.now()', 'Math\n  .random()']
    for (const name of names) expect(NEVER_HERE.test(name), name).toBe(true)
    expect(namedIn('const a = 1\n// by Math.random\nconst update = Math.sqrt(4)')).toEqual(['2: // by Math.random'])
  })
})
