import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { applyOps } from '../api/ops'
import type { Op } from '../api/ops'
import { parseArtwork } from '../art/parse'
import { packArtwork, shapeThemes } from '../art/registry'
import signs from '../art/signs.json'
import { wearsPictureOf } from '../art/wears'
import { adviseFactory } from '../factory/advice/advice'
import { readFactory } from '../factory/engine/graph'
import { runScenario } from '../testing/workedRun'
import { conceptById, conceptLook, CONCEPTS, createDocument, createEdge } from './defaults'
import type { ConceptSpec } from './defaults'
import { linkRoleByRule, resolveNodeFactory } from './factory'

const SIGNS: Record<string, { glyph: string; why: string } | undefined> = signs
const FILL = '#2a9d8f'

function identity(): ConceptSpec {
  const concept = conceptById('identity')
  if (!concept) throw new Error('The catalogue has no shape with the id identity.')
  return concept
}

/** A small factory: a trigger starts work, an agent does it, a pull request ends it. */
const SMALL: Op[] = [
  { op: 'addShape', id: 'start', concept: 'trigger' },
  { op: 'addShape', id: 'worker', concept: 'agent' },
  { op: 'addShape', id: 'result', concept: 'pull-request' },
  { op: 'connect', from: 'start', to: 'worker' },
  { op: 'connect', from: 'worker', to: 'result' },
]
const HELD: Op[] = [
  { op: 'addShape', id: 'who', concept: 'identity' },
  { op: 'connect', from: 'worker', to: 'who' },
]

describe('the shape Identity', () => {
  it('stands in Access and safety right after Access policy and before Secrets, with its name, hint and sign', () => {
    const family = CONCEPTS.filter((concept) => concept.group === 'Access and safety').map((concept) => concept.id)
    expect(family.slice(0, 3)).toEqual(['access-policy', 'identity', 'secret'])
    const { name, hint, kind, glyph, style } = identity()
    expect({ name, hint, kind, glyph, fill: style?.fill }).toEqual({
      name: 'Identity',
      hint: 'Who an agent is to the tools and services it calls, and who it acts for',
      kind: 'roundedBox',
      glyph: 'contact',
      fill: FILL,
    })
    // The sets that draw from the table of signs show a badge on a lanyard: the app's own badge reads as the vault's sign in one of them.
    expect(SIGNS.identity?.glyph).toBe('id-card-lanyard')
  })

  it('takes no part in a run, so a connector from an agent to it is a relation', () => {
    const drawn = applyOps(createDocument('An agent and its identity'), [...SMALL, ...HELD]).doc
    expect(resolveNodeFactory(drawn, drawn.nodes.who).role).toBe('none')
    const held = Object.values(drawn.edges).find((edge) => edge.target.nodeId === 'who')
    expect(held && linkRoleByRule(drawn, held).role).toBe('link')
    // A connector that says nothing of its own is read by the rule for an end that takes no part.
    const plain = createEdge({ id: 'plain', source: 'worker', target: 'who' })
    expect(linkRoleByRule({ ...drawn, edges: { ...drawn.edges, plain } }, plain)).toEqual({ role: 'link', rule: 'noPart' })
  })

  it('leaves the findings and the figures of a run as they are without it', () => {
    const without = applyOps(createDocument('An agent'), SMALL).doc
    const withIt = applyOps(without, HELD).doc
    const findings = (doc: typeof without): string[] => adviseFactory(doc, readFactory(doc)).map((finding) => finding.say)
    expect(findings(withIt)).toEqual(findings(without))
    const figures = (doc: typeof without) => {
      const run = runScenario(doc, {}, '2026-01-01T00:00:00.000Z')
      return { totals: run.totals, worker: run.stations.worker }
    }
    expect(figures(withIt)).toEqual(figures(without))
    expect(runScenario(withIt, {}, '2026-01-01T00:00:00.000Z').stations.who).toBeUndefined()
  })

  it('has a picture of its own in each of the shipped icon sets, and is its outline in its colour in Classic shapes', () => {
    const sets = shapeThemes().map((set) => set.id).filter((set) => set !== 'classic')
    expect(sets).toHaveLength(8)
    expect(wearsPictureOf('identity')).toBeUndefined()
    for (const set of sets) {
      expect(conceptLook(identity(), set), set).toMatchObject({ kind: 'art', art: `${set}/identity` })
      const file = readFileSync(new URL(`../../builtin/${set}/iconSet/identity.svg`, import.meta.url), 'utf8')
      expect(packArtwork(`${set}/identity`), set).toEqual(parseArtwork(file).artwork)
    }
    expect(new Set(sets.map((set) => JSON.stringify(packArtwork(`${set}/identity`)))).size).toBe(8)
    const classic = conceptLook(identity(), 'classic')
    expect({ kind: classic.kind, art: classic.art, fill: classic.style.fill }).toEqual({ kind: 'roundedBox', art: undefined, fill: FILL })
  })
})
