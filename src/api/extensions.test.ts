import { readFileSync } from 'node:fs'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CLASSIC_THEME } from '../art/registry'
import { registerBuiltInKinds } from '../extend/builtInKinds'
import { isExtensionId, parseExtension } from '../extend/format'
import type { Extension } from '../extend/format'
import { kinds, registerKind, workOf } from '../extend/kinds'
import { setKnown } from '../extend/known'
import type { Known } from '../extend/known'
import { MemoryShelf, noSuchExtension, ONLY_THE_PERSON, Shelf } from '../extend/shelf'
import type { ShelfAnswer, ShelfKeeper } from '../extend/shelf'
import { note, noteRow, noteWork, registerNoteKind } from '../extend/testKind'
import { PACK_WAY, ways } from '../extend/ways'
import blueprintGrammar from '../extend/icons/examples/blueprint-grammar.superglass-ext.json'
import costs from '../extend/view/examples/costs.superglass-ext.json'
import { createDocument } from '../model/defaults'
import { loadSample } from '../samples'
import { agentWayOf } from './agentWays'
import {
  contractOf,
  contractSaid,
  EXTENSION_TOOLS,
  EXTENSION_WORDS,
  getExtensions,
  listingOf,
  putBackExtension,
  removeExtension,
  routesPort,
  setExtension,
  tryExtension,
  tryOutExtension,
} from './extensions'
import type { ExtensionRequest, ExtensionsPort, Refused, Voice } from './extensions'
import { applyOps } from './ops'
import { quotedName } from './traces'
import { addedViewPlays, addedViewRefused, describeView, isAddedViewId, keptExtensionRefused, readViewState } from './view'

/** Extensions for a script and an agent: the addresses the calls go to, and every sentence an answer says. */

beforeAll(async () => {
  registerBuiltInKinds()
  await Promise.all(kinds().map((kind) => workOf(kind.id)))
})

/** The kinds this process has registered, as a refusal lists them. */
const kindIds = (): string[] => kinds().map((kind) => kind.id)

/** A text made from the numbers of its marks. */
const marks = (...units: number[]): string => String.fromCharCode(...units)

/** A shelf in memory behind the port, asked as a person or as an agent: the sentences are tried on the shelf's own answers. */
function portOn(shelf: Shelf, by: 'agent' | 'person' = 'agent'): ExtensionsPort {
  const refused = (id: string): Refused => ({ ok: false, status: 404, error: noSuchExtension(id, shelf.list().map((entry) => entry.id)) })
  return {
    list: async () => listingOf(shelf.list(), shelf.takenOut()),
    read: async (id) => shelf.read(id) ?? refused(id),
    put: async (extension, options = {}) => shelf.put(extension, by, { accept: options.accept }),
    tryOut: async (extension) => tryExtension(extension),
    setOn: async (id, on) => shelf.setState(id, { on }, by),
    remove: async (id) => shelf.remove(id, by),
    putBack: async (id) => shelf.putBack(id, by),
  }
}

const withTokens = { ...costs, content: { ...costs.content, dock: { ...costs.content.dock, blocks: [{ ...costs.content.dock.blocks[0], columns: [...costs.content.dock.blocks[0].columns, 'tokens'] }] } } }

describe('the calls go to the routes of /api/extensions', () => {
  const asked: Array<{ method: string; path: string; body: unknown }> = []
  const request: ExtensionRequest = async (method, path, body) => {
    asked.push({ method, path, body })
    return { status: 200, body: {} }
  }
  const port = routesPort(request)
  const last = () => asked[asked.length - 1]

  it.each([['.'], ['..'], ['...'], ['']])('an id that can be no part of an address (%j) is answered as an extension that is not there, and its own route is not asked', async (id) => {
    const routes: string[] = []
    const shelfOfTwo = routesPort(async (method, path) => {
      routes.push(`${method} ${path}`)
      return { status: 200, body: { kinds: [], builtIn: [], extensions: [{ id: 'x-costs' }, { id: 'x-tides' }], takenOut: [] } }
    })
    const notThere = { ok: false, status: 404, error: noSuchExtension(id, ['x-costs', 'x-tides']) }
    expect([await shelfOfTwo.read(id), await shelfOfTwo.setOn(id, false), await shelfOfTwo.remove(id), await shelfOfTwo.putBack(id)]).toEqual([notThere, notThere, notThere, notThere])
    expect(routes).toEqual(['GET /api/extensions', 'GET /api/extensions', 'GET /api/extensions', 'GET /api/extensions'])
  })

  it('a refusal of the list is passed on for such an id', async () => {
    const silent = routesPort(async () => ({ status: 502, body: null }))
    expect(await silent.remove('.')).toEqual({ ok: false, status: 502, error: 'The server answered 502.' })
  })

  it('asks each route as the table has it', async () => {
    await port.list()
    expect(last()).toEqual({ method: 'GET', path: '/api/extensions', body: undefined })
    await port.read('x-costs')
    expect(last()).toEqual({ method: 'GET', path: '/api/extensions/x-costs', body: undefined })
    await port.put(costs)
    expect(last()).toEqual({ method: 'PUT', path: '/api/extensions/x-costs', body: costs })
    await port.put(costs, { accept: true, merge: true })
    expect(last().path).toBe('/api/extensions/x-costs?accept=1&merge=1')
    await port.tryOut(costs)
    expect(last()).toEqual({ method: 'PUT', path: '/api/extensions/x-costs?try=1', body: costs })
    await port.tryOut(costs, 'ticket to pr')
    expect(last().path).toBe('/api/extensions/x-costs?try=1&diagram=ticket%20to%20pr')
    await port.setOn('x-costs', false)
    expect(last()).toEqual({ method: 'POST', path: '/api/extensions/x-costs/state', body: { on: false } })
    await port.remove('x-costs')
    expect(last()).toEqual({ method: 'DELETE', path: '/api/extensions/x-costs', body: undefined })
    await port.putBack('x-costs')
    expect(last()).toEqual({ method: 'POST', path: '/api/extensions/x-costs/undo', body: undefined })
  })

  it('sends an extension that says no usable id to one address, so that the door says every fault of it', async () => {
    for (const extension of [{ ...costs, id: 'Costs view' }, { ...costs, id: 7 }, 'not an object']) {
      await port.tryOut(extension)
      expect(last().path).toBe('/api/extensions/x-unnamed?try=1')
    }
  })

  it('passes a refusal on word for word, with its faults', async () => {
    const refusing = routesPort(async () => ({ status: 422, body: { error: 'This extension was not taken: it has 2 faults.', problems: ['one.', 'two.'] } }))
    expect(await refusing.put(costs)).toEqual({ ok: false, status: 422, error: 'This extension was not taken: it has 2 faults.', problems: ['one.', 'two.'] })
    const silent = routesPort(async () => ({ status: 502, body: null }))
    expect(await silent.list()).toEqual({ ok: false, status: 502, error: 'The server answered 502.' })
  })
})

