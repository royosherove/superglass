import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { OpError } from '../src/api/fields'
import { applyOps } from '../src/api/ops'
import { createDocument } from '../src/model/defaults'
import type { ArchDocument } from '../src/model/types'
import { skillDir } from './paths'
import { OPS, OPS_RULES } from './vocabulary'

/**
 * Which operations take no "diagram" is decided by their handlers: such an operation refuses the field before it
 * reads anything else. The rule that the help prints and the rule of the skill's reference name those operations.
 */

const NAMES = OPS.map((doc) => doc.op)

/** A document with one shape that has a diagram inside, `g1`. */
function withInside(): ArchDocument {
  return applyOps(createDocument('Shop'), [
    { op: 'addShape', label: 'Orders' },
    { op: 'createSubDiagram', shape: 'Orders' },
  ]).doc
}

/** What an operation answers when it is sent with nothing but a sub-diagram. */
function answerInside(doc: ArchDocument, op: string): string {
  try {
    applyOps(doc, [{ op, diagram: 'g1' }])
  } catch (error) {
    expect(error).toBeInstanceOf(OpError)
    return (error as OpError).message
  }
  return ''
}

/** The operations of the vocabulary that a sentence names, in the order of the vocabulary. */
const namedIn = (sentence: string): string[] => NAMES.filter((name) => new RegExp(`\\b${name}\\b`).test(sentence))

describe('the operations that take no "diagram"', () => {
  const doc = withInside()
  const ofTheDocument = NAMES.filter((name) => answerInside(doc, name).endsWith('belong to the whole document, not to one sub-diagram: remove "diagram".'))

  it('are the ones whose handlers refuse it: the settings and the ones about the whole document', () => {
    expect(ofTheDocument).toContain('setSettings')
    expect(ofTheDocument).toContain('removeDecision')
    expect(ofTheDocument.length).toBeGreaterThan(1)
    expect(ofTheDocument.length).toBeLessThan(NAMES.length)
  })

  it('are named, each of them and no other, by the rule that the help prints', () => {
    const rule = OPS_RULES.find((line) => line.startsWith('Every operation except'))
    expect(namedIn(rule ?? '')).toEqual(ofTheDocument)
  })

  it('are named, each of them and no other, by the rule of the skill’s reference', async () => {
    const page = await readFile(path.join(skillDir(), 'shape-operations.md'), 'utf8')
    const rule = /\n- Every operation takes `"diagram"[\s\S]*?(?=\n- )/.exec(page)?.[0]
    expect(namedIn(rule ?? '')).toEqual(ofTheDocument)
  })
})
