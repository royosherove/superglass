// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TECH } from '../name.mjs'
import { useKeeping } from '../persistence/status'
import { useDoc } from '../store/docStore'
import { storedElsewhere } from '../store/doorTestkit'
import { useUI } from '../store/uiStore'
import { FROM_KEY, goBack, goToTutorial, hearNewTab, holdsNothingOfAPersons, runsWhere, sayOpened, tutorialAddress, wayBack } from './address'
import { TUTORIALS_KEY } from './progress'
import { fillRunning } from './running'

/*
 * Where a tutorial runs: here in a practice session; in this tab only where the tab holds nothing of a
 * person's; in every other tab, in a tab of its own. Where it cannot be told, the tab is a person's.
 */

/** The traces' own store, where this build has one: found by its place, as the file under test finds it. */
const useTraces = Object.values(import.meta.glob<{ useTraces?: { setState: (state: { inHand: unknown }) => void } }>('../ui/factory/traces/store.ts', { eager: true }))[0]?.useTraces

const session = vi.hoisted(() => ({ practice: false }))
vi.mock('../persistence/practice', () => ({ practiceAsked: () => null, inPractice: () => session.practice, putPractice: () => false }))

/** While a row says so, the door knows a key by other letters than the key is declared with. */
const door = vi.hoisted(() => ({ elsewhere: false }))
vi.mock('../store/browserMemory', async (original) =>
  (await import('../store/doorTestkit')).doorHearingElsewhere(await original<typeof import('../store/browserMemory')>(), () => door.elsewhere),
)

/** What a key of the app begins with as it is declared, and under the first other word that is read. */
const WRITTEN = TECH.browserPrefix.written
const OTHER = TECH.browserPrefix.read.find((prefix) => prefix !== WRITTEN) ?? WRITTEN

const firstRun = (): void => {
  useKeeping.setState({ firstRunSample: 'agent-platform-2027', nothingToBringBack: true, browserCopy: 'kept', restored: false, fileName: null })
  useDoc.setState({ past: [], future: [], dirty: false })
}

beforeEach(() => {
  session.practice = false
  window.history.replaceState(null, '', '/')
  window.localStorage.clear()
  window.sessionStorage.clear()
  useTraces?.setState({ inHand: null })
  useUI.setState({ toasts: [] })
  firstRun()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  door.elsewhere = false
})

describe('whether a tab holds nothing of a person\'s', () => {
  it('holds nothing on the first-run example and on an example from a link, with nothing changed', () => {
    expect(holdsNothingOfAPersons()).toBe(true)
    useKeeping.setState({ firstRunSample: null, nothingToBringBack: false, browserCopy: 'example' })
    expect(holdsNothingOfAPersons()).toBe(true)
    expect(runsWhere()).toBe('thisTab')
  })

  it('holds nothing on the blank diagram of a first run where the example could not be had', () => {
    useKeeping.setState({ firstRunSample: null })
    expect(holdsNothingOfAPersons()).toBe(true)
  })

  it('is a person\'s with a diagram of their own, a change, an undo or a redo step, a file, a workspace diagram or a recorded run in hand', () => {
    const { doc } = useDoc.getState()
    const cases: Array<[string, () => void]> = [
      ['a diagram this browser kept', () => useKeeping.setState({ firstRunSample: null, nothingToBringBack: false, browserCopy: 'kept', restored: true })],
      ['a diagram opened since', () => useKeeping.setState({ firstRunSample: null, nothingToBringBack: false, browserCopy: 'kept' })],
      ['an undo step', () => useDoc.setState({ past: [doc] })],
      ['a redo step', () => useDoc.setState({ future: [doc] })],
      ['an unsaved change', () => useDoc.setState({ dirty: true })],
      ['a file', () => useKeeping.setState({ fileName: 'Mine.superglass.json' })],
      ['a workspace diagram', () => window.history.replaceState(null, '', '/?doc=abc')],
    ]
    if (useTraces) cases.push(['a recorded run in hand', () => useTraces.setState({ inHand: {} })])
    for (const [name, make] of cases) {
      firstRun()
      window.history.replaceState(null, '', '/')
      useTraces?.setState({ inHand: null })
      make()
      expect(holdsNothingOfAPersons(), name).toBe(false)
      expect(runsWhere(), name).toBe('newTab')
    }
  })

  it('runs here in a practice session, whatever else is so', () => {
    session.practice = true
    useKeeping.setState({ firstRunSample: null, nothingToBringBack: false, browserCopy: 'kept', restored: true })
    expect(runsWhere()).toBe('here')
  })
})