describe('what an answer says', () => {
  it('a new extension is kept as offered, and the answer says where the button is', async () => {
    const shelf = new MemoryShelf()
    const offered = await setExtension(portOn(shelf), { extension: costs }, 'tool')
    expect(offered.text).toBe('Kept as offered: "Costs". The person sees a card in the app and adds it with a button; until then it shows nowhere.')
    expect(shelf.read('x-costs')).toMatchObject({ accepted: false, by: 'agent' })
  })

  it('a change to an offer says that it still waits for the button', async () => {
    const shelf = new MemoryShelf()
    await setExtension(portOn(shelf), { extension: costs }, 'tool')
    const changed = await setExtension(portOn(shelf), { extension: withTokens }, 'tool')
    expect(changed.text).toBe("Changed the offer \"Costs\". It still waits for the person's button on its card, which shows again.")
    expect(shelf.read('x-costs')?.accepted).toBe(false)
  })

  it('a change to one the person added shows at once and can be put back', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    const changed = await setExtension(portOn(shelf), { extension: withTokens }, 'tool')
    expect(changed.text).toBe('Changed "Costs". The person sees it at once and can put it back.')
    expect(shelf.read('x-costs')?.accepted).toBe(true)
  })

  it('at a terminal an offer says how to add it, and --accept adds at once', async () => {
    const shelf = new MemoryShelf()
    const offered = await setExtension(portOn(shelf, 'person'), { extension: costs }, 'terminal')
    expect(offered.text).toBe('Kept as offered: "Costs". Add it with the button on its card in the app, or again with --accept.')
    const added = await setExtension(portOn(shelf, 'person'), { extension: costs, accept: true }, 'terminal')
    expect(added.text).toBe('Added "Costs". It shows in the app now; File, Extensions switches it off or takes it out.')
    expect(shelf.read('x-costs')?.accepted).toBe(true)
  })

  it('says a name in quotation marks, and an id behind them only as the app says it, whatever the name holds', async () => {
    const shelf = new MemoryShelf()
    const port = portOn(shelf, 'person')
    const blank = String.fromCodePoint(0x2800)
    const add = async (id: string, name: string): Promise<string> => (await setExtension(port, { extension: { ...costs, id, name }, accept: true }, 'terminal')).text.split('. ')[0]
    expect(await add('x-first', `${blank} (x-second)`)).toBe(`Added "${blank} (x-second)"`)
    expect(await add('x-third', blank)).toBe(`Added "${blank}" (x-third)`)
    expect((await setExtension(port, { id: 'x-first', on: false }, 'terminal')).text).toBe(`Switched off "${blank} (x-second)".`)
    expect((await removeExtension(port, 'x-third')).text).toMatch(`Took out "${blank}" (x-third). `)
    expect((await putBackExtension(port, 'x-third', 'terminal')).text).toMatch(`Put back "${blank}" (x-third) as `)
  })

  it.each([['nothing', undefined], ['null', null], ['a text', 'costs'], ['a number', 7]])('where the read of the id answers %s, the answer of the put is what is said', async (_what, read) => {
    const port: ExtensionsPort = { ...portOn(new MemoryShelf(), 'agent'), read: async () => read as unknown as Refused }
    expect(await setExtension(port, { extension: costs, accept: true }, 'tool')).toMatchObject({ ok: false, status: 403, text: ONLY_THE_PERSON })
    expect(await setExtension(port, { extension: costs }, 'tool')).toMatchObject({ ok: true, text: expect.stringContaining(EXTENSION_WORDS.offered('"Costs"', 'tool')) })
  })

  it('an agent that asks to accept is refused in the shelf\'s sentence', async () => {
    const shelf = new MemoryShelf()
    const refused = await setExtension(portOn(shelf, 'agent'), { extension: costs, accept: true }, 'tool')
    expect(refused).toMatchObject({ ok: false, status: 403, text: ONLY_THE_PERSON })
    expect(shelf.list()).toEqual([])
  })

  it('switches one off and on', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    const port = portOn(shelf)
    expect((await setExtension(port, { id: 'x-costs', on: false }, 'tool')).text).toBe('Switched off "Costs".')
    expect(shelf.read('x-costs')?.on).toBe(false)
    expect((await setExtension(port, { id: 'x-costs', on: true }, 'tool')).text).toBe('Switched on "Costs".')
    expect(shelf.read('x-costs')?.on).toBe(true)
  })

  it('a change to one that is switched off says that it shows nowhere until it is switched on', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    shelf.setState('x-costs', { on: false }, 'person')
    const changed = await setExtension(portOn(shelf), { extension: withTokens }, 'tool')
    expect(changed.text).toBe('Changed "Costs". It is switched off, so it shows nowhere until it is switched on; the person can put it back.')
    expect(shelf.read('x-costs')).toMatchObject({ accepted: true, on: false })
  })

  it('a switch of an offer says that it still shows nowhere', async () => {
    const shelf = new MemoryShelf()
    const port = portOn(shelf)
    await setExtension(port, { extension: costs }, 'tool')
    const stillAnOffer = " the offer \"Costs\". It still waits for the person's button on its card and shows nowhere until then."
    expect((await setExtension(port, { id: 'x-costs', on: false }, 'tool')).text).toBe(`Switched off${stillAnOffer}`)
    expect((await setExtension(port, { id: 'x-costs', on: true }, 'tool')).text).toBe(`Switched on${stillAnOffer}`)
    expect(shelf.read('x-costs')).toMatchObject({ accepted: false, on: true })
  })

  it('the list names what was taken out, and the way back for whoever reads it', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    shelf.remove('x-costs', 'person')
    const port = portOn(shelf)
    const gone = '- "Costs" (x-costs): a view that was added.'
    const forAnAgent = await getExtensions(port, {}, 'tool')
    expect(forAnAgent.text).toContain(`Nothing is added and nothing is offered.\n\nTaken out (the person can put each back in File, Extensions):\n${gone}`)
    expect(forAnAgent.json).toMatchObject({ extensions: [], takenOut: [{ id: 'x-costs', kind: 'view', name: 'Costs', accepted: true }] })
    expect((await getExtensions(port, {}, 'terminal')).text).toContain(`Taken out ("superglass extension undo <id>" puts one back, and so does File, Extensions in the app):\n${gone}`)
  })

  it('an offer that was withdrawn is listed as one that was not added, and a list with nothing taken out has no such lines', async () => {
    const shelf = new MemoryShelf()
    const port = portOn(shelf)
    expect((await getExtensions(port, {}, 'tool')).text).not.toContain('Taken out')
    await setExtension(port, { extension: costs }, 'tool')
    await removeExtension(port, 'x-costs')
    expect((await getExtensions(port, {}, 'tool')).text).toContain('- "Costs" (x-costs): a view that was offered and not added.')
  })

  it('takes one out and says where the person puts it back', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    expect((await removeExtension(portOn(shelf), 'x-costs')).text).toBe('Took out "Costs". The person can put it back in File, Extensions.')
    expect(shelf.list()).toEqual([])
  })

  it('an agent\'s put back of what is not added now comes back as an offer', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    shelf.remove('x-costs', 'person')
    const back = await putBackExtension(portOn(shelf, 'agent'), 'x-costs', 'tool')
    expect(back.text).toBe('Put back "Costs" as an offer. The person sees a card in the app and adds it with a button; until then it shows nowhere.')
    expect(shelf.read('x-costs')?.accepted).toBe(false)
  })

  it('a person\'s put back brings it back as it was, and says so when nothing is left to put back', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    shelf.remove('x-costs', 'person')
    const person = portOn(shelf, 'person')
    expect((await putBackExtension(person, 'x-costs', 'terminal')).text).toBe('Put back "Costs" as it was before the last change.')
    expect(shelf.read('x-costs')?.accepted).toBe(true)
    expect(await putBackExtension(person, 'x-costs', 'terminal')).toMatchObject({ ok: false, status: 409, text: 'Nothing to put back for "x-costs".' })
  })

  it('refuses what is built in, and an id that is not there, in a sentence', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    const port = portOn(shelf)
    expect(await removeExtension(port, 'build')).toMatchObject({ ok: false, text: 'Build is built in and cannot be taken out.' })
    expect(await setExtension(port, { id: 'build', on: false }, 'tool')).toMatchObject({ ok: false, text: 'Build is built in and cannot be switched off or changed.' })
    expect(await removeExtension(port, 'x-cost')).toMatchObject({ ok: false, status: 404, text: 'There is no extension "x-cost". Extensions: x-costs.' })
    expect(await setExtension(port, { id: 'x-cost', on: false }, 'tool')).toMatchObject({ ok: false, status: 404 })
    expect(await getExtensions(port, { id: 'x-cost' }, 'tool')).toMatchObject({ ok: false, status: 404 })
    expect(shelf.read('x-costs')).toMatchObject({ accepted: true, on: true })
  })

  it('refuses a call that says both an extension and an id, or neither, or an id with no switch', async () => {
    const port = portOn(new MemoryShelf())
    for (const ask of [{}, { extension: costs, id: 'x-costs', on: true }, { id: 'x-costs' }]) {
      expect(await setExtension(port, ask, 'tool')).toMatchObject({ ok: false, text: EXTENSION_WORDS.oneOfTwo })
    }
  })

  it('says every fault of an extension that does not pass, each on a line', async () => {
    const shelf = new MemoryShelf()
    const faulty = { ...costs, name: '', content: { ...costs.content, lens: 'money' } }
    const refused = await setExtension(portOn(shelf), { extension: faulty }, 'tool')
    expect(refused.ok).toBe(false)
    const lines = refused.text.split('\n')
    expect(lines[0]).toBe('This extension was not taken: it has 2 faults.')
    expect(lines.slice(1).every((line) => line.startsWith('- '))).toBe(true)
    expect(refused.text).toContain('"name"')
    expect(refused.text).toContain('money')
    expect(shelf.list()).toEqual([])
  })
})

