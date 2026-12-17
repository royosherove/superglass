import { mkdtempSync, readFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseDocument } from '../src/model/validate'
import { EXIT } from './errors'
import type { Io } from './io'
import { run } from './run'

/*
 * `connect` with --both-ways or --no-arrows says both ends of the line in the operation that it sends, so that
 * neither end is left to what stands for an end that nobody said. The door to the drawing is the real one here,
 * with an ear at what it is handed.
 */

const { sent } = vi.hoisted(() => ({ sent: [] as unknown[] }))

vi.mock('./where', async (original) => {
  const real = await original<typeof import('./where')>()
  return {
    ...real,
    openDiagram: async (...asked: Parameters<typeof real.openDiagram>) => {
      const drawing = await real.openDiagram(...asked)
      const apply: typeof drawing.apply = (ops, options) => {
        sent.push(...ops)
        return drawing.apply(ops, options)
      }
      return { ...drawing, apply }
    },
  }
})

const FILE = 'heads.superglass.json'

let dir: string

async function ran(args: string[]): Promise<number> {
  const io: Io = { out: () => undefined, err: () => undefined, outBytes: () => undefined, readStdin: async () => '', env: {}, cwd: dir, home: dir }
  return run(args, io)
}

beforeEach(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'arch3d-cli-connect-heads-'))
  expect(await ran(['new', 'Heads', '--file', FILE])).toBe(EXIT.ok)
  for (const label of ['Asks', 'Answers']) expect(await ran(['add-shape', FILE, '--label', label])).toBe(EXIT.ok)
  sent.length = 0
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

/** What `connect` with these flags sends and leaves: the style of its operation, and the two ends of the line in the file. */
async function connected(...flags: string[]): Promise<{ said: unknown; drawn: { arrowStart: string; arrowEnd: string } }> {
  expect(await ran(['connect', FILE, 'Asks', 'Answers', ...flags])).toBe(EXIT.ok)
  const [{ style }] = sent as { style?: unknown }[]
  const { arrowStart, arrowEnd } = parseDocument(readFileSync(path.join(dir, FILE), 'utf8')).doc.edges.e1.style
  return { said: style, drawn: { arrowStart, arrowEnd } }
}

describe('the ends of a line that connect draws', () => {
  it('--both-ways says an arrowhead at the start and at the end', async () => {
    const both = { arrowStart: 'arrow', arrowEnd: 'arrow' }
    expect(await connected('--both-ways')).toEqual({ said: both, drawn: both })
  })

  it('--no-arrows says no head at the start and none at the end', async () => {
    const none = { arrowStart: 'none', arrowEnd: 'none' }
    expect(await connected('--no-arrows')).toEqual({ said: none, drawn: none })
  })

  it('with neither flag says nothing of the ends, and the line has the one arrowhead at its end', async () => {
    expect(await connected('--dashed')).toEqual({ said: { dash: 'dashed' }, drawn: { arrowStart: 'none', arrowEnd: 'arrow' } })
  })
})
