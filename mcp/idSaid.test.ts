import { copyFile } from 'node:fs/promises'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { notAnIdSaid } from '../cli/idCanBe'
import { LISTS_THEM } from './server'
import { byMcp, byMcpInTurn, DIAGRAM, freshWorkspace, resourcesOfMcp, SCENARIO, toolsOfMcp } from './threeDoors'

/**
 * A diagram's id in a workspace is the name of its file, and a file can be laid into the folder under any name
 * that is safe as a file's: up to 120 units of it, with marks that no person sees. So an id that a tool was
 * handed and that found its diagram is still a stranger's text, and the sentences that say it back say it as a
 * message says an id: whole where it is as long as an id may be, with its unseen marks written out.
 */

/** A name with a turn of the line's direction and a mark of no width, as a file's name may hold them. */
const HIDDEN = 'Pay\u202ements\u200b'
const HIDDEN_SAID = '"Pay\\u202ements\\u200b"'

/** A workspace whose diagram is there a second time, as a file of the name `id`. */
async function workspaceWith(id: string): Promise<string> {
  const dir = await freshWorkspace()
  await copyFile(path.join(dir, `${DIAGRAM}.superglass.json`), path.join(dir, `${id}.superglass.json`))
  return dir
}

const asked = async (id: string, tool: string, args: Record<string, unknown> = {}): Promise<string> => (await byMcp(await workspaceWith(id), { tool, args: { id, ...args } })).text

describe('the id of a diagram that a tool found, in what the tool answers', () => {
  it('is a file\'s name: one with unseen marks finds its diagram, and so does one of 120 units, and no longer one', async () => {
    expect((await byMcp(await workspaceWith(HIDDEN), { tool: 'get_factory', args: { id: HIDDEN } })).ok).toBe(true)
    expect((await byMcp(await workspaceWith('n'.repeat(120)), { tool: 'get_factory', args: { id: 'n'.repeat(120) } })).ok).toBe(true)
    const longer = await byMcp(await freshWorkspace(), { tool: 'get_factory', args: { id: 'n'.repeat(121) } })
    expect(longer).toEqual({ ok: false, text: notAnIdSaid('n'.repeat(121)) })
  })

  it('has its unseen marks written out under the factory\'s answer, after a batch, where nobody has it open and where it was deleted', async () => {
    expect(await asked(HIDDEN, 'get_factory')).toContain(`\n(id ${HIDDEN_SAID})`)
    expect(await asked(HIDDEN, 'apply_ops', { ops: [{ op: 'addLayer', name: 'Services' }] })).toContain(`\n${HIDDEN_SAID} is now at revision `)
    expect(await asked(HIDDEN, 'get_view')).toContain(`Nobody has ${HIDDEN_SAID} open in the app right now`)
    expect(await asked(HIDDEN, 'delete_diagram')).toBe(`Deleted ${HIDDEN_SAID}.`)
  })

  it('has them written out under a diagram\'s outline, after a scenario was changed and where the catalogue is of its theme', async () => {
    expect(await asked(HIDDEN, 'get_diagram')).toContain(`\n(id ${HIDDEN_SAID}, revision `)
    expect(await asked(HIDDEN, 'set_scenario', { scenario: SCENARIO, about: 'A ticket on its way' })).toContain(` in ${HIDDEN_SAID} (now at revision `)
    expect(await asked(HIDDEN, 'get_catalogue')).toContain(` (the theme of ${HIDDEN_SAID})`)
  })

  it('is said by its first sixty units where it is longer than an id may be', async () => {
    expect(await asked('n'.repeat(120), 'delete_diagram')).toBe(`Deleted "${'n'.repeat(60)}…".`)
  })

  it('has them written out before a diagram\'s whole document and after its last change was taken back', async () => {
    expect((await asked(HIDDEN, 'get_diagram', { format: 'json' })).startsWith(`${HIDDEN_SAID} at revision `)).toBe(true)
    const [, undone] = await byMcpInTurn(await workspaceWith(HIDDEN), [
      { tool: 'apply_ops', args: { id: HIDDEN, ops: [{ op: 'addLayer', name: 'Services' }] } },
      { tool: 'undo_change', args: { id: HIDDEN } },
    ])
    expect(undone.text).toContain(`Took back the last change. ${HIDDEN_SAID} is now at revision `)
  })

  it('reads to the letter where it is an honest id', async () => {
    expect((await asked('orders-2', 'get_diagram', { format: 'json' })).startsWith('"orders-2" at revision ')).toBe(true)
    expect(await asked('orders-2', 'get_factory')).toContain('\n(id "orders-2")')
    expect(await asked('orders-2', 'apply_ops', { ops: [{ op: 'addLayer', name: 'Services' }] })).toContain('\n"orders-2" is now at revision ')
    expect(await asked('orders-2', 'get_view')).toContain('Nobody has "orders-2" open in the app right now')
    expect(await asked('orders-2', 'delete_diagram')).toBe('Deleted "orders-2".')
    expect(await asked('orders-2', 'get_diagram')).toContain('\n(id "orders-2", revision ')
    expect(await asked('orders-2', 'set_scenario', { scenario: SCENARIO, about: 'A ticket on its way' })).toContain(' in "orders-2" (now at revision ')
    expect(await asked('orders-2', 'get_catalogue')).toContain(' (the theme of "orders-2")')
  })
})

