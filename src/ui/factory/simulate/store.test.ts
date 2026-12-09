import { afterEach, describe, expect, it, vi } from 'vitest'

/**
 * The Simulate view's own store (docs/design/ai-factory-spec.md, 10.3, 10.10 and 2.9): how it starts, its four
 * setters, and what this browser remembers of it: the dock's tab, how its table is sorted, and the card's fold.
 */

const KEY = 'superglass.simulate'

// Each test loads the store afresh: on a busy machine the first load takes a while.
vi.setConfig({ testTimeout: 60_000 })

function memoryStorage(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial))
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  }
}

/** A fresh copy of the store, as a page load would make it, over the given storage. */
async function load(storage: unknown) {
  vi.resetModules()
  vi.stubGlobal('localStorage', storage)
  return await import('./store')
}

function kept(storage: ReturnType<typeof memoryStorage>): unknown {
  const text = storage.items.get(KEY)
  return text === undefined ? undefined : JSON.parse(text)
}

/** The store without its setters. */
function values(state: object): Record<string, unknown> {
  return Object.fromEntries(Object.entries(state).filter(([, value]) => typeof value !== 'function'))
}

/** How the view starts in a browser that remembers nothing (10.3: the card in its short form; 10.4: the table of shapes, "Waited" leading). */
const STARTS = { tab: 'shapes', shapes: { sortBy: 'waited', descending: true }, cardFolded: true }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the Simulate store', () => {
  it('starts on the table of shapes, led by what waited, the card in its short form and nothing in hand', async () => {
    const { useSimulate, initialSimulate } = await load(memoryStorage())
    const start = {
      ...STARTS,
      lastWhatIf: {},
      waitsMostRank: 0,
      asked: null,
    }
    expect(values(useSimulate.getState())).toEqual(start)
    expect(initialSimulate()).toEqual(start)
  })

  it('has the four setters, and none of what the first version leaves out', async () => {
    const { useSimulate } = await load(memoryStorage())
    const state = useSimulate.getState() as unknown as Record<string, unknown>
    for (const setter of ['setTab', 'sortShapes', 'foldCard', 'ask']) expect(typeof state[setter]).toBe('function')
    // Nor what served taking a scenario in hand when the view opened, which 2.3 and 10.1 refuse for good, nor the
    // run before an edit: what an edit did is the strip's to say (5.4).
    for (const later of ['dropped', 'range', 'tries', 'editing', 'caption', 'lastMany', 'cameFrom', 'before']) expect(later in state).toBe(false)
  })

  it('opens a tab of the dock, and only one there is', async () => {
    const { useSimulate } = await load(memoryStorage())
    useSimulate.getState().setTab('overTime')
    expect(useSimulate.getState().tab).toBe('overTime')
    useSimulate.getState().setTab('sideBySide' as never)
    expect(useSimulate.getState().tab).toBe('overTime')
    useSimulate.getState().setTab('shapes')
    expect(useSimulate.getState().tab).toBe('shapes')
  })

  it('sorts the Shapes tab by a column, the largest first, and the other way round when asked again', async () => {
    const { useSimulate } = await load(memoryStorage())
    const sort = (by: string) => {
      useSimulate.getState().sortShapes(by)
      return useSimulate.getState().shapes
    }
    expect(sort('waited')).toEqual({ sortBy: 'waited', descending: false })
    expect(sort('waited')).toEqual({ sortBy: 'waited', descending: true })
    expect(sort('cost')).toEqual({ sortBy: 'cost', descending: true })
    expect(sort('cost')).toEqual({ sortBy: 'cost', descending: false })
    expect(sort('name')).toEqual({ sortBy: 'name', descending: true })
    expect(sort('')).toEqual({ sortBy: 'name', descending: true })
  })

  it('opens the card in its short form, and folds it as the person says from then on (10.3)', async () => {
    const { useSimulate } = await load(memoryStorage())
    expect(useSimulate.getState().cardFolded).toBe(true)
    useSimulate.getState().foldCard(false)
    expect(useSimulate.getState().cardFolded).toBe(false)
    useSimulate.getState().foldCard(true)
    expect(useSimulate.getState().cardFolded).toBe(true)
    // "As the view decides" is the short form: the card no longer folds by the height of the stage.
    useSimulate.getState().foldCard(false)
    useSimulate.getState().foldCard(null)
    expect(useSimulate.getState().cardFolded).toBe(true)
  })

  it('asks a place to take the keyboard, and the same place again counts as asked anew', async () => {
    const { useSimulate } = await load(memoryStorage())
    const seen: unknown[] = []
    const stop = useSimulate.subscribe((state, before) => {
      if (state.asked !== before.asked) seen.push(state.asked)
    })
    useSimulate.getState().ask('here')
    useSimulate.getState().ask('here')
    useSimulate.getState().ask('name')
    for (const what of ['results', 'whatIfs', 'compare'] as const) useSimulate.getState().ask(what)
    stop()
    expect(seen).toEqual([
      { what: 'here', tick: 1 },
      { what: 'here', tick: 2 },
      { what: 'name', tick: 3 },
      { what: 'results', tick: 4 },
      { what: 'whatIfs', tick: 5 },
      { what: 'compare', tick: 6 },
    ])
  })

  it('remembers the tab, the sorting and the card\'s fold in this browser, whoever sets them (2.9)', async () => {
    const storage = memoryStorage()
    const { useSimulate } = await load(storage)
    expect(kept(storage)).toBeUndefined()
    useSimulate.getState().setTab('overTime')
    expect(kept(storage)).toEqual({ ...STARTS, tab: 'overTime' })
    useSimulate.getState().sortShapes('cost')
    expect(kept(storage)).toEqual({ ...STARTS, tab: 'overTime', shapes: { sortBy: 'cost', descending: true } })
    useSimulate.setState({ shapes: { sortBy: 'busy', descending: false } })
    expect(kept(storage)).toEqual({ ...STARTS, tab: 'overTime', shapes: { sortBy: 'busy', descending: false } })
    // "More" unfolds the card, and that is the person's from then on.
    useSimulate.getState().foldCard(false)
    expect(kept(storage)).toEqual({ tab: 'overTime', shapes: { sortBy: 'busy', descending: false }, cardFolded: false })

    const again = await load(storage)
    expect(again.useSimulate.getState().tab).toBe('overTime')
    expect(again.useSimulate.getState().shapes).toEqual({ sortBy: 'busy', descending: false })
    expect(again.useSimulate.getState().cardFolded).toBe(false)
    // Folded again, it is the short form in the next session too.
    again.useSimulate.getState().foldCard(true)
    expect((await load(storage)).useSimulate.getState().cardFolded).toBe(true)
  })

  it('keeps the rest for the session only: nothing of it is written to the browser', async () => {
    const storage = memoryStorage()
    const { useSimulate } = await load(storage)
    // What is so already is no change, and neither is anything the browser does not keep.
    useSimulate.getState().foldCard(true)
    useSimulate.getState().setTab('shapes')
    useSimulate.getState().ask('results')
    useSimulate.setState({ lastWhatIf: { s1: 'w1' }, waitsMostRank: 2 })
    expect(kept(storage)).toBeUndefined()

    const again = await load(storage)
    expect(values(again.useSimulate.getState())).toEqual(again.initialSimulate())
    expect(again.useSimulate.getState().lastWhatIf).toEqual({})
    expect(again.useSimulate.getState().asked).toBeNull()
  })

  it('starts as new for anything this build does not know in what the browser kept', async () => {
    const cases: Array<[string, unknown]> = [
      ['not json', STARTS],
      ['null', STARTS],
      ['[1,2]', STARTS],
      // A tab this build does not know reads as the table of shapes; the rest of what was kept stands.
      [JSON.stringify({ tab: 'sideBySide', shapes: { sortBy: 'cost', descending: false } }), { ...STARTS, shapes: { sortBy: 'cost', descending: false } }],
      [JSON.stringify({ tab: 'overTime', shapes: { sortBy: 7, descending: 'yes' } }), { ...STARTS, tab: 'overTime' }],
      [JSON.stringify({ tab: 'shapes', shapes: { sortBy: '', descending: false } }), { ...STARTS, shapes: { sortBy: 'waited', descending: false } }],
      [JSON.stringify({ tab: 'shapes', shapes: { sortBy: 'x'.repeat(41) } }), STARTS],
      // What the first version kept: no fold at all. The card opens in its short form.
      [JSON.stringify({ tab: 'overTime', shapes: { sortBy: 'waited', descending: true } }), { ...STARTS, tab: 'overTime' }],
      [JSON.stringify({ tab: 'shapes', shapes: null, cardFolded: false, cameFrom: 's9' }), { ...STARTS, cardFolded: false }],
      [JSON.stringify({ cardFolded: 'no' }), STARTS],
      [JSON.stringify({ cardFolded: null }), STARTS],
    ]
    for (const [text, expected] of cases) {
      const { useSimulate } = await load(memoryStorage({ [KEY]: text }))
      const state = useSimulate.getState()
      expect({ tab: state.tab, shapes: state.shapes, cardFolded: state.cardFolded }).toEqual(expected)
      // What the browser kept beyond what this build remembers is not taken into the store.
      expect('cameFrom' in state).toBe(false)
    }
  })

  it('works where the browser has no storage, or one that refuses', async () => {
    const none = await load(undefined)
    none.useSimulate.getState().setTab('overTime')
    expect(none.useSimulate.getState().tab).toBe('overTime')
    none.useSimulate.getState().foldCard(false)
    expect(none.useSimulate.getState().cardFolded).toBe(false)

    const refusing = await load({
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('full')
      },
    })
    expect(refusing.useSimulate.getState().tab).toBe('shapes')
    expect(refusing.useSimulate.getState().cardFolded).toBe(true)
    refusing.useSimulate.getState().sortShapes('cost')
    expect(refusing.useSimulate.getState().shapes).toEqual({ sortBy: 'cost', descending: true })
    refusing.useSimulate.getState().foldCard(false)
    expect(refusing.useSimulate.getState().cardFolded).toBe(false)
  })
})
