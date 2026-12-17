// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { factoryGraph, useRun } from '../../../factory'
import { headKind, sayFigures } from '../../../factory/traces'
import { drawing, sample } from '../../../factory/traces/testkit'
import { anyFileOf } from '../../../import/firstWords'
import { FORMATS } from '../../../import/formats'
import type { FactoryRun } from '../../../model/types'
import { DocumentError, serializeRun } from '../../../model/validate'
import { TECH } from '../../../name.mjs'
import { openDocumentFromFile } from '../../../persistence/files'
import { notOpened } from '../../../persistence/notify'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { observeCommands } from '../observe/commands'
import { rowFacts, runSummary, shapeFacts, summaryOf } from '../observe/panel/facts'
import { reading, startReading, traceOfCase } from '../observe/reading'
import { askAgain, closeRecordedRun, finish, openText, sayOpenedFile } from './open'
import { isOnStage, PLACE_AGAIN_AFTER, resetTraces, saidOfSaved, showOnly, useTraces } from './store'
import { chipOfRecorded, costUnknown, notKnownOf, recordedBand, recordedFacts, recordedHint, tokensUnknown, worthALookOf } from './told'

/**
 * A recorded run that was saved from Superglass ("Save this run as a file") opened again through the door of every
 * recorded run (docs/traces.md): the record as it was written, with no table to ask, and what the drawing has
 * lost of it said. And what Mod+O says of a file that may be a trace. On the real stores, the reader's own
 * `readSavedRun`, the validator's `serializeRun` and the runtime's own `load`. Every sample is MADE UP.
 */

const FIRST = 'agent-3-model-2-tool.otlp.json'
const NO_INSTANT = 'A recorded run, saved from Superglass: when it was recorded is not in the file'

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)

/** The first sample's record as "Save this run as a file" writes it, and the record itself. */
function savedFirst(): { text: string; run: FactoryRun } {
  expect(openText(sample(FIRST), FIRST)).toBe('asked')
  const asking = useTraces.getState().asking!
  expect(finish(asking.file, asking.choices, { keep: false }).outcome).toBe('opened')
  const run = useRun.getState().run!
  expect(run.source).toBe('recorded')
  const text = serializeRun(run)
  closeRecordedRun()
  expect(useTraces.getState().inHand).toBeNull()
  useUI.setState({ toasts: [], factoryView: 'build' })
  return { text, run }
}

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  resetTraces()
  useRun.getState().unload()
  useUI.setState({ appMode: 'factory', factoryView: 'observe', scenarioId: null, toasts: [], dialog: null, exporting: false })
  useDoc.getState().setDocument(drawing())
})

afterEach(() => {
  resetTraces()
  useRun.getState().unload()
  vi.useRealTimers()
})