/** The tool that draws a picture in a browser: its sentence is held where its words are made (mcp/namesSaid.test.ts). */
const DRAWS = 'screenshot_diagram'

describe('the id of a diagram that a file\'s name brought, at every tool that takes a diagram', () => {
  it('is said with no mark that no person sees by any tool that is handed it alone, each as far as it comes on a server that has the diagram', async () => {
    const tools = (await toolsOfMcp(await freshWorkspace())).filter((tool) => tool.inputSchema.properties?.id !== undefined && tool.name !== DRAWS)
    expect(tools.length).toBeGreaterThan(25)
    const raw: string[] = []
    for (const tool of tools) {
      // A workspace of its own for each: one of the tools deletes the diagram.
      const { text } = await byMcp(await workspaceWith(HIDDEN), { tool: tool.name, args: { id: HIDDEN } })
      if (/[\u202e\u200b]/.test(text)) raw.push(`${tool.name}: ${JSON.stringify(text.slice(0, 200))}`)
    }
    expect(raw).toEqual([])
  }, 120_000)
})

/**
 * The list of diagrams and the list of resources say an id for an agent to copy into its next call. So an
 * honest id stands there bare, and any other whole as JSON writes it: what the agent reads back is the id.
 */

/** What the list says where the id of the folder's second diagram belongs, and the folder. */
async function listed(id: string): Promise<{ dir: string; text: string; name: string | undefined }> {
  const dir = await workspaceWith(id)
  const { text } = await byMcp(dir, { tool: 'list_diagrams' })
  const name = (await resourcesOfMcp(dir)).find((resource) => resource.uri.startsWith('superglass://diagram/') && resource.uri !== `superglass://diagram/${DIAGRAM}`)?.name
  return { dir, text, name }
}

/** Ids that a file's name can bring and the app would not make, each with how it is said. */
const NOT_PLAIN: ReadonlyArray<readonly [what: string, id: string, said: string]> = [
  ['a turn of the line\'s direction and a mark of no width', HIDDEN, HIDDEN_SAID],
  ['a quotation mark', 'say "hi"', '"say \\"hi\\""'],
  ['a capital letter and a space', 'Orders 2', '"Orders 2"'],
  ['120 units', 'n'.repeat(120), `"${'n'.repeat(120)}"`],
]

describe('the id of a diagram where an agent copies it: in the list of diagrams and as a resource\'s name', () => {
  it('stands bare and to the letter where it is an honest id', async () => {
    const { text, name } = await listed('orders-2')
    expect(text).toContain('\n- orders-2: "Ticket line", ')
    expect(name).toBe('orders-2')
  })

  it.each(NOT_PLAIN)('is said whole as JSON writes it where it has %s, and what is read back finds its diagram', async (_what, id, said) => {
    const { dir, text, name } = await listed(id)
    expect(text).toContain(`\n- ${said}: "Ticket line", `)
    expect(name).toBe(said)
    expect(JSON.parse(said)).toBe(id)
    expect((await byMcp(dir, { tool: 'get_factory', args: { id: JSON.parse(said) } })).ok).toBe(true)
  })

  it.each([['a backslash', 'back\\slash'], ['121 units', 'n'.repeat(121)]])('is not there where the file\'s name has %s, which no diagram is found by: every id of the list finds its diagram', async (_what, id) => {
    const { dir, text, name } = await listed(id)
    expect(text.split('\n').slice(0, 2)).toEqual(['1 diagram:', expect.stringContaining(`- ${DIAGRAM}: `)])
    expect(name).toBeUndefined()
    expect((await byMcp(dir, { tool: 'get_factory', args: { id } })).ok).toBe(false)
  })

  it('is refused whole and in letters where it has a backslash: the tool says that no diagram is called so', async () => {
    expect(await byMcp(await workspaceWith('back\\slash'), { tool: 'get_factory', args: { id: 'back\\slash' } })).toEqual({ ok: false, text: `There is no diagram called "back\\\\slash" in the workspace. ${LISTS_THEM}` })
  })
})

