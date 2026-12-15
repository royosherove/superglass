import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readIconSet } from '../../art/check'
import { DRAWABLE } from '../../art/testing/setSizes'
import { CONCEPTS, createDocument, createNode } from '../../model/defaults'
import { loadSample } from '../../samples'
import { showsOfSet } from './shows'
import { iconsWork } from './work'

/** What an agent reads of its set when it tries it on a diagram. */

const content = (name: string) =>
  readIconSet((JSON.parse(readFileSync(fileURLToPath(new URL(`./examples/${name}.superglass-ext.json`, import.meta.url)), 'utf8')) as { content: unknown }).content).content!
const ticket = loadSample('ticket-to-pull-request')!

describe('what a set would show, for an agent\'s try', () => {
  it('says how much of the catalogue was drawn by hand, by name, and what draws the rest', () => {
    const [drawn] = showsOfSet(content('blueprint'), ticket)
    expect(drawn).toMatch(new RegExp(`^12 of ${DRAWABLE} concepts drawn by hand: .*; the grammar draws ${DRAWABLE - 12}\\.$`))
    for (const concept of Object.keys(content('blueprint').pictures)) expect(drawn, concept).toContain(concept)
    expect(showsOfSet(content('blueprint-grammar'), ticket)[0]).toBe(`0 of ${DRAWABLE} concepts drawn by hand; the grammar draws ${DRAWABLE}.`)
    expect(showsOfSet(content('blueprint-pictures'), ticket)[0]).toMatch(new RegExp(`^12 of ${DRAWABLE} concepts drawn by hand: .*; Icon tiles stand in for ${DRAWABLE - 12}\\.$`))
  })

  it('says what the shapes of the diagram would be drawn with: by hand, by the grammar or Icon tiles, and by AWS\'s own icon', () => {
    expect(showsOfSet(content('blueprint'), ticket)[1]).toBe(
      "Of the 13 concept shapes of this diagram, 12 would show a picture drawn by hand, 0 a picture from the grammar and 1 of AWS's own icons. The diagram changes only when the person chooses the theme.",
    )
    expect(showsOfSet(content('blueprint-grammar'), ticket)[1]).toContain('0 would show a picture drawn by hand, 12 a picture from the grammar and 1 of AWS\'s own icons.')
    expect(showsOfSet(content('blueprint-pictures'), ticket)[1]).toContain('12 would show a picture drawn by hand, 0 a picture of Icon tiles and 1 of AWS\'s own icons.')
    expect(showsOfSet(content('blueprint'), createDocument())[1]).toBe('This diagram has no shape made from a concept: the set would change nothing in it.')
  })

  it("counts a resource type of CloudFormation as what it wears, AWS's own icon, and not at all where it wears nothing", () => {
    const doc = createDocument('Types')
    for (const concept of ['AWS::S3::Bucket', 'AWS::Lambda::Function', 'AWS::AccountAccess::Application', 'queue']) {
      const node = createNode({ concept, layerId: doc.groundLayerId })
      doc.nodes[node.id] = node
    }
    expect(showsOfSet(content('blueprint-grammar'), doc)[1]).toContain("Of the 3 concept shapes of this diagram, 0 would show a picture drawn by hand, 1 a picture from the grammar and 2 of AWS's own icons.")
    expect(showsOfSet(content('blueprint-pictures'), doc)[1]).toContain("Of the 3 concept shapes of this diagram, 0 would show a picture drawn by hand, 1 a picture of Icon tiles and 2 of AWS's own icons.")
  })

  it('leaves out every shape that stays plain: no set shows a picture for one', () => {
    const doc = createDocument('Plain')
    const plain = CONCEPTS.filter((concept) => concept.plain).map((concept) => concept.id)
    expect(plain.length).toBeGreaterThan(0)
    for (const concept of [...plain, 'queue']) {
      const node = createNode({ concept, layerId: doc.groundLayerId })
      doc.nodes[node.id] = node
    }
    expect(showsOfSet(content('blueprint-grammar'), doc)[1]).toContain('Of the 1 concept shapes of this diagram, 0 would show a picture drawn by hand, 1 a picture from the grammar.')
  })

  it('is what the kind\'s work answers a try with', () => {
    expect(iconsWork.shows?.(content('blueprint'), ticket)).toEqual(showsOfSet(content('blueprint'), ticket))
  })
})
