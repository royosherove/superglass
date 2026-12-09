import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { memoryStorage } from '../../store/testkit'
import { useUI } from '../../store/uiStore'
import { armConcept, armKind } from './arm'
import { forgetRecentConcepts, RECENT_LIMIT, recentConcepts, rememberConcept, withRecent } from './recent'

beforeEach(() => {
  useUI.setState({ tool: 'select', placing: null })
  forgetRecentConcepts()
})

describe('withRecent', () => {
  it('puts the latest pick in front', () => {
    expect(withRecent(['a', 'b'], 'c')).toEqual(['c', 'a', 'b'])
    expect(withRecent([], 'a')).toEqual(['a'])
  })

  it('moves a repeated pick to the front instead of listing it twice', () => {
    expect(withRecent(['a', 'b', 'c'], 'c')).toEqual(['c', 'a', 'b'])
    expect(withRecent(['a', 'b', 'c'], 'a')).toEqual(['a', 'b', 'c'])
  })

  it('keeps the last eight picks', () => {
    expect(RECENT_LIMIT).toBe(8)
    const nine = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].reduce<string[]>((list, id) => withRecent(list, id), [])
    expect(nine).toEqual(['9', '8', '7', '6', '5', '4', '3', '2'])
  })

  it('keeps as many as it is told to', () => {
    expect(withRecent(['a', 'b', 'c'], 'd', 2)).toEqual(['d', 'a'])
    expect(withRecent(['a'], 'b', 0)).toEqual([])
  })

  it('leaves the list it was given alone', () => {
    const list = ['a', 'b']
    withRecent(list, 'c')
    expect(list).toEqual(['a', 'b'])
  })
})

describe('what was picked lately', () => {
  it('starts empty', () => {
    expect(recentConcepts()).toEqual([])
  })

  it('remembers picks, latest first', () => {
    rememberConcept('queue')
    rememberConcept('database')
    rememberConcept('queue')
    expect(recentConcepts()).toEqual(['queue', 'database'])
  })

  it('notes a concept the moment the place tool is armed with it, wherever that came from', () => {
    armConcept('queue')
    expect(recentConcepts()).toEqual(['queue'])
    // not through the library: the command palette or a hotkey arm the tool the same way
    useUI.getState().startPlacing({ concept: 'cache' })
    expect(recentConcepts()).toEqual(['cache', 'queue'])
  })

  it('does not count a plain shape, or putting the tool down', () => {
    armConcept('queue')
    armKind('diamond')
    useUI.getState().setTool('select')
    expect(recentConcepts()).toEqual(['queue'])
  })

  it('never holds more than eight', () => {
    for (let i = 0; i < 12; i++) rememberConcept(`concept-${i}`)
    expect(recentConcepts()).toHaveLength(RECENT_LIMIT)
    expect(recentConcepts()[0]).toBe('concept-11')
    expect(recentConcepts().at(-1)).toBe('concept-4')
  })

  it('forgets everything when asked', () => {
    rememberConcept('queue')
    forgetRecentConcepts()
    expect(recentConcepts()).toEqual([])
  })
})

describe('what the tab keeps of the picks, so that a reload does not lose them', () => {
  /** Under what a tab keeps the list: a tab that is open hangs on this text. */
  const KEY = 'superglass.recentConcepts'

  /** The list as a reload of the tab makes it, over what the tab kept (its text, or nothing). */
  async function reloaded(kept?: string) {
    const storage = memoryStorage(kept === undefined ? {} : { [KEY]: kept })
    vi.resetModules()
    vi.stubGlobal('sessionStorage', storage)
    return { storage, ...(await import('./recent')) }
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('comes back after a reload as it was kept', async () => {
    const { recentConcepts } = await reloaded('["agent","queue"]')
    expect(recentConcepts()).toEqual(['agent', 'queue'])
  })

  it('drops what is not a word', async () => {
    const { recentConcepts } = await reloaded('["agent",7,null,"queue"]')
    expect(recentConcepts()).toEqual(['agent', 'queue'])
  })

  it('takes the first eight where more were kept', async () => {
    const nine = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
    const { recentConcepts } = await reloaded(JSON.stringify(nine))
    expect(recentConcepts()).toEqual(nine.slice(0, RECENT_LIMIT))
  })

  it.each([
    ['an object', '{"0":"agent","length":1}'],
    ['a word', '"agent"'],
    ['broken', '["agent"'],
  ])('starts afresh where what was kept is %s', async (_, kept) => {
    const { recentConcepts } = await reloaded(kept)
    expect(recentConcepts()).toEqual([])
  })

  it('is written at every pick, the latest first', async () => {
    const { storage, rememberConcept } = await reloaded('["agent","queue"]')
    rememberConcept('tool')
    expect(storage.items.get(KEY)).toBe('["tool","agent","queue"]')
  })

  it('is written empty when the picks are forgotten', async () => {
    const { storage, forgetRecentConcepts } = await reloaded('["agent","queue"]')
    forgetRecentConcepts()
    expect(storage.items.get(KEY)).toBe('[]')
  })
})
