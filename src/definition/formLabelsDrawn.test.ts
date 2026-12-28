import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { openedAs, savedAs } from '../import/definition/testing/openedAndSaved'
import { sample } from '../import/definition/testing/sample'
import { conceptById } from '../model/defaults'
import type { ArchDocument, NodeItem } from '../model/types'
import { PART, entryOf, loadMap } from './map'
import type { DefinitionMap } from './map'
import { FACT } from './words'

let map: DefinitionMap
beforeAll(async () => {
  map = await loadMap()
})

const BREAK = String.fromCharCode(10)
const kept = (name: string): string => readFileSync(new URL(`./kept/${name}.definition.yaml`, import.meta.url), 'utf8')
/** A made-up factory whose every station that has forms has each of them once, and says for one what lets its work in. */
const everyForm = (): string =>
  [
    'definition: 1',
    'factory: brush-works',
    'name: "Brush works"',
    'map: bindings-2026-12',
    'revision: 1',
    'line:',
    ...Object.entries(map.is).flatMap(([is, { forms = [] }]) =>
      forms.length === 0 ? [] : [`  - station: ${is.replace('station-', '')}`, `    is: ${is}`, `    forms: { ${forms.map((form, at) => `${form}: {${at === 0 ? ' admit: On a weekday. ' : ''}}`).join(', ')} }`],
    ),
    '',
  ].join(BREAK)

/** The forms of a drawing, each with the id in the map that its fact says. */
const formsIn = (doc: ArchDocument): { readonly node: NodeItem; readonly is: string }[] =>
  Object.values(doc.nodes).flatMap((node) => {
    const is = node.factory?.facts?.[FACT.is]
    return is !== undefined && entryOf(map, is)?.part === PART.form ? [{ node, is }] : []
  })
/** The words of a key: blanks for its hyphens and a capital first letter. */
const wordsOf = (key: string): string => `${key[0].toUpperCase()}${key.slice(1).replaceAll('-', ' ')}`

describe('a form of a station in a definition file', () => {
  it('bears the label of its shape', () => {
    const forms = formsIn(openedAs(everyForm(), map).doc)
    expect(forms).toHaveLength(Object.values(map.is).filter((entry) => entry.part === PART.form).length)
    expect(forms.map(({ node }) => node.label)).toEqual(forms.map(({ is }) => conceptById(map.is[is].shape ?? '')?.label ?? wordsOf(is)))
    expect(forms.find(({ is }) => is === 'release-service-rollout')?.node.label).toBe('Service release')
    expect(forms.find(({ is }) => is === 'learn-eval-harvest')?.node.label).toBe('New evals')
  })

  it('bears the words of its key where the map has no shape for it', () => {
    const { shape: _shape, label: _label, ...entry } = map.is['learn-eval-harvest']
    const withoutOne: DefinitionMap = { ...map, is: { ...map.is, 'learn-eval-harvest': entry } }
    const forms = formsIn(openedAs(everyForm(), withoutOne).doc)
    expect(forms.find(({ is }) => is === 'learn-eval-harvest')?.node.label).toBe('Learn eval harvest')
    expect(forms.find(({ is }) => is === 'learn-memory-write')?.node.label).toBe('Memory update')
  })

  it('is saved to the same byte under the label of its shape as under the words of its key', () => {
    for (const text of [everyForm(), kept('first'), kept('second'), new TextDecoder().decode(sample.bytes)]) {
      const { doc } = openedAs(text, map)
      const forms = formsIn(doc)
      expect(forms.length).toBeGreaterThan(0)
      const byKey: ArchDocument = { ...doc, nodes: { ...doc.nodes, ...Object.fromEntries(forms.map(({ node, is }) => [node.id, { ...node, label: wordsOf(is) }])) } }
      expect(savedAs(doc, map)).toBe(savedAs(byKey, map))
      expect(savedAs(openedAs(savedAs(doc, map), map).doc, map)).toBe(savedAs(doc, map))
    }
  })
})