describe('a try keeps nothing', () => {
  it('says that it passes, what the card will say, and what it would show on a diagram', async () => {
    const document = loadSample('ticket-to-pull-request', CLASSIC_THEME)
    if (!document) throw new Error('The example "ticket-to-pull-request" did not load')
    const tried = await tryExtension(costs, { document })
    if (!tried.ok) throw new Error(tried.error)
    expect(tried.says).toBe('It adds a tab beside Bottleneck. It reads your run and changes nothing in your drawing.')
    expect(tried.shows?.some((line) => line.startsWith('Card: '))).toBe(true)
    const said = await tryOutExtension({ ...portOn(new MemoryShelf()), tryOut: async () => tried }, costs, 'ticket-to-pull-request')
    expect(said.text.split('\n').slice(0, 2)).toEqual(['It passes.', `The card that asks the person will say: ${tried.says}`])
    expect(said.text).toContain('Card: ')
  })

  it('with no diagram says how to read what it would show', async () => {
    const said = await tryOutExtension(portOn(new MemoryShelf()), costs)
    expect(said.text.split('\n').at(-1)).toBe(EXTENSION_WORDS.nameADiagram)
  })

  it('says every fault at once', async () => {
    const tried = await tryExtension({ ...costs, id: 'Costs', about: '', content: { ...costs.content, icon: 'money' } })
    expect(tried).toMatchObject({ ok: false, status: 422, error: 'This extension was not taken: it has 3 faults.' })
  })
})

