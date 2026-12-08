import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { loadSample, SAMPLES } from '../../samples'
import { gapsDoc } from '../advice/testkit'
import { readFactory } from '../engine'
import { stepsFromSelection } from '../story'
import * as build from './index'

const here = dirname(fileURLToPath(import.meta.url))

describe('src/factory/build', () => {
  it('exports what the panel, the toolbar, the card and the commands are thin over', () => {
    const functions = [
      // usual.ts
      'usualOf',
      'usualOfEdge',
      'isOwn',
      'ownKeys',
      'runFields',
      'moreFields',
      'runField',
      'runKind',
      'doerChange',
      'rebalance',
      'addOutcome',
      'removeOutcome',
      'officeWords',
      'runSentence',
      'budgetLine',
      'budgetsOver',
      // words.ts
      'parseSpan',
      'parseMoney',
      'parseShare',
      'parseCount',
      'doerWords',
      'variesWords',
      'roleWords',
      'roleSentence',
      // connect.ts
      'nextRole',
      'roleChange',
      'onChange',
      'isStoreCall',
      'readWriteChange',
      // turned.ts
      'planTurn',
      'turnedSays',
      'someOf',
      // loopRound.ts
      'whileLays',
      'whileLeft',
      'whileLaidSays',
      'whileLeftSays',
      'handOffsBeside',
    ] as const
    for (const name of functions) expect(typeof build[name], name).toBe('function')
    expect(build.SPAN_LADDER.length).toBe(23)
    expect(build.ROLE_ORDER).toEqual(['flow', 'call', 'uses', 'link'])
    expect(Object.keys(build.DOER_USUAL).sort()).toEqual(['agent', 'code', 'person', 'system'])
    expect(build.VARIES_WORDS).toHaveLength(4)
    expect(build.START_VARIES_WORDS).toHaveLength(3)
  })

  it('is pure: nothing in the folder takes anything from the interface, the scene, the stores, React or three.js', () => {
    const files = readdirSync(here).filter((name) => name.endsWith('.ts') || name.endsWith('.tsx'))
    expect(files).toContain('usual.ts')
    const banned = /^(react|react-dom|three|zustand|@react-three\/)|\/(ui|scene|store)(\/|$)/
    for (const name of files) {
      const text = readFileSync(join(here, name), 'utf8')
      const imports = [...text.matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map((match) => match[1])
      for (const path of imports) expect(banned.test(path), `${name} imports ${path}`).toBe(false)
    }
  })

  it('has no colourings of its own: a lens is read by src/factory/lenses, for every view (the specification, 2.7 and 8.10)', () => {
    expect(Object.keys(build).filter((name) => /lens/i.test(name))).toEqual([])
    expect(readdirSync(here).filter((name) => /lens/i.test(name))).toEqual([])
  })

  it('makes no scenario of its own: from a selection it is Story\'s to make, and Story walks the line as Build did (the specification, 8.10 and 9.6)', () => {
    expect(Object.keys(build).filter((name) => /scenario/i.test(name))).toEqual([])
    expect(readdirSync(here).filter((name) => /scenario/i.test(name))).toEqual([])
    // Chat message and Production selected on the factory with gaps: the delivery line between them, a step a hop.
    const doc = gapsDoc()
    const made = stepsFromSelection(doc, readFactory(doc), { nodes: ['chat', 'prod'], edges: [] })
    expect(made).not.toBeNull()
    expect(made?.scenario.name).toBe('Chat message to Production')
    expect(made?.scenario.steps.map((step) => step.hops.map((hop) => hop.edge).join('+'))).toEqual(['chat-coder', 'coder-pr', 'pr-unit', 'unit-evals', 'evals-deploy', 'deploy-prod'])
    expect(made?.cannotHappen).toBe(0)
  })

  it('reads every example without a throw: its rows', () => {
    expect(SAMPLES.length).toBeGreaterThan(5)
    for (const info of SAMPLES) {
      const doc = loadSample(info.id)
      expect(doc, info.id).not.toBeNull()
      if (!doc) continue
      const graph = readFactory(doc)
      for (const of of [...graph.stations.values(), ...graph.links.values()]) {
        const rows = [...build.runFields(of, graph), ...build.moreFields(of, graph)]
        for (const row of rows) {
          expect(row.label.length, `${info.id}: ${of.id}`).toBeGreaterThan(0)
          expect(row.max).toBeGreaterThanOrEqual(row.min)
        }
      }
    }
  })

  it('holds no words a finished file should not have', () => {
    const files = readdirSync(here).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    for (const name of files) {
      const text = readFileSync(join(here, name), 'utf8')
      expect(/not built yet|TODO|FIXME|console\.|debugger/.test(text), name).toBe(false)
    }
  })
})
