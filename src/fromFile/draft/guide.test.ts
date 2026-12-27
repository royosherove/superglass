import { describe, expect, it } from 'vitest'
import { CONCEPTS } from '../../model/defaults'
import { question } from '../question'
import { JUDGED, MADE_FROM, NOT_KNOWN, NOT_KNOWN_WORDS } from './facts'
import { BRACES_MOST, FORMS, guide, GUIDE_GROUPS, GUIDE_UNDER, PARAGRAPH_MOST } from './guide'
import { PACK_HEAD } from './idLines'
import { NO_GUIDE_YET, tailOps } from './tail'
import { DEPLOY, recording } from './testing'
import { WORKFLOW_STARTS } from './workflowWords'

const text = guide().join('\n')
const ids = new Set(CONCEPTS.map((concept) => concept.id))
/** What makes the guide longer, said by the row that holds it under its bound. */
const GROWS_WITH = `The guide grows with every shape of the groups ${GUIDE_GROUPS.join(', ')}, by its id and its hint (a shape of a maker's pack by its id alone, in the line of its pack), and with every paragraph of a form in FORMS of guide.ts`
/** The ids the guide hands over: in a group's line each stands before its hint in brackets, in a pack's line they stand alone behind the head. */
const handedIds = guide().flatMap((line) => {
  if (GUIDE_GROUPS.some((group) => line.startsWith(`  ${group}: `))) return [...line.slice(line.indexOf(': ') + 2).matchAll(/(?:^|; )([a-z0-9-]+) \(/g)].map((match) => match[1])
  return line.includes(PACK_HEAD) ? line.slice(line.indexOf(PACK_HEAD) + PACK_HEAD.length).split('; ') : []
})

describe('the guide an agent is handed with a file', () => {
  it('hands only ids of the catalogue, and every id of the five groups, each once', () => {
    expect(handedIds.filter((id) => !ids.has(id))).toEqual([])
    // Whichever line hands an id, of its group or of its pack: the lists are held side by side, sorted.
    expect(handedIds.toSorted()).toEqual(GUIDE_GROUPS.flatMap((group) => CONCEPTS.filter((concept) => concept.group === group).map((concept) => concept.id)).toSorted())
    expect(handedIds.length).toBeGreaterThan(60)
  })

  it('stays under 13,000 characters', () => {
    expect(GUIDE_UNDER).toBe(13_000)
    expect(text.length, GROWS_WITH).toBeLessThan(GUIDE_UNDER)
  })

  it('gives the paragraph of each form 2,400 characters at the most', () => {
    expect(PARAGRAPH_MOST).toBe(2400)
    expect(FORMS.length).toBeGreaterThanOrEqual(2)
    expect(FORMS.filter((paragraph) => paragraph.join('\n').length > PARAGRAPH_MOST)).toEqual([])
  })

  it('names the two facts, the words of what is not known and how a judged concept is said', () => {
    for (const words of [`"${MADE_FROM}"`, `"${NOT_KNOWN}"`, `"${JUDGED}"`, ...NOT_KNOWN_WORDS]) expect(text).toContain(words)
  })

  it('tells that an environment’s concept is judged from its name, as a job’s is', () => {
    const judged = guide().filter((line) => /^- (On "Pipeline"|An "environment:")/.test(line))
    expect(judged.map((line) => line.includes(`ends "${JUDGED}"`))).toEqual([true, true])
  })

  it('forbids every figure the file does not hold', () => {
    expect(text).toContain('no time, cost, rate, count of people or load, unless the file states the figure')
  })

  it("has a CI workflow's paragraph first, with the fixed words of what starts one", () => {
    expect(guide().filter((line) => line.startsWith('If it is '))[0]).toMatch(/^If it is a CI workflow/)
    for (const [word, concept] of Object.entries(WORKFLOW_STARTS)) expect(text).toContain(`${word} is ${concept}`)
    expect(text).toContain(`"Left out" begins "${NO_GUIDE_YET}"`)
  })

  it('says how much the agent writes into the note, and that the two lists are written once', () => {
    expect(guide().at(-1)).toContain(`at most ${BRACES_MOST} characters`)
    expect(guide().at(-1)).toContain('written there ONCE')
  })

  it('has no line that begins as an operation does: the operations of the question are the tail alone', () => {
    const asked = question('deploy-yml', DEPLOY.name, tailOps(DEPLOY), guide())
    expect(asked.split('\n').filter((line) => line.startsWith('{"op":'))).toEqual(tailOps(DEPLOY).map((op) => JSON.stringify(op)))
  })

  it("holds the file's name five times in the question: its first line, the drawing's name, the file shape's label, its card's name and the note's line", () => {
    // Not "deploy.yml": the guide's own example of a place in a file names it twice.
    const name = 'stack.yaml'
    const asked = question('stack-yaml', name, tailOps({ ...DEPLOY, name, card: { ...DEPLOY.card!, name } }), guide())
    expect(asked.split(name).length - 1).toBe(5)
  })

  it('stands before the tail, and is the same for a workflow and for a template of another kind', () => {
    const between = (file: string): string[] => {
      const lines = question('x', file, tailOps({ ...DEPLOY, name: file, card: null }), guide()).split('\n')
      return lines.slice(lines.indexOf(guide()[0]), lines.findIndex((line) => line.startsWith('{"op":')))
    }
    expect(between('deploy.yml')).toEqual(guide())
    expect(between('stack.yaml')).toEqual(between('deploy.yml'))
  })
})

describe('the table of a workflow’s words', () => {
  it('names a concept of the group Triggers for each word that starts a workflow', () => {
    for (const concept of Object.values(WORKFLOW_STARTS)) expect(CONCEPTS.find((one) => one.id === concept)?.group).toBe('Triggers')
  })
})

describe('the recorded answer for deploy.yml', () => {
  const { ops } = recording('deploy.yml')
  const shapes = ops.filter((op): op is { op: string; concept: string; label: string; factory: { facts: Record<string, string> } } => 'op' in op && op.op === 'addShape')

  it('is drawn as the guide says: ids of the guide, the two facts on every shape and no other field of a run', () => {
    for (const shape of shapes) {
      expect(handedIds).toContain(shape.concept)
      expect(Object.keys(shape.factory)).toEqual(['facts'])
      expect(Object.keys(shape.factory.facts)).toEqual([MADE_FROM, NOT_KNOWN])
      expect(shape.factory.facts[MADE_FROM].startsWith('deploy.yml, ')).toBe(true)
    }
  })

  it('says a job’s and an environment’s concept as judged and a start’s as sure', () => {
    const judged = shapes.filter((shape) => shape.factory.facts[MADE_FROM].endsWith(JUDGED)).map((shape) => shape.label)
    expect(judged).toEqual(['test', 'build', 'deploy-staging', 'deploy-production', 'staging', 'production'])
    expect(shapes.filter((shape) => Object.values(WORKFLOW_STARTS).includes(shape.concept)).map((shape) => shape.concept)).toEqual(['code-push', 'manual-run'])
  })
})