describe('the contract a tool answers is the document\'s', () => {
  const page = readFileSync(new URL('../../docs/extensions.md', import.meta.url), 'utf8')
  const marksOf = (kind: string): [start: string, end: string] => [`<!-- contract:${kind}:start -->`, `<!-- contract:${kind}:end -->`]
  const sectionOf = (kind: string): string | null => {
    const [start, end] = marksOf(kind)
    const from = page.indexOf(start)
    const to = page.indexOf(end)
    return from < 0 || to < from ? null : page.slice(from + start.length, to).trim()
  }

  it('every registered kind has its contract\'s words and its section between the marks (the kind\'s own seat lays both)', async () => {
    expect(kinds().length).toBeGreaterThan(0)
    for (const kind of kinds()) {
      const missing = `The kind "${kind.id}" is registered and has no contract to read: its seat gives the kind's row a "contractText" (src/extend/kinds.ts) and lays, in docs/extensions.md between <!-- contract:${kind.id}:start --> and <!-- contract:${kind.id}:end -->, what "superglass extension contract ${kind.id}" then prints`
      expect(await contractOf(kind.id), missing).not.toBeNull()
      expect(sectionOf(kind.id), missing).not.toBeNull()
    }
  })

  it('the page holds, between the marks of each kind, the text the tool answers', async () => {
    let made = page
    const behind: string[] = []
    for (const kind of kinds()) {
      const [section, text] = [sectionOf(kind.id), await contractOf(kind.id)]
      if (section === null || text === null || section === text) continue
      behind.push(`"${kind.id}"`)
      const [start, end] = marksOf(kind.id)
      made = `${made.slice(0, made.indexOf(start) + start.length)}\n${text}\n${made.slice(made.indexOf(end))}`
    }
    const says = `docs/extensions.md is behind the contract of ${behind.join(', ')}: "npm run packs:make" lays what "superglass extension contract <kind>" prints between its marks. Read the difference before you commit it.`
    await expect(made, says).toMatchFileSnapshot('../../docs/extensions.md')
  })

  it('a section ends with ONE example, the one its kind chooses, and that example passes the kind\'s check', () => {
    for (const kind of kinds()) {
      const section = sectionOf(kind.id)
      if (section === null) continue
      const printed = [...section.matchAll(/### An example: [^\n]*\n\n```json\n([\s\S]*?)\n```/g)].map((match) => JSON.parse(match[1]) as unknown)
      expect(printed.length, `the examples the contract of "${kind.id}" prints`).toBe(1)
      expect(section.endsWith('```'), `the contract of "${kind.id}" ends with its example`).toBe(true)
      expect(parseExtension(printed[0]), kind.id).toMatchObject({ ok: true, extension: { kind: kind.id } })
    }
  })

  it('the section of a view says what a view cannot be yet and what to say then', () => {
    const view = sectionOf('view') ?? ''
    expect(view).toContain('make the nearest view that CAN be made and say in one sentence what is missing')
    expect(view).toContain('Make no view.')
  })

  it('answers the contract for a kind that is registered and refuses one that is not, with the list', async () => {
    const port = portOn(new MemoryShelf())
    expect((await getExtensions(port, { kind: 'view' }, 'tool')).text).toBe(await contractOf('view'))
    expect(await getExtensions(port, { kind: 'plugin' }, 'tool')).toMatchObject({ ok: false, text: `There is no kind "plugin". Kinds: ${kindIds().join(', ')}.` })
  })
})

describe('a kind whose row says what loads its contract\'s text', () => {
  const TEXT = '## A note\n\nA note has one field, "words": a text of 1 to 40 characters.'
  const printed = (name: string, extension: unknown): string => `### An example: ${name}\n\n\`\`\`json\n${JSON.stringify(extension, null, 2)}\n\`\`\``
  let takeBack: () => void
  afterEach(() => takeBack())

  it('is answered that text and nothing after it, and the list sends its reader to it', async () => {
    const whole = `${TEXT}\n\n${printed('Bye', note('x-bye', 'Bye', 'bye now'))}`
    takeBack = registerKind({ ...noteRow, contractText: async () => `${whole}\n` }, noteWork)
    expect(await contractOf('note')).toBe(whole)
    expect((await getExtensions(portOn(new MemoryShelf()), {}, 'tool')).text).toContain('Its contract (number 2) in full: get_extensions with "kind": "note".')
  })

  it('has the kind\'s first shipped example laid under a text that prints none', async () => {
    takeBack = registerKind({ ...noteRow, contractText: async () => `${TEXT}\n` }, noteWork)
    expect(await contractOf('note')).toBe(`${TEXT}\n\n${printed('Hello', note('x-hello', 'Hello', 'hello there'))}`)
  })
})

describe('a kind that is registered before its contract\'s words are laid', () => {
  let takeBack: () => void
  beforeEach(() => {
    takeBack = registerNoteKind()
  })
  afterEach(() => takeBack())

  it('is answered in a sentence that is true, to an agent and at a terminal, and never as a kind that is not one', async () => {
    expect(await contractSaid('note', kindIds(), 'tool')).toMatchObject({
      ok: false,
      text: 'The contract of the kind "note" is not written out in this build yet: try_extension says every fault of an extension of that kind, each in a sentence.',
    })
    expect((await contractSaid('note', kindIds(), 'terminal')).text).toContain('superglass extension try says every fault')
    expect((await getExtensions(portOn(new MemoryShelf()), { kind: 'note' }, 'tool')).text).not.toContain('There is no kind')
  })

  it('is listed with that sentence, and with no way to a contract that is not there', async () => {
    const line = (await getExtensions(portOn(new MemoryShelf()), {}, 'tool')).text.split('\n').find((said) => said.startsWith('- note: '))
    expect(line).toBe('- note: A note: one line of words, for the tests. A person would say: "add a note that ...". ' + EXTENSION_WORDS.contractNotWritten('note', 'tool'))
    expect(line).not.toContain('get_extensions with')
  })
})

describe('what there is, as text', () => {
  it('lists the kinds by what a person would say, the five as built in, and nothing added', async () => {
    const { text } = await getExtensions(portOn(new MemoryShelf()), {}, 'tool')
    expect(text).toContain('- view: A tab of your own that shows the numbers of a run your way. A person would say: "make me a view that ...".')
    expect(text).toContain('- Views: Build (build), Story (story), Simulate (simulate), Observe (observe), Bottleneck (bottleneck)')
    expect(text).toContain('Nothing is added and nothing is offered.')
  })

  it('sends each reader to a kind\'s contract by the way that reader has: a tool, or a command', async () => {
    const port = portOn(new MemoryShelf())
    expect((await getExtensions(port, {}, 'tool')).text).toContain('Its contract (number 1) in full: get_extensions with "kind": "view".')
    const atATerminal = (await getExtensions(port, {}, 'terminal')).text
    expect(atATerminal).toContain('Its contract (number 1) in full: superglass extension contract view.')
    expect(atATerminal).not.toContain('get_extensions')
  })

  it('lists what is added and what is offered apart, each name in quotes on one line', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    shelf.put({ ...costs, id: 'x-waits', name: 'Waits' }, 'agent')
    const lines = (await getExtensions(portOn(shelf), {}, 'tool')).text.split('\n')
    expect(lines[lines.indexOf('Added:') + 1]).toBe('- "Costs" (x-costs): a view added by a person, on. "What each shape costs in a run."')
    expect(lines[lines.findIndex((line) => line.startsWith('Offered')) + 1]).toBe('- "Waits" (x-waits): a view made by an agent, on. "What each shape costs in a run."')
  })

  it.each<[string, string, string]>([
    ['a line break', `x-a${marks(10)}Added: b`, 'x-a\\nAdded: b'],
    ['an escape and a colour', `x-a${marks(27)}[31mb`, 'x-a\\u001b[31mb'],
    ['a mark of direction', `x-a${marks(0x202e)}b`, 'x-a\\u202eb'],
    ['a separator of lines', `x-a${marks(0x2028)}b`, 'x-a\\u2028b'],
    ['a next-line character', `x-a${marks(0x85)}b`, 'x-a\\u0085b'],
    ['a space that is not seen', `x-a${marks(0x200b)}b`, 'x-a\\u200bb'],
    ['half of a pair', `x-a${marks(0xd800)}b`, 'x-a\\ud800b'],
    ['a quotation mark', 'x-a"b', 'x-a\\"b'],
    ['5,000 letters', 'k'.repeat(5_000), `${'k'.repeat(60)}${marks(0x2026)}`],
  ])('lists a file that is not read by its name on one line, sixty of it at the most, its marks written out: %s', async (_what, id, said) => {
    const notRead: Known = { id, extension: null, fault: 'It does not pass the door.' }
    const port: ExtensionsPort = { ...portOn(new MemoryShelf()), list: async () => listingOf([notRead], []) }
    const lines = (await getExtensions(port, {}, 'tool')).text.split('\n')
    const ending = (await getExtensions(portOn(new MemoryShelf()), {}, 'tool')).text.split('\n').slice(-3)
    expect(lines.slice(lines.indexOf('Files that could not be read:') + 1)).toEqual([`- ${said}: its file is not read. It does not pass the door.`, ...ending])
  })

  /** A kind that holds half of a pair, a soft hyphen, a word joiner and a tag letter, made from their numbers. */
  const UNSEEN_KIND = `x-a${marks(0xd800, 0xad, 0x2060)}${String.fromCodePoint(0xe0041)}`
  const UNSEEN_WRITTEN = '"x-a\\ud800\\u00ad\\u2060\\udb40\\udc41"'
  const faultOf = (kind: string): string => {
    const read = parseExtension({ ...costs, kind }, { kept: true })
    return read.ok ? '' : read.problems[0]
  }

  it('lists a file that is not read with the marks of its fault that are not seen written out, in the list and in its line', async () => {
    const notRead: Known = { id: 'x-costs', extension: null, fault: faultOf(UNSEEN_KIND) }
    const fault = `"kind" must be a kind this app reads (view, icons, rule); it is ${UNSEEN_WRITTEN}.`
    expect(listingOf([notRead], []).extensions[0].fault).toBe(fault)
    const port: ExtensionsPort = { ...portOn(new MemoryShelf()), list: async () => listingOf([notRead], []) }
    const lines = (await getExtensions(port, {}, 'tool')).text.split('\n')
    expect(lines[lines.indexOf('Files that could not be read:') + 1]).toBe(`- x-costs: its file is not read. ${fault}`)
  })

  it('lists a file that was copied into the folder under a heading of its own, after what is added, to a tool and to the terminal', async () => {
    const copied = 'This file was copied here and is not added. A person can move it out of this folder and add it with "Add from a file".'
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    const port: ExtensionsPort = { ...portOn(shelf), list: async () => listingOf([...shelf.list(), { id: 'x-ledger', extension: null, fault: copied }], []) }
    for (const voice of ['tool', 'terminal'] as const) {
      const lines = (await getExtensions(port, {}, voice)).text.split('\n')
      const from = lines.indexOf('Added:')
      expect(lines.slice(from, from + 5)).toEqual([
        'Added:',
        '- "Costs" (x-costs): a view added by a person, on. "What each shape costs in a run."',
        '',
        'Files that could not be read:',
        `- x-ledger: its file is not read. ${copied}`,
      ])
    }
  })

  it('says nothing of what is added over a folder whose only file is not read', async () => {
    const port: ExtensionsPort = { ...portOn(new MemoryShelf()), list: async () => listingOf([{ id: 'x-ledger', extension: null, fault: 'It does not pass the door.' }], []) }
    expect((await getExtensions(port, {}, 'terminal')).text.split('\n')).not.toContain('Added:')
  })

  it('lists the fault of a file that holds no such mark to the letter: an id, a Persian word with its joiner and a sign of several parts', () => {
    const persian = String.fromCodePoint(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645)
    const flag = String.fromCodePoint(0x1f3f3, 0xfe0f, 0x200d, 0x1f308)
    for (const kind of ['x-rule', persian, flag]) {
      const fault = faultOf(kind)
      expect(fault).toBe(`"kind" must be a kind this app reads (view, icons, rule); it is "${kind}".`)
      expect(listingOf([{ id: 'x-costs', extension: null, fault }], []).extensions[0].fault).toBe(fault)
    }
  })

  it('says the faults of an extension that is not taken with their marks that are not seen written out, as text and as JSON', async () => {
    const refused = await setExtension(portOn(new MemoryShelf()), { extension: { ...costs, kind: UNSEEN_KIND } }, 'tool')
    expect(refused.ok).toBe(false)
    const fault = `"kind" must be a kind this app reads (view, icons, rule); it is ${UNSEEN_WRITTEN}.`
    expect(refused.text.split('\n')).toContain(`- ${fault}`)
    expect((refused.json as { problems: string[] }).problems).toContain(fault)
    expect([...refused.text].filter((letter) => letter.charCodeAt(0) > 126)).toEqual([])
  })

  /** A shelf whose one place is held by a file that the door does not read, with the fault it is listed with. */
  const shelfWithAFileNotRead = (fault: string): Shelf => {
    const keeper: ShelfKeeper = { during: (_id, step) => step(), entries: () => [{ id: 'x-costs', extension: null, fault }], read: () => undefined, write: () => null, remove: () => null, stillHolds: () => true, remember: () => ({ name: 'kept' }), liesBefore: () => false, trim: () => {}, newest: () => ({ state: undefined, names: [] }), drop: () => {}, remembered: () => [], forget: () => {} }
    return new Shelf(keeper, 'workspace')
  }
  const notReadSaid = (fault: string): string => `"x-costs" is kept here as a file that this app does not read: ${fault} Mend that file or remove it, then send this again.`

  it.each([
    ['the marks of a kind', () => faultOf(UNSEEN_KIND), `"kind" must be a kind this app reads (view, icons, rule); it is ${UNSEEN_WRITTEN}.`],
    ['a mark of direction', () => `It holds ${marks(0x202e)}.`, 'It holds \\u202e.'],
  ])('says the sentence of a refusal that names a file not read with its marks that are not seen written out, as text and as JSON: %s', async (_what, fault, written) => {
    const refused = await setExtension(portOn(shelfWithAFileNotRead(fault())), { extension: costs }, 'tool')
    expect(refused).toEqual({ ok: false, status: 409, text: notReadSaid(written), json: { error: notReadSaid(written) } })
  })

  it('says the sentence of a refusal that names a file not read to the letter where its fault holds no such mark', async () => {
    const persian = String.fromCodePoint(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645)
    const flag = String.fromCodePoint(0x1f3f3, 0xfe0f, 0x200d, 0x1f308)
    for (const fault of [faultOf('x-rule'), faultOf(persian), faultOf(flag), 'This is not an extension: the text is not JSON.']) {
      const refused = await setExtension(portOn(shelfWithAFileNotRead(fault)), { extension: costs }, 'tool')
      expect(refused).toEqual({ ok: false, status: 409, text: notReadSaid(fault), json: { error: notReadSaid(fault) } })
    }
  })

  it('says the notes of an extension that is taken and of one that is tried with their marks that are not seen written out, as text and as JSON', async () => {
    const noted = { ...costs, [UNSEEN_KIND]: 1 }
    const note = `Ignored the unknown property ${UNSEEN_WRITTEN}.`
    for (const answer of [await setExtension(portOn(new MemoryShelf()), { extension: noted }, 'tool'), await tryOutExtension(portOn(new MemoryShelf()), noted)]) {
      expect(answer.ok).toBe(true)
      expect(answer.text.split('\n')[1]).toBe(note)
      expect((answer.json as { notes: string[] }).notes).toEqual([note])
    }
  })

  it('says a note that holds no such mark to the letter: a plain name and a Persian word with its joiner', async () => {
    const persian = String.fromCodePoint(0x645, 0x6cc, 0x200c, 0x62e, 0x648, 0x627, 0x647, 0x645)
    for (const name of ['colour', persian]) {
      const tried = await tryOutExtension(portOn(new MemoryShelf()), { ...costs, [name]: 1 })
      expect((tried.json as { notes: string[] }).notes).toEqual([`Ignored the unknown property "${name}".`])
    }
  })

  it('says "an" before a kind whose name begins with a vowel: an icon set that is offered, and one that was taken out', async () => {
    const shelf = new MemoryShelf()
    shelf.put(blueprintGrammar, 'agent')
    const port = portOn(shelf)
    const named = `- "${blueprintGrammar.name}" (${blueprintGrammar.id}): an icon set`
    expect((await getExtensions(port, {}, 'tool')).text).toContain(`${named} made by an agent, on.`)
    shelf.remove(blueprintGrammar.id, 'person')
    expect((await getExtensions(port, {}, 'tool')).text).toContain(`${named} that was offered and not added.`)
  })

  it('answers one extension as it is kept, and says of a built-in view that it has no description', async () => {
    const shelf = new MemoryShelf()
    const kept = shelf.put(costs, 'agent') as Extract<ShelfAnswer, { ok: true }>
    const port = portOn(shelf)
    expect(JSON.parse((await getExtensions(port, { id: 'x-costs' }, 'tool')).text) as Extension).toEqual(kept.extension)
    expect((await getExtensions(port, { id: 'story' }, 'tool')).text).toBe('Story is built in: it is part of the app and has no description to read.')
  })
})

describe('a view that was added, as a script names it and a tab reports it', () => {
  afterEach(() => setKnown([]))

  it('a tab in an added view is reported as itself, and the text names it', () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    setKnown(shelf.list())
    const view = readViewState({ appMode: 'factory', factoryView: 'x-costs' })
    expect(view.factoryView).toBe('x-costs')
    expect(describeView(view)).toContain('Interface: AI factory, the view "Costs" (x-costs), which was added to the app')
  })

  it('anything that is neither one of the five nor an added view\'s id is read as Build', () => {
    for (const said of ['X-Costs', 'x-', 'costs', 7, null]) expect(readViewState({ appMode: 'factory', factoryView: said }).factoryView, String(said)).toBe('build')
  })

  it('says why a view may not be opened: offered, switched off, not there', () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'agent')
    shelf.put({ ...costs, id: 'x-waits', name: 'Waits' }, 'person', { accept: true })
    setKnown(shelf.list())
    expect(addedViewRefused('x-waits')).toBeNull()
    expect(addedViewRefused('x-costs')).toBe('The view "Costs" is offered and not added yet: the person adds it with the button on its card.')
    expect(addedViewRefused('x-nothing')).toBe('There is no view "x-nothing" in this app. Views: build, story, simulate, observe, bottleneck, movie, phases; added: x-waits ("Waits").')
    shelf.setState('x-waits', { on: false }, 'person')
    setKnown(shelf.list())
    expect(addedViewRefused('x-waits')).toBe('The view "Waits" is switched off: set_extension or "superglass extension on x-waits" switches it on, and so does File, Extensions in the app.')
    expect(addedViewRefused('x-nothing')).toBe('There is no view "x-nothing" in this app. Views: build, story, simulate, observe, bottleneck, movie, phases.')
  })

  it('says the name of an added view as the list of extensions says it', async () => {
    const shelf = new MemoryShelf()
    const marked = `Unit${String.fromCodePoint(0xa0)}costs`
    const said = quotedName(marked)
    expect(said).not.toContain(marked)
    shelf.put({ ...costs, name: marked }, 'person', { accept: true })
    shelf.put({ ...costs, id: 'x-waits', name: marked }, 'agent')
    setKnown(shelf.list())
    expect((await getExtensions(portOn(shelf), {}, 'tool')).text).toContain(`${said} (x-costs)`)
    expect(describeView(readViewState({ appMode: 'factory', factoryView: 'x-costs' }))).toContain(`the view ${said} (x-costs)`)
    expect(addedViewRefused('x-nothing')).toContain(`; added: x-costs (${said}).`)
    expect(addedViewRefused('x-waits')).toContain(`The view ${said} is offered`)
  })

  it('says the id after the name of a view that shows nothing, where it is offered and where it is switched off', () => {
    const shelf = new MemoryShelf()
    const blank = String.fromCodePoint(0x2800)
    shelf.put({ ...costs, name: blank }, 'person', { accept: true })
    shelf.put({ ...costs, id: 'x-waits', name: blank }, 'agent')
    shelf.setState('x-costs', { on: false }, 'person')
    setKnown(shelf.list())
    expect(addedViewRefused('x-waits')).toContain(`The view "${blank}" (x-waits) is offered and not added yet`)
    expect(addedViewRefused('x-costs')).toContain(`The view "${blank}" (x-costs) is switched off`)
  })

  it('takes for an added view\'s id exactly what the door takes for an extension\'s', () => {
    const tried = ['x-costs', 'x-a', 'x-1', `x-${'a'.repeat(30)}`, `x-${'a'.repeat(31)}`, 'x-', 'x--a', 'X-costs', 'x-Costs', 'x-co sts', 'costs', 'build', '', ' x-costs', 'x-costs\n', 7, null, undefined]
    for (const value of tried) expect(isAddedViewId(value), JSON.stringify(value) ?? 'undefined').toBe(isExtensionId(value))
  })

  it('plays the part its description says, and the load where it says none', () => {
    const shelf = new MemoryShelf()
    shelf.put({ ...costs, content: { ...costs.content, plays: 'lead' } }, 'person', { accept: true })
    setKnown(shelf.list())
    expect(addedViewPlays('x-costs')).toBe('lead')
    expect(addedViewPlays('x-nothing')).toBe('load')
  })
})

