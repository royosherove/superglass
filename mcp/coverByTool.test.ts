import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type ChatSession, chatSession } from './testing/chatSession'

/** "cover" of setFactory through the tools that the chat has: `apply_ops` fills the first page of the design document and says so, and `get_catalogue` names the field. */

let dir: string
let call: ChatSession['call']
let close: ChatSession['close']

const COVER = { for: 'Zebrawood', by: 'Quillfeather', intro: 'Marblewick' }

beforeAll(async () => {
  ;({ dir, call, close } = await chatSession('mcp-cover-'))
})

afterAll(() => close())

describe('the first page of the design document filled through apply_ops', () => {
  it('is written in the file, and the answer names the parts and none of their words', async () => {
    expect((await call('create_diagram', { name: 'Orchard' })).refused).toBe(false)
    const done = await call('apply_ops', { id: 'orchard', ops: [{ op: 'setFactory', cover: COVER }] })
    expect(done.refused, done.text).toBe(false)
    expect(done.text).toContain('wrote "Prepared for", "Prepared by" and "Introduction" on the first page of the design document')
    expect(done.text).not.toMatch(/Zebrawood|Quillfeather|Marblewick/)
    expect((JSON.parse(await readFile(path.join(dir, 'ws', 'orchard.superglass.json'), 'utf8')) as { cover?: unknown }).cover).toEqual(COVER)
  })

  it('get_catalogue names the field and its three parts', async () => {
    expect((await call('get_catalogue', { operation: 'setFactory' })).text).toContain('cover {for (Prepared for, 80 characters at the most)')
  })
})