describe('a recorded run saved from Superglass, opened again', () => {
  it('opens through the door with no table: Observe opens, the record is on the stage as it was written, and the toast says what the file was and what was placed', () => {
    const { text, run } = savedFirst()
    expect(openText(text, 'agent-3-model-2-tool.otlp.superglass-run.json')).toBe('opened')
    expect(useUI.getState().dialog).toBeNull()
    expect(useTraces.getState().asking).toBeNull()
    expect(useUI.getState().factoryView).toBe('observe')
    const hand = useTraces.getState().inHand!
    expect(hand.saved).toBe(true)
    expect(isOnStage()).toBe(true)
    const staged = useRun.getState().run!
    expect(staged.source).toBe('recorded')
    // The record exactly as it was written: its spans, its pieces of work, its facts.
    expect(staged.spans).toEqual(run.spans)
    expect(staged.items).toEqual(run.items)
    expect(staged.recorded).toEqual(run.recorded)
    expect(toasts()).toEqual([sayOpenedFile(hand.report)])
    expect(toasts()[0]).toBe('Opened “agent-3-model-2-tool.otlp.json”. 6 of 6 spans are placed on 4 shapes.')
    // Told apart as every recorded run is.
    expect(recordedBand(staged)).toBe('Recorded 21 Nov, 14:02 UTC')
    expect(recordedHint(staged)).toBe('Recorded 21 Nov, 14:02 UTC, read from agent-3-model-2-tool.otlp.json. Nothing here is simulated.')
    // Every shape of it is in the drawing: nothing to say.
    expect(saidOfSaved(hand, factoryGraph())).toBe('')
    // There is no trace behind it: no table of names, and no one run of it to show alone.
    askAgain()
    expect(useTraces.getState().asking).toBeNull()
    expect(useUI.getState().dialog).toBeNull()
    expect(showOnly('anything')).toBe(false)
    // Nothing was written into the diagram.
    expect(JSON.stringify(useDoc.getState().doc)).not.toContain('example-model-1')
  })

  it('opens a recorded run that was saved under every ending of a run’s file, and under a name that is none: the door reads what the file holds', () => {
    const { text } = savedFirst()
    for (const name of [...TECH.run.read.map((ending) => `saved${ending}`), 'yesterday.json']) {
      expect(openText(text, name), name).toBe('opened')
      expect([useTraces.getState().inHand!.saved, useRun.getState().run!.source], name).toEqual([true, 'recorded'])
      // The record is let go before the next opening.
      resetTraces()
      useRun.getState().unload()
    }
  })

  it('when the drawing changes under it nothing is placed again: the same record stays on the stage at its moment, and the block says what the drawing no longer has', () => {
    const { text } = savedFirst()
    expect(openText(text, 'saved.superglass-run.json')).toBe('opened')
    const record = useRun.getState().run
    useRun.getState().seek(10)
    useDoc.getState().removeNodes(['send'])
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 50)
    const hand = useTraces.getState().inHand!
    expect(hand.run).toBe(record)
    expect(useRun.getState().run).toBe(record)
    expect(isOnStage()).toBe(true)
    expect(useRun.getState().time).toBe(10)
    expect(useRun.getState().status).toBe('ready')
    expect(saidOfSaved(hand, factoryGraph())).toBe('1 of its shapes is no longer in the drawing.')
    // Drawn again (Mod+Z): nothing is missing.
    useDoc.getState().undo()
    vi.advanceTimersByTime(PLACE_AGAIN_AFTER + 50)
    expect(saidOfSaved(useTraces.getState().inHand!, factoryGraph())).toBe('')
    expect(useRun.getState().run).toBe(record)
  })

  it('one saved before a record carried its facts says that when it was recorded is not in the file, in the toast, the band and the status bar', () => {
    const { text } = savedFirst()
    const old = JSON.parse(text) as Record<string, unknown>
    delete old.recorded
    expect(openText(JSON.stringify(old), 'old.superglass-run.json')).toBe('opened')
    expect(isOnStage()).toBe(true)
    expect(toasts()).toEqual([`${NO_INSTANT}.`])
    const staged = useRun.getState().run!
    expect(staged.recorded).toBeUndefined()
    expect(recordedBand(staged)).toBe(NO_INSTANT)
    expect(recordedHint(staged)).toBe(`${NO_INSTANT}. Nothing here is simulated.`)
  })

  it('one saved before a record carried its facts says ONE thing of its cost: what the tab’s block says of it, the card, a row’s facts, the Summary, "Worth a look" and the bars follow; nothing says "$0" or "none"', () => {
    const { text } = savedFirst()
    const old = JSON.parse(text) as Record<string, unknown>
    delete old.recorded
    expect(openText(JSON.stringify(old), 'old.superglass-run.json')).toBe('opened')
    const staged = useRun.getState().run!
    expect(staged.recorded).toBeUndefined()
    // The block is the reader's: the record has no cost, and nobody can tell a trace that said 0 from one that said nothing.
    expect(sayFigures(useTraces.getState().inHand!.report)).toBe('42.5 s, 7,040 tokens, cost not in the trace')
    // What every other place asks is the same answer.
    expect(recordedFacts(staged)?.unknown).toEqual(useTraces.getState().inHand!.report.recorded.unknown)
    expect(costUnknown(staged)).toBe(true)
    expect(tokensUnknown(staged)).toBe(false)
    // The card's money line and the Summary's "Money".
    expect(notKnownOf(staged)).toBe('cost not in the trace')
    const stop = startReading()
    try {
      const read = reading()!
      expect(read.run).toBe(staged)
      const caseId = read.cases[0].case
      const trace = traceOfCase(caseId)!
      expect(summaryOf(read, caseId, trace)!.facts.find((fact) => fact.name === 'Money')?.value).toBe('7,040 tokens, cost not in the trace')
      expect(runSummary(read.reader.totals(), 0, false, staged).facts.find((fact) => fact.name === 'Money')?.value).toBe('7,040 tokens, cost not in the trace')
      // Every row's facts, and a shape's.
      const said: string[] = []
      for (const row of trace.rows.values()) {
        const facts = rowFacts(row, trace, read)
        expect(facts.find((fact) => fact.name === 'Cost')?.value, row.id).toBe('cost not in the trace')
        for (const fact of facts) said.push(`${fact.name}: ${fact.value}`)
      }
      expect(shapeFacts(staged.stations.bedrock, null, 1, staged).find((fact) => fact.name === 'Cost')?.value).toBe('cost not in the trace')
      for (const line of said.filter((one) => /^(Cost|Money|Tokens): /.test(one))) expect(line).not.toMatch(/\$0|none/)
    } finally {
      stop()
    }
    // "Worth a look" keeps no costliest shape of a record whose cost is not known, and the bars cannot show cost.
    const made = [{ code: 'costliest' }, { code: 'longestVisit' }]
    expect(worthALookOf(staged, made).map((finding) => finding.code)).toEqual(['longestVisit'])
    const bars = observeCommands().find((command) => command.id === 'observe.bars.cost')!
    expect(bars.enabled?.()).toBe(false)
    expect(typeof bars.meta?.unavailable === 'function' ? bars.meta.unavailable() : bars.meta?.unavailable).toBe('Cost not in the trace')
    // The strip's chip says the same figures, and no money.
    expect(chipOfRecorded(staged, factoryGraph())?.text).toBe('Done in 42.5 s, 7,040 tokens')
  })

  it('a file that is not as Superglass wrote it, a simulated run, and a recorded run of another drawing are each refused in one sentence, and nothing changes', () => {
    const { text, run } = savedFirst()
    const doc = useDoc.getState().doc
    const refused = (given: string, name: string): string[] => {
      useUI.setState({ toasts: [] })
      expect(openText(given, name), name).toBe('refused')
      expect(useTraces.getState().inHand, name).toBeNull()
      expect(useRun.getState().handed, name).toBe(false)
      expect(useDoc.getState().doc, name).toBe(doc)
      expect(useUI.getState().factoryView, name).toBe('build')
      return toasts()
    }
    // Changed by hand: an item that points at a piece of work the record does not have.
    const broken = JSON.parse(text) as { items: Array<Record<string, unknown>> }
    broken.items[0].parent = 9999
    expect(refused(JSON.stringify(broken), 'broken.superglass-run.json')).toEqual(['This is a recorded run saved from Superglass, and it cannot be opened: it is not as Superglass wrote it.'])
    // A simulated run saved as a file is no recorded run: the reader's sentence, as before.
    expect(refused(serializeRun({ ...run, source: 'simulated', recorded: undefined }), 'simulated.superglass-run.json')).toEqual([
      'This is a simulated run saved from Superglass. Opening one again is not built yet: play its scenario instead.',
    ])
    // A recorded run of another drawing: none of its shapes is here.
    useDoc.getState().setDocument(drawing({ without: ['agent', 'bedrock', 'search', 'send'], more: [['other', 'Something else', 'mcp-server']] }))
    useUI.setState({ toasts: [] })
    expect(openText(text, 'elsewhere.superglass-run.json')).toBe('refused')
    expect(toasts()).toEqual(['No span of this file is placed on a shape of the drawing.'])
    expect(useTraces.getState().inHand).toBeNull()
    expect(useRun.getState().handed).toBe(false)
  })
})