describe('a shape theme the shelf keeps, as an operation names it', () => {
  afterEach(() => setKnown([]))

  const SET = blueprintGrammar.id
  const setTheme = (shapeTheme: string) => () => applyOps(createDocument('Test'), [{ op: 'setSettings', shapeTheme }])

  it('says of one that is offered, and of one that is switched off, what a view is told, with "shape theme" for "view"', () => {
    const shelf = new MemoryShelf()
    shelf.put(blueprintGrammar, 'agent')
    setKnown(shelf.list())
    expect(setTheme(SET)).toThrow('ops[0] (setSettings): The shape theme "Blueprint grammar" is offered and not added yet: the person adds it with the button on its card.')
    shelf.setState(SET, { accepted: true }, 'person')
    shelf.setState(SET, { on: false }, 'person')
    setKnown(shelf.list())
    expect(setTheme(SET)).toThrow(`ops[0] (setSettings): The shape theme "Blueprint grammar" is switched off: set_extension or "superglass extension on ${SET}" switches it on, and so does File, Extensions in the app.`)
  })

  it('has nothing to say of one that is added and on', () => {
    const shelf = new MemoryShelf()
    shelf.put(blueprintGrammar, 'person', { accept: true })
    setKnown(shelf.list())
    expect(keptExtensionRefused(SET, 'icons', 'shape theme')).toBeNull()
  })

  it('says "is not a shape theme" of an id the shelf keeps as another kind, and of one it does not keep, with the pack whose icon set would go by it', () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'agent')
    setKnown(shelf.list())
    for (const folder of ['costs', 'nothing']) {
      expect(setTheme(`x-${folder}`)).toThrow(
        `ops[0] (setSettings): "shapeTheme" "x-${folder}" is not a shape theme. The icon set of a pack "${folder}" would go by this id, and none stands here: the pack is not installed in this workspace, or its icon set was left out ("superglass pack list" says which). Themes: `,
      )
    }
  })
})

