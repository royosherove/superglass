import { describe, expect, it } from 'vitest'
import type { ScenarioChange } from '../../model/types'
import { readFactory, readRun, simulate } from '../engine'
import { factoryDoc, HOUR, scenario } from '../engine/testkit'
import { findingsOf } from '../findings'
import { describeChange, expandPreset, numbersNobodySet, verdict, verdictText } from '../simulate'
import { cannotSay, constraintOf, sayConstraint, waitingAt, waitingText } from '../waits'
import { playsFor } from './plays'
import { shownBy } from './proof'
import { saySure } from './sentences'
import { bottleneckDocument, bottleneckText, CANNOT_TELL } from './text'
import type { Tried } from './types'

/**
 * The bottleneck as text with every writer as it stands in the tree (ai-factory-toc.md, T8.1): the rule, its
 * sentence, the playbook, what waits and what cannot be said are the other seats' own, on a record of the
 * product's engine. Nothing of theirs is pinned word for word here (their own tests do that): each line of the
 * text is held to the writer it is taken from, so that the text says what the card, the tab and the hovers say.
 *
 * The factory: tickets every five minutes, six coding agents, two reviewers at office hours, a merge queue; a
 * stream for a day. A line grows in front of the reviewers through the night.
 */
const doc = factoryDoc(
  [
    { id: 'tickets', label: 'Tickets', role: 'source', by: 'system', makes: 'task', every: 300 },
    { id: 'agents', label: 'Coding agents', role: 'work', by: 'agent', workers: 6, takes: 600 },
    { id: 'reviewers', label: 'Reviewers', role: 'work', by: 'person', workers: 2, takes: 1800, hours: 'office' },
    { id: 'merge', label: 'Merge queue', role: 'work', by: 'system', workers: 1, takes: 60 },
  ],
  [
    { id: 'a', from: 'tickets', to: 'agents' },
    { id: 'b', from: 'agents', to: 'reviewers' },
    { id: 'c', from: 'reviewers', to: 'merge' },
  ],
)
const graph = readFactory(doc)
const busy = scenario({ name: 'A busy day', load: 'stream', clock: { lasts: 24 * HOUR } })
const run = simulate(graph, busy)
const reader = readRun(run, graph)
const said = verdict(run, graph, reader)
const c = constraintOf(run, graph, reader, said)
const base: Tried[] = [{ whatIf: null, name: 'No what-if', play: null, by: null, totals: run.totals, constraint: c, before: null, trial: false }]
const card = sayConstraint(c, run, graph, shownBy(c, base)).trim()
const context = { scenario: busy, whatIf: null }
/** What these numbers cannot tell you, with the document in hand: Simulate's count of the shapes on usual numbers first, when any is. */
const numbers = numbersNobodySet(doc, graph)
const cannot = [...(numbers.unset > 0 ? [numbers.say] : []), ...cannotSay(run, graph)]

