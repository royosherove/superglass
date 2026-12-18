import { readFileSync, readdirSync } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyOps } from '../src/api'
import { createDocument } from '../src/model/defaults'
import { barsOf } from '../src/model/sankey'
import { Workspace } from './workspace'

/* A theme given to a Sankey by an operation: a dry run answers the sentence and the fills of the call in earnest, and writes nothing. */

const THEME = { op: 'setSankey', sankey: 'sk1', theme: 'one' }

let dir: string
let workspace: Workspace

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'arch3d-workspace-sankey-theme-'))
  workspace = new Workspace(dir)
  const drawn = applyOps(createDocument('Drawn'), [{ op: 'setSankey', links: [{ from: 'A', to: 'X', value: 5 }, { from: 'B', to: 'X', value: 3 }] }]).doc
  const [first] = barsOf(drawn, 'sk1')
  await workspace.create({ id: 'drawn', document: { ...drawn, nodes: { ...drawn.nodes, [first.id]: { ...first, style: { ...first.style, fill: '#abcdef' } } } } })
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('a theme given to a Sankey by an operation', () => {
  it('answers a dry run with the sentence and the fills of the call in earnest, and the file is to the byte what it was', async () => {
    const [name] = readdirSync(dir)
    const file = readFileSync(path.join(dir, name))
    const dry = await workspace.applyOps('drawn', [THEME], { dryRun: true })
    expect(dry.results[0].say).toBe('Changed the Sankey sk1: theme one. 1 colour set by hand was replaced.')
    expect(readFileSync(path.join(dir, name)).equals(file)).toBe(true)
    const earnest = await workspace.applyOps('drawn', [THEME])
    expect(dry.results).toEqual(earnest.results)
    expect(barsOf(dry.document, 'sk1').map((bar) => bar.style.fill)).toEqual(barsOf(earnest.document, 'sk1').map((bar) => bar.style.fill))
    expect(new Set(barsOf(earnest.document, 'sk1').map((bar) => bar.style.fill)).size).toBe(1)
  })
})