describe('the address of a tutorial', () => {
  it('says the tutorial, a task that is not the first, and nothing else', () => {
    window.history.replaceState(null, '', '/app/?sample=tiny&theme=light#x')
    expect(tutorialAddress('firstSteps')).toBe(`${window.location.origin}/app/?tutorial=firstSteps`)
    expect(tutorialAddress('firstSteps', 1)).toBe(`${window.location.origin}/app/?tutorial=firstSteps`)
    expect(tutorialAddress('firstSteps', 7)).toBe(`${window.location.origin}/app/?tutorial=firstSteps&task=7`)
  })
})

describe('going to a tutorial', () => {
  it('starts it here in a practice session, the address replaced without a load', () => {
    session.practice = true
    const started: Array<[string, number | undefined]> = []
    const back = fillRunning({ startHere: (id, task) => (started.push([id, task]), true) })
    expect(goToTutorial('firstSteps')).toBe('here')
    expect(started).toEqual([['firstSteps', undefined]])
    expect(window.location.search).toBe('?tutorial=firstSteps')
    expect(wayBack()).toBeNull()
    back()
  })

  it('opens no tab where nobody pressed anything, and says so to its caller: a person\'s tab is left as it is', () => {
    useKeeping.setState({ firstRunSample: null, nothingToBringBack: false, browserCopy: 'kept', restored: true })
    const before = useDoc.getState()
    expect(goToTutorial('firstSteps')).toBeNull()
    expect(useDoc.getState()).toBe(before)
    expect(window.location.search).toBe('')
    expect(wayBack()).toBeNull()
    expect(document.querySelector('a[target="_blank"]')).toBeNull()
  })

  it('has no way back in a tab of a tutorial\'s own', () => {
    expect(wayBack()).toBeNull()
    expect(goBack()).toBe(false)
    window.sessionStorage.setItem(FROM_KEY, 'http://localhost/')
    expect(wayBack()).toBe('http://localhost/')
  })
})

describe('hearing the new tab', () => {
  it('says that a tutorial opened beside only once the new tab notes it, and once', () => {
    hearNewTab('firstSteps', 'First steps')
    expect(useUI.getState().toasts).toHaveLength(0)
    // Another tutorial's note, and another key, are not it.
    window.dispatchEvent(new StorageEvent('storage', { key: 'superglass.tutorials', newValue: JSON.stringify({ v: 1, done: [], left: { drawing: 1 }, last: 'drawing' }) }))
    window.dispatchEvent(new StorageEvent('storage', { key: 'superglass.theme', newValue: 'light' }))
    expect(useUI.getState().toasts).toHaveLength(0)
    window.dispatchEvent(new StorageEvent('storage', { key: 'superglass.tutorials', newValue: JSON.stringify({ v: 1, done: [], left: { firstSteps: 1 }, last: 'firstSteps' }) }))
    expect(useUI.getState().toasts.map((toast) => toast.message)).toEqual(['“First steps” opened in a new browser tab. This drawing is as you left it.'])
    useUI.setState({ toasts: [] })
    window.dispatchEvent(new StorageEvent('storage', { key: 'superglass.tutorials', newValue: JSON.stringify({ v: 1, done: [], left: { firstSteps: 2 }, last: 'firstSteps' }) }))
    expect(useUI.getState().toasts).toHaveLength(0)
  })

  it('a listener hears a key by the door\'s answer, not by its letters', () => {
    door.elsewhere = true
    hearNewTab('firstSteps', 'First steps')
    const note = { newValue: JSON.stringify({ v: 1, done: [], left: { firstSteps: 1 }, last: 'firstSteps' }) }
    // The letters that the key is declared with are nobody's to a door that knows it by others.
    window.dispatchEvent(new StorageEvent('storage', { key: TUTORIALS_KEY, ...note }))
    expect(useUI.getState().toasts).toHaveLength(0)
    window.dispatchEvent(new StorageEvent('storage', { key: storedElsewhere(TUTORIALS_KEY), ...note }))
    expect(useUI.getState().toasts).toHaveLength(1)
  })

  it('the tab that listens and the tab that speaks open one channel, named by the word in use: the prefix of that word and the channel\'s own part', () => {
    // The browser keeps its tutorials' note under the word that is not written, and holds no other key.
    window.localStorage.setItem(`${OTHER}${TUTORIALS_KEY.slice(WRITTEN.length)}`, '{}')
    const opened: string[] = []
    /** A channel as far as the two tabs ask it: it notes the name that it is opened with. */
    class StandInChannel {
      constructor(name: string) {
        opened.push(name)
      }
      postMessage = (): void => undefined
      close = (): void => undefined
    }
    vi.stubGlobal('BroadcastChannel', StandInChannel)

    hearNewTab('firstSteps', 'First steps')
    sayOpened('firstSteps')
    expect(opened).toEqual([`${OTHER}tutorial.opened`, `${OTHER}tutorial.opened`])
  })
})
