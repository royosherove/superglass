// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TRACE_LIMITS } from '../../../factory/traces'
import { drawing, sample } from '../../../factory/traces/testkit'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { takeDropped } from './drop'
import { resetTraces, useTraces } from './store'

/**
 * What a file let go on the app is, told from what is in it and never from its name. Every sample is MADE UP.
 * A file here is the part of a File the door reads: its name, its size, its first bytes and its text.
 */

function fileOf(name: string, body: string, size = body.length) {
  const text = vi.fn(async () => body)
  const head = vi.fn(async () => body.slice(0, 4096))
  const file = { name, size, type: '', text, slice: () => ({ text: head }) } as unknown as File
  return { file, text, head }
}

const toasts = (): string[] => useUI.getState().toasts.map((toast) => toast.message)
const FIRST = 'agent-3-model-2-tool.otlp.json'

beforeEach(() => {
  resetTraces()
  useUI.setState({ appMode: 'factory', factoryView: 'observe', scenarioId: null, toasts: [], dialog: null })
  useDoc.getState().setDocument(drawing())
})

afterEach(() => resetTraces())

describe('a file let go on the app', () => {
  it('a diagram is told by its head and is never parsed here: the caller opens it as it always did', async () => {
    const { file, text } = fileOf('renamed.txt', '{ "format": "superglass", "version": 9, "nodes": {} }')
    expect(await takeDropped(file)).toBe('diagram')
    expect(text).not.toHaveBeenCalled()
    expect(useTraces.getState()).toMatchObject({ inHand: null, asking: null, refused: null })
    expect(toasts()).toEqual([])
  })

  it('a trace goes the way of every recorded run, whatever its name ends in', async () => {
    for (const name of [FIRST, 'copy.txt', 'copy-with-no-ending']) {
      resetTraces()
      useUI.setState({ dialog: null })
      expect(await takeDropped(fileOf(name, sample(FIRST)).file), name).toBe('trace')
      expect(useTraces.getState().asking?.file.name, name).toBe(name)
      expect(useUI.getState().dialog, name).toBe('traces')
    }
  })

  it('a file of lines whose head does not tell is asked of the reader', async () => {
    const lines = `${' '.repeat(2000)}${sample('two-agents-hand-off.otlp.jsonl')}`
    expect(await takeDropped(fileOf('collector.jsonl', lines).file)).toBe('trace')
    expect(useTraces.getState().asking).not.toBeNull()
  })

  it('a diagram whose head does not tell is still the caller’s to open: never the reader’s refusal for a drop', async () => {
    const body = `${' '.repeat(2000)}{ "format": "superglass", "nodes": {} }`
    expect(await takeDropped(fileOf('late-head.json', body).file)).toBe('diagram')
    expect(toasts()).toEqual([])
    expect(useTraces.getState().refused).toBeNull()
  })

  it('a kind that is named and not read yet: one toast that says what it is', async () => {
    // Made up here: the shape of Jaeger\'s download.
    const body = JSON.stringify({ data: [{ traceID: 'abc', spans: [] }] })
    expect(await takeDropped(fileOf('download.json', body).file)).toBe('trace')
    expect(toasts()).toEqual(["This looks like Jaeger's download, which is not OTLP."])
    expect(useTraces.getState().refused?.say).toBe("This looks like Jaeger's download, which is not OTLP.")
  })

  it('a file that is nothing Superglass reads says nothing here: the caller’s own words stand, as before this feature', async () => {
    for (const body of ['{"hello": "world"}', '', 'plain words']) {
      expect(await takeDropped(fileOf('something.json', body).file)).toBe('neither')
    }
    expect(toasts()).toEqual([])
    expect(useTraces.getState().refused).toBeNull()
  })

  it('a file over the limit whose head does not tell is not read at all', async () => {
    const { file, text } = fileOf('huge.bin', 'x'.repeat(100), TRACE_LIMITS.text + 1)
    expect(await takeDropped(file)).toBe('neither')
    expect(text).not.toHaveBeenCalled()
  })

  it('a trace over the limit is refused by its size, in the reader’s sentence', async () => {
    const { file, text } = fileOf('huge.otlp.json', '{"resourceSpans":[', TRACE_LIMITS.text + 1)
    expect(await takeDropped(file)).toBe('trace')
    expect(text).not.toHaveBeenCalled()
    expect(toasts()).toEqual(['This file is larger than Superglass reads as a recorded run: 64 MB of text at the most.'])
  })
})
