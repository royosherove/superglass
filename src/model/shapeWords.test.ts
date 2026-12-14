import { describe, expect, it } from 'vitest'
import { AWS_CONCEPTS, CONCEPTS, createNode, KINDS } from './defaults'
import { conceptSentence, fromLibrary, kindName, kindSentence, namesItsKind } from './shapeWords'
import type { ShapeKind } from './types'

const layerId = 'l'
const made = (from: { concept?: string; kind?: ShapeKind }) => createNode({ id: 'shape', layerId, ...from })

describe('what a shape is, in words', () => {
  it('a shape made from a concept: the concept’s name and its one line as a sentence', () => {
    const agent = made({ concept: 'ephemeral-agent' })

    expect(kindName(agent)).toBe('Ephemeral agent')
    expect(conceptSentence(agent)).toBe('Spins up for one task, then goes away.')
    expect(kindSentence(agent)).toBe('Spins up for one task, then goes away.')
  })

  it('a sentence that ends in a mark of its own gets no full stop more', () => {
    expect(conceptSentence(made({ concept: 'source-control' }))).toBe('Where the code lives: GitHub, GitLab, Azure DevOps…')
  })

  it('a plain outline: its own name, no sentence of a concept, and what the outline is for', () => {
    const box = made({ kind: 'box' })

    expect(kindName(box)).toBe('Box')
    expect(conceptSentence(box)).toBe('')
    expect(kindSentence(box)).toBe('A sharp-cornered block.')
  })

  it('a concept the catalogue does not have: the shape is its outline', () => {
    const lost = { ...made({ kind: 'diamond' }), concept: 'no-such-concept' }

    expect(kindName(lost)).toBe('Diamond')
    expect(conceptSentence(lost)).toBe('')
    expect(kindSentence(lost)).toBe('A decision or branch point.')
  })

  it('a service of AWS with a sentence says it', () => {
    const lambda = made({ concept: 'aws-lambda' })

    expect(kindName(lambda)).toBe('AWS Lambda')
    expect(kindSentence(lambda)).toBe('Runs your code when something calls it, with no server to manage.')
  })

  it('a service of AWS that nobody has written a sentence for says where AWS shelves it, on the card alone', () => {
    const service = made({ concept: 'aws-sustainability' })

    expect(kindName(service)).toBe('AWS Sustainability')
    expect(conceptSentence(service)).toBe('')
    expect(kindSentence(service)).toBe('Management Tools')
  })

  it.each(['text', 'note', 'image', 'art'] as const)('a %s of a person’s own has no sentence: it is what it says or shows', (kind) => {
    expect(kindSentence(made({ kind }))).toBe('')
  })

  it.each(['note', 'art'] as const)('a %s that was made from a concept is that concept', (kind) => {
    const spec = { ...made({ concept: 'spec' }), kind }

    expect(kindName(spec)).toBe('Spec')
    expect(kindSentence(spec)).toBe('The written intent the factory builds from.')
  })

  it('every concept of the catalogue has a name and a sentence for the card', () => {
    for (const concept of [...CONCEPTS, ...AWS_CONCEPTS]) {
      const shape = made({ concept: concept.id })

      expect(kindName(shape), concept.id).toBe(concept.name)
      expect(kindSentence(shape), concept.id).not.toBe('')
    }
  })

  it('every outline but the four that speak for themselves has a sentence that ends as one', () => {
    for (const kind of Object.keys(KINDS) as ShapeKind[]) {
      if (['text', 'note', 'image', 'art'].includes(kind)) continue

      expect(kindSentence(made({ kind })), kind).toMatch(/[.!?…]$/)
    }
  })

  it('a shape was made from a shape of the Library where the catalogue has its concept, and is a plain outline where not', () => {
    expect(fromLibrary(made({ concept: 'ephemeral-agent' }))).toBe(true)
    expect(fromLibrary(made({ kind: 'cylinder' }))).toBe(false)
    expect(fromLibrary(made({ concept: 'not-in-the-catalogue' }))).toBe(false)
  })

  it('a name says no more than the kind where the two are the same, capitals aside', () => {
    const agent = made({ concept: 'ephemeral-agent' })

    expect(namesItsKind('ephemeral AGENT', agent)).toBe(true)
    expect(namesItsKind('Coding agent', agent)).toBe(false)
  })
})
