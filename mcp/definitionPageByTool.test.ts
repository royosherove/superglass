import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { definitionFileOf } from '../src/api/definitionFile'
import { loadMap } from '../src/definition/map'
import type { Backend } from './backend'
import { toolOn } from './testing/breadRound'
import type { Asks } from './testing/breadRound'

/**
 * docs/definition.md names the tool by which an agent saves the definition file, with the two words that it is
 * called with. The row calls the tool as the page says, on a workspace of its own.
 */

let root: string
let backend: Backend
let asks: Asks
let close: () => Promise<void>

beforeAll(async () => {
  root = await realpath(await mkdtemp(path.join(tmpdir(), 'definition-page-by-tool-')))
  ;({ asks, backend, close } = await toolOn(root, { drawsTheRound: true }))
}, 120_000)

afterAll(async () => {
  await close()
  await rm(root, { recursive: true, force: true })
})

describe('the tool that docs/definition.md names for saving the file', () => {
  it('writes the file that the app saves, to the byte, when it is called as the page says', async () => {
    const page = (await readFile(new URL('../docs/definition.md', import.meta.url), 'utf8')).replace(/\s+/g, ' ')
    const [, tool, format, what] = /An agent calls `(\w+)` with `format` set to `(\w+)` and `what` to `(\w+)`\./.exec(page) ?? []
    expect(tool).toBe('export_diagram')
    const answer = await asks({ format, what })
    expect(answer.isError).toBe(false)
    const saved = definitionFileOf((await (await backend.connect()).client.get('bread-round')).document, await loadMap())
    if ('refused' in saved) throw new Error(saved.refused)
    expect(await readFile(path.join(root, 'exports', 'bread-round-definition.definition.yaml'), 'utf8')).toBe(saved.text)
    expect(answer.blocks.at(-1)).toBe(saved.text)
  })
})
