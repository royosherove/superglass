import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type ChatSession, chatSession } from './testing/chatSession'

/** "view" of saveView through the tools that the chat has: `apply_ops` renames a saved view and says so, and `get_catalogue` names the field. */

let dir: string
let call: ChatSession['call']
let close: ChatSession['close']

const viewsOf = async (): Promise<Array<Record<string, unknown>>> =>
  (JSON.parse(await readFile(path.join(dir, 'ws', 'shipyard.superglass.json'), 'utf8')) as { views: Array<Record<string, unknown>> }).views

beforeAll(async () => {
  ;({ dir, call, close } = await chatSession('mcp-view-renamed-'))
})

afterAll(() => close())

describe('a saved view renamed through apply_ops', () => {
  it('keeps its id and its camera, and the answer says both names', async () => {
    const made = await call('create_diagram', { name: 'Shipyard', ops: [{ op: 'saveView', name: 'Deck', look: 'side' }] })
    expect(made.refused, made.text).toBe(false)
    const [was] = await viewsOf()
    const done = await call('apply_ops', { id: 'shipyard', ops: [{ op: 'saveView', view: 'Deck', name: 'Opening' }] })
    expect(done.refused, done.text).toBe(false)
    expect(done.text).toContain(`Renamed the saved view ${String(was.id)} from "Deck" to "Opening"`)
    expect(await viewsOf()).toEqual([{ ...was, name: 'Opening' }])
  })

  it('get_catalogue names the field and what goes with it', async () => {
    expect((await call('get_catalogue', { operation: 'saveView' })).text).toContain('view (the saved view to change, by its id or name: "name" is then its new name')
  })
})