describe('what the list says last to an agent that has tools alone', () => {
  const linesOfTheList = async (voice: Voice): Promise<string[]> => (await getExtensions(portOn(new MemoryShelf()), {}, voice)).text.split('\n')

  it('ends, after an empty line, with two lines made from the row of the pack: that no tool makes one and who does, and that the tools make an icon set by itself, then where its steps are', async () => {
    const lines = await linesOfTheList('tool')
    expect(lines.slice(-3)).toEqual([
      '',
      `${PACK_WAY.name}: ${PACK_WAY.about} No tool makes one: an agent that has a terminal does, or the person by hand. An icon set by itself is the kind icons above: these tools make it.`,
      `Its steps are under "${PACK_WAY.page.heading}" in ${PACK_WAY.page.file} of the Superglass skill: read the file where the skill is installed, or ask the app's server: GET /api/skill/${PACK_WAY.page.file}.`,
    ])
  })

  it('says such a pair for each row of the table that the chat does not make, and none for a row that it makes', async () => {
    const said = (await linesOfTheList('tool')).filter((line) => line.includes('No tool makes one'))
    expect(said.map((line) => line.split(':')[0])).toEqual(ways().filter((row) => row.whoMakes !== 'chat').map((row) => row.name))
  })

  it('names a page that is a file of the skill, and a heading that the page has', () => {
    const page = readFileSync(new URL(`../../skills/superglass/${PACK_WAY.page.file}`, import.meta.url), 'utf8')
    expect(page.split('\n')).toContain(`## ${PACK_WAY.page.heading}`)
  })

  it('shows no option that adds or installs in the place of the person', async () => {
    const [what, where] = (await linesOfTheList('tool')).slice(-2)
    expect(`${what}\n${where}`).not.toMatch(/--yes|--accept|install /)
  })

  it('is not said at a terminal, nor after a contract, nor after one extension', async () => {
    const shelf = new MemoryShelf()
    shelf.put(costs, 'person', { accept: true })
    const port = portOn(shelf)
    for (const text of [(await getExtensions(port, {}, 'terminal')).text, (await getExtensions(port, { kind: 'view' }, 'tool')).text, (await getExtensions(port, { id: 'x-costs' }, 'tool')).text]) {
      expect(text).not.toContain('No tool makes one')
      expect(text).not.toContain('/api/skill/')
    }
  })

  it('is why the command that opens the list of what can be added is done by this tool, in the chat too', () => {
    expect(agentWayOf('help.extend')).toEqual({ tool: EXTENSION_TOOLS[0], chat: true })
  })
})

describe('what an agent is told at every start', () => {
  it('is one sentence of 420 characters at most that names the three tools and no kind', () => {
    for (const who of ['person', 'user'] as const) {
      const sentence = EXTENSION_WORDS.standing(who)
      expect(sentence.length).toBeLessThanOrEqual(420)
      expect(sentence.match(/[.!?](\s|$)/g)).toHaveLength(1)
      for (const tool of ['get_extensions', 'try_extension', 'set_extension']) expect(sentence).toContain(tool)
      for (const kind of kinds()) expect(sentence.toLowerCase()).not.toMatch(new RegExp(`\\b${kind.id}s?\\b|\\b${kind.name.toLowerCase()}s?\\b`))
    }
  })

  it('names the four tools in the order they are registered', () => {
    expect([...EXTENSION_TOOLS]).toEqual(['get_extensions', 'try_extension', 'set_extension', 'remove_extension'])
  })
})