describe('the block of a load’s text, with every writer as it stands', () => {
  it('begins with the card’s sentence, its head written as a label, then how sure; or says nothing where the card says nothing', () => {
    const text = bottleneckText(run, graph, reader, said, { doc, scenario: busy, for: 'agent' })
    if (card === '') {
      expect(text).toBe('')
      return
    }
    const lines = text.split('\n')
    const head = 'The bottleneck is '
    expect(lines[0]).toBe(card.startsWith(head) ? `The bottleneck: ${card.slice(head.length)}` : card)
    const sure = saySure(c, base, graph)
    if (sure !== '') expect(lines[1].startsWith(sure)).toBe(true)
    if (cannot.length > 0) expect(lines.at(-1)).toBe(`Cannot say: ${cannot.join(' ')}`)
  })

  it('gives each thing to try that fits its name and why, and for a what-if a line that makes exactly its changes when it is copied', () => {
    const rows = playsFor({ run, graph, reader, doc, scenario: busy, whatIf: null, verdict: said, constraint: c, findings: findingsOf(run, graph, reader, { constraint: c }), tried: base, kept: [], adopted: null })
    const lines = bottleneckText(run, graph, reader, said, { doc, scenario: busy, for: 'agent', plays: true }).split('\n')
    if (card === '') {
      expect(lines).toEqual([''])
      return
    }
    for (const row of rows) {
      if (row.offer === null) continue
      const at = lines.findIndex((line) => line.startsWith(`- ${row.play.name}`) && line.endsWith(row.offer?.why ?? ''))
      expect(at, row.play.name).toBeGreaterThan(0)
      const changes = row.offer.changes ?? []
      if (row.offer.makes !== 'whatIf' || changes.length === 0) continue
      // The line after the watch: the changes in words, then what `set_scenario { addWhatIf }` takes.
      const made = lines.slice(at + 1, at + 3).find((line) => line.includes(' · {')) ?? ''
      expect(made, row.play.name).not.toBe('')
      expect(made.trim().startsWith(changes.map((change) => describeChange(change, graph)).join(' · '))).toBe(true)
      const copied = JSON.parse(made.slice(made.indexOf(' · {') + 3)) as { preset?: string; at?: string; play?: string; name?: string; shape?: string; connector?: string; set?: unknown; changes?: unknown[] }
      expect(copied.play).toBe(row.play.id)
      const plain = (list: readonly ScenarioChange[]) => list.map((change) => ({ target: change.target, set: change.set }))
      if (copied.preset !== undefined) {
        // A ready-made change by its name: the server writes it out to the same changes, so no number is invented.
        expect(plain(expandPreset(copied.preset, graph, copied.at, context))).toEqual(plain(changes))
      } else {
        // Written out: it names the thing to try and holds what is set, to the letter.
        expect(copied.name).toBe(row.play.name)
        const written = copied.changes ?? [copied]
        expect(written.map((one) => (one as { set: unknown }).set)).toEqual(changes.map((change) => change.set))
      }
    }
    // What does not fit stands on one line, each with its reason.
    const unfit = rows.filter((row) => row.offer === null && row.not)
    if (unfit.length > 0) {
      const line = lines.find((one) => one.startsWith('Does not fit: ')) ?? ''
      for (const row of unfit) expect(line, row.play.name).toContain(`${row.play.name} (`)
    }
  })

  it('says at a moment what the hovers’ writer says of it, and gives a person no seconds and no JSON', () => {
    const waiting = waitingText(waitingAt(run, graph, reader, 12 * HOUR), { run, graph, reader }, { for: 'agent' }).trim()
    const text = bottleneckText(run, graph, reader, said, { doc, scenario: busy, for: 'agent', at: 12 * HOUR })
    // The writer's own lines, its list at the margin as the block's other lists stand (T8.1).
    if (waiting !== '') expect(text).toContain(waiting.replace(/^\s+(?=- )/gm, ''))
    const forPerson = bottleneckText(run, graph, reader, said, { doc, scenario: busy, for: 'person', plays: true, at: 'worst' })
    expect(forPerson).not.toMatch(/ s in\)|[{}]/)
  })
})

describe('the export, with every writer as it stands', () => {
  it('begins with the scenario and Simulate’s verdict and ends as a simulation, with no seconds and no JSON between', () => {
    const blocks = bottleneckDocument(run, graph, reader, said, { doc, scenario: busy }).split('\n\n')
    expect(blocks[0]).toBe('Scenario: A busy day, a stream for 1 day\nNo what-if')
    expect(blocks[1]).toBe(verdictText(said))
    expect(blocks.at(-1)).toBe('Simulated in Superglass, run 1.')
    expect(blocks.join('\n\n')).not.toMatch(/ s in\)|[{}]/)
    const findings = findingsOf(run, graph, reader, { constraint: c })
    if (findings.length > 0) expect(blocks).toContain(['Worth a look:', ...findings.map((finding) => `- ${finding.say}`)].join('\n'))
    if (cannot.length > 0) expect(blocks).toContain([`${CANNOT_TELL}:`, ...cannot.map((line) => `- ${line}`)].join('\n'))
  })
})
