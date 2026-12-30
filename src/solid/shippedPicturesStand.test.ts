import { expect, it } from 'vitest'
import { svgParts } from '../api/svgPart'
import { svgWorkOfBatch } from '../art/readSvg'
import { buildSolid } from './build'
import { readParts } from './parts'
import { measured } from './testing/measured'

const PICTURES = import.meta.glob('../../builtin/**/*.svg', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

/** How far the face of an outline may be from what it encloses, as a share of it, and for one of hardly any size. */
const NEAR = 0.001
const TINY = 0.01

it('every outline of every picture that ships stands with the face that it encloses', () => {
  let outlines = 0
  const wrong: string[] = []
  for (const [file, svg] of Object.entries(PICTURES)) {
    const stood = svgParts(svgWorkOfBatch()).outlines({ is: 'svg', svg }, 1)
    if ('problems' in stood) throw new Error(`${file}: ${stood.problems.join(' ')}`)
    for (const [index, part] of stood.entries()) {
      if (part.is !== 'outline') continue
      outlines++
      const read = readParts({ superglass: 'shape/1', parts: [{ is: 'outline', at: [0, 0, 0], path: part.path, height: 1 }] })
      const built = read.ok ? buildSolid(read.parts) : null
      const { faces, volume } = built?.ok ? measured(built.solid) : { faces: Infinity, volume: 0 }
      if (Math.abs(faces - volume) > volume * NEAR + TINY) wrong.push(`${file} ${index + 1}`)
    }
  }
  expect(outlines).toBeGreaterThan(18_000)
  expect(wrong).toEqual([])
})
