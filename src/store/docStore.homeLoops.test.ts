import { beforeEach, describe, expect, it } from 'vitest'
import { homeLoopsOf } from '../model/homeLoop'
import { parseDocument, serializeDocument } from '../model/validate'
import { FULL, full } from '../persistence/testing/documents'
import { useDoc } from './docStore'

const s = () => useDoc.getState()
const loopsNow = () => homeLoopsOf(s().doc)

describe('loops while a diagram inside a shape is open', () => {
  beforeEach(() => s().setDocument(parseDocument(full()).doc))

  it('entering a diagram shows its own loops and leaving gives the outer ones back', () => {
    expect(loopsNow()).toEqual(Object.values(FULL.loops ?? {}))
    expect(s().enterDiagram('n_a')).toBe(true)
    expect(loopsNow()).toEqual(Object.values(FULL.diagrams.g_inside.loops ?? {}))
    s().exitDiagram()
    expect(loopsNow()).toEqual(Object.values(FULL.loops ?? {}))
  })

  it('a diagram with no loops shows none of the diagram it was entered from', () => {
    expect(s().enterDiagram('n_b')).toBe(true)
    expect(loopsNow()).toEqual([])
    s().exitDiagram()
    expect(loopsNow()).toEqual(Object.values(FULL.loops ?? {}))
  })

  it('the file is the same whichever diagram is open when it is written', () => {
    const fromTheTop = serializeDocument(s().doc)
    s().enterDiagram('n_b')
    expect(serializeDocument(s().doc)).toBe(fromTheTop)
    s().exitDiagram()
    s().enterDiagram('n_a')
    expect(serializeDocument(s().doc)).toBe(fromTheTop)
  })
})