/** A name that a drawing keeps with its unseen marks, longer than a sentence says. */
const KEPT = `${HIDDEN}${'m'.repeat(60)}`
const KEPT_SAID = `"Pay\\u202ements\\u200b${'m'.repeat(50)}…"`
/** The same where a sentence sets no marks around it. */
const KEPT_BARE = KEPT_SAID.slice(1, -1)

describe('a name that a drawing keeps, in the sentences of the tools that make a diagram, show a scenario and move the view', () => {
  it('is said short and with its unseen marks written out where a diagram was made', async () => {
    const made = await byMcp(await freshWorkspace(), { tool: 'create_diagram', args: { id: 'made', name: KEPT } })
    expect(made.text.split('\n')[0]).toBe(`Created "made" (${KEPT_SAID}): 1 layer, 0 shapes, 0 connectors.`)
  })

  it('is said so where a scenario is shown with a what-if, pointing at a shape', async () => {
    const dir = await freshWorkspace([
      { op: 'addShape', id: 'X', label: KEPT },
      { op: 'connect', id: 'xt', from: 'X', to: 'Ticket' },
      { op: 'setScenario', scenario: KEPT, steps: [{ hop: 'xt', say: 'one' }], whatIfs: [{ name: HIDDEN, changes: [] }] },
    ])
    const shown = await byMcp(dir, { tool: 'show_scenario', args: { scenario: KEPT, whatIf: HIDDEN, pick: KEPT } })
    expect(shown.text.split('\n')[0]).toBe(`Showing the scenario ${KEPT_SAID}, with the what-if ${HIDDEN_SAID}, pointing at ${KEPT_SAID}.`)
  })

  it('is said without marks, short and in letters where layers are put in focus, hidden and gone to, with an honest name beside it to the letter', async () => {
    const dir = await freshWorkspace([{ op: 'addLayer', name: KEPT }, { op: 'addLayer', name: 'Data store' }, { op: 'saveView', name: KEPT }])
    const focused = await byMcp(dir, { tool: 'focus_layers', args: { layers: [KEPT, 'Data store'], hide: [KEPT] } })
    expect(focused.text.split('\n')[0]).toBe(`In focus: ${KEPT_BARE}, Data store. Hidden on the screen, nothing saved: ${KEPT_BARE}. show_all brings it back.`)
    const gone = await byMcp(dir, { tool: 'set_view', args: { layers: [KEPT, 'Data store'] } })
    expect(gone.text.split('\n')[0]).toBe(`The view is now: at the layers ${KEPT_BARE}, Data store.`)
    const saved = await byMcp(dir, { tool: 'set_view', args: { saved: KEPT } })
    expect(saved.text.split('\n')[0]).toBe(`The view is now: the saved view ${KEPT_SAID}.`)
  })

  it('is said so where the diagram inside a shape is opened, and an honest label to the letter', async () => {
    const dir = await freshWorkspace([
      { op: 'addShape', id: 'X', label: KEPT },
      { op: 'createSubDiagram', shape: 'X', name: 'Inside X' },
      { op: 'addShape', id: 'Y', label: 'Billing desk' },
      { op: 'createSubDiagram', shape: 'Y', name: 'Inside Y' },
    ])
    expect((await byMcp(dir, { tool: 'open_inner_diagram', args: { shape: KEPT } })).text.split('\n')[0]).toBe(`Opened the diagram inside ${KEPT_BARE}.`)
    expect((await byMcp(dir, { tool: 'open_inner_diagram', args: { shape: 'Billing desk' } })).text.split('\n')[0]).toBe('Opened the diagram inside Billing desk.')
  })

  it('says the file that an export wrote as any text where its typed path holds a mark that no person sees', async () => {
    const wrote = await byMcp(await freshWorkspace(), { tool: 'export_diagram', args: { format: 'json', path: 'Pay\u202ements.json' } })
    expect(wrote.text.split('\n')[0]).toMatch(/^Wrote "[^"]*" \(json, /)
    expect(wrote.text).not.toContain('\u202e')
  })
})