describe('Mod+O on a file that is no diagram', () => {
  const notADiagram = new DocumentError('not a diagram', 'not-a-diagram')
  const notJson = new DocumentError('not JSON', 'not-json')
  // The formats of other diagram tools are said from the list of the app: src/persistence/notify.test.ts holds their wording.
  const INSTEAD = `Open a file saved from Superglass (its name ends in ${TECH.drawing.read.join(' or ')}), or ${anyFileOf(FORMATS)}.`
  const DOOR = 'To open it as a recorded run: File, Open a recorded run.'

  it('in AI factory, a file of JSON lines is told the way to open it as a recorded run; Basic is told what it always was', () => {
    expect(notOpened({ name: 'day.jsonl' }, notJson)).toBe(`“day.jsonl” is not a Superglass diagram. ${INSTEAD} ${DOOR}`)
    expect(notOpened({ name: 'day.NDJSON' }, notJson)).toBe(`“day.NDJSON” is not a Superglass diagram. ${INSTEAD} ${DOOR}`)
    // Basic has no such row: every sentence there is as it was.
    useUI.setState({ appMode: 'basic' })
    expect(notOpened({ name: 'day.jsonl' }, notJson)).toBe(`“day.jsonl” is not a Superglass diagram. ${INSTEAD}`)
  })

  it('a trace is told by what is in it, whatever its file is named: the opening hands the head of the file’s text in, and a trace named .json is told the way too', () => {
    const head = sample(FIRST).slice(0, 1024)
    expect(notOpened({ name: 'agent.otlp.json' }, notADiagram, head)).toBe(`“agent.otlp.json” is not a Superglass diagram. ${INSTEAD} ${DOOR}`)
    // What AWS X-Ray answers, in a file with no ending; and lines of a collector in a file named .txt.
    expect(notOpened({ name: 'traces' }, notADiagram, '{ "Traces": [ { "Id": "1-5759e988-bd862e3fe1be46a994272793"')).toBe(`“traces” is not a Superglass diagram. ${INSTEAD} ${DOOR}`)
    expect(notOpened({ name: 'day.txt' }, notJson, sample('two-agents-hand-off.otlp.jsonl').slice(0, 1024))).toBe(`“day.txt” is not a Superglass diagram. ${INSTEAD} ${DOOR}`)
    // Other JSON is no trace, and is told what it always was: the two files the persistence's own test pins.
    expect(notOpened({ name: 'package.json' }, notADiagram, '{"name":"superglass","version":"0.1.0"}')).toBe(`“package.json” is not a Superglass diagram. ${INSTEAD}`)
    expect(notOpened({ name: 'list.json' }, notADiagram, '[1, 2, 3]')).toBe(`“list.json” is not a Superglass diagram. ${INSTEAD}`)
    // Only the first 1,024 characters are asked: a word further in says nothing.
    expect(notOpened({ name: 'notes.json' }, notADiagram, `{"notes":"${' '.repeat(1024)}", "resourceSpans": []}`)).toBe(`“notes.json” is not a Superglass diagram. ${INSTEAD}`)
    // A file that is empty, a picture and a damaged diagram keep their own sentences, whatever the head says.
    expect(notOpened({ name: 'photo.png' }, notADiagram, head)).not.toContain('recorded run')
    expect(notOpened({ name: 'cut.superglass.json' }, new DocumentError('damaged', 'damaged'), head)).not.toContain('recorded run')
    // Basic has no such row: every sentence there is as it was.
    useUI.setState({ appMode: 'basic' })
    expect(notOpened({ name: 'agent.otlp.json' }, notADiagram, head)).toBe(`“agent.otlp.json” is not a Superglass diagram. ${INSTEAD}`)
  })

  it('with no head handed in, a file whose name does not say what it is, is told what it always was: other JSON, a text, a picture, a diagram’s own name', () => {
    expect(notOpened({ name: 'agent.otlp.json' }, notADiagram)).toBe(`“agent.otlp.json” is not a Superglass diagram. ${INSTEAD}`)
    expect(notOpened({ name: 'package.json' }, notADiagram)).toBe(`“package.json” is not a Superglass diagram. ${INSTEAD}`)
    for (const name of ['notes.txt', 'copy.superglass.json', 'picture.png']) expect(notOpened({ name }, notADiagram)).not.toContain('recorded run')
  })

  it('a recorded run saved from Superglass is told the way to its door too: the head of such a file says what it is; a simulated run saved from Superglass is not sent to a door that does not open one', () => {
    const { text, run } = savedFirst()
    const name = 'agent-3-model-2-tool.otlp.superglass-run.json'
    // As "Save this run as a file" writes it: what it is stands in the first lines of the file.
    expect(notOpened({ name }, notADiagram, text.slice(0, 1024))).toBe(`“${name}” is not a Superglass diagram. ${INSTEAD} ${DOOR}`)
    // Written again on one line by another program, and one saved before a record carried its facts.
    const old = JSON.parse(text) as Record<string, unknown>
    delete old.recorded
    expect(notOpened({ name: 'old.superglass-run.json' }, notADiagram, JSON.stringify(old).slice(0, 1024))).toBe(`“old.superglass-run.json” is not a Superglass diagram. ${INSTEAD} ${DOOR}`)
    // Whatever the file is named: what a file is, is told from what is in it.
    expect(notOpened({ name: 'yesterday.json' }, notADiagram, text.slice(0, 1024))).toBe(`“yesterday.json” is not a Superglass diagram. ${INSTEAD} ${DOOR}`)
    // A simulated run saved from Superglass is no recorded run, and the door says so and opens none ("Opening one
    // again is not built yet: play its scenario instead."): it is told what it always was.
    const simulated = serializeRun({ ...run, source: 'simulated', recorded: undefined })
    expect(headKind(simulated.slice(0, 1024))).toBe('run')
    expect(notOpened({ name: 'A working day.superglass-run.json' }, notADiagram, simulated.slice(0, 1024))).toBe(`“A working day.superglass-run.json” is not a Superglass diagram. ${INSTEAD}`)
    // With no head handed in the name alone says nothing; and only the first 1,024 characters are asked: a word further in says nothing.
    expect(notOpened({ name }, notADiagram)).toBe(`“${name}” is not a Superglass diagram. ${INSTEAD}`)
    expect(notOpened({ name }, notADiagram, `{"format":"superglass-run","notes":"${' '.repeat(1024)}","source":"recorded"}`)).toBe(`“${name}” is not a Superglass diagram. ${INSTEAD}`)
    // An empty file, a picture and a damaged diagram keep their own sentences, whatever the head says.
    expect(notOpened({ name: 'photo.png' }, notADiagram, text.slice(0, 1024))).not.toContain('recorded run')
    expect(notOpened({ name: 'cut.superglass.json' }, new DocumentError('damaged', 'damaged'), text.slice(0, 1024))).not.toContain('recorded run')
    // Basic has no such row: every sentence there is as it was.
    useUI.setState({ appMode: 'basic' })
    expect(notOpened({ name }, notADiagram, text.slice(0, 1024))).toBe(`“${name}” is not a Superglass diagram. ${INSTEAD}`)
  })

  it('Mod+O itself, on a recorded run saved from Superglass: one toast with the way to its door; nothing is opened, nothing is in hand; and through that door the same file opens', async () => {
    const { text } = savedFirst()
    vi.useRealTimers()
    const name = 'agent-3-model-2-tool.otlp.superglass-run.json'
    const doc = useDoc.getState().doc
    expect(await openDocumentFromFile(new File([text], name, { type: 'application/json' }))).toBe(false)
    expect(toasts()).toEqual([`“${name}” is not a Superglass diagram. ${INSTEAD} ${DOOR}`])
    expect(useDoc.getState().doc).toBe(doc)
    expect(useTraces.getState().inHand).toBeNull()
    expect(useRun.getState().handed).toBe(false)
    // The door it names does open it.
    useUI.setState({ toasts: [] })
    expect(openText(text, name)).toBe('opened')
    expect(isOnStage()).toBe(true)
    closeRecordedRun()
    // In Basic the same file says what it always said.
    useUI.setState({ toasts: [], appMode: 'basic' })
    expect(await openDocumentFromFile(new File([text], name, { type: 'application/json' }))).toBe(false)
    expect(toasts()).toEqual([`“${name}” is not a Superglass diagram. ${INSTEAD}`])
  })

  it('Mod+O itself, on the first sample under its own name (.json): one toast with the way to its door; nothing is opened, nothing is in hand; other JSON is told what it always was', async () => {
    vi.useRealTimers()
    const doc = useDoc.getState().doc
    useUI.setState({ toasts: [] })
    expect(await openDocumentFromFile(new File([sample(FIRST)], FIRST, { type: 'application/json' }))).toBe(false)
    expect(toasts()).toEqual([`“${FIRST}” is not a Superglass diagram. ${INSTEAD} ${DOOR}`])
    expect(useDoc.getState().doc).toBe(doc)
    expect(useTraces.getState().inHand).toBeNull()
    expect(useRun.getState().handed).toBe(false)
    useUI.setState({ toasts: [] })
    expect(await openDocumentFromFile(new File(['{"name":"superglass","version":"0.1.0"}'], 'package.json', { type: 'application/json' }))).toBe(false)
    expect(toasts()).toEqual([`“package.json” is not a Superglass diagram. ${INSTEAD}`])
    // In Basic the same file says what it always said.
    useUI.setState({ toasts: [], appMode: 'basic' })
    expect(await openDocumentFromFile(new File([sample(FIRST)], FIRST, { type: 'application/json' }))).toBe(false)
    expect(toasts()).toEqual([`“${FIRST}” is not a Superglass diagram. ${INSTEAD}`])
  })
})
