// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startShell } from '../../store/shellChoice'
import { chooseTypedLetters, resetTypedLetters } from '../../store/typedLetters'
import { FACTORY_VIEWS, useUI } from '../../store/uiStore'
import { doc } from '../../commands/defs/testkit'
import { arrowsMoveViewHere, BASIC_PLACE, classicBarsHere, escCloses, escLetGo, forgetClassicBars, layEscDoor, layRewording, letterDoesHere, nameLeads, nameLeadsHere, placeFacts, placeNow, placeOf, roundLandsOnPlayHere, saidInUse, setClassicBars } from './leanPlace'
import type { LetGo, LetterDoes, Place } from './leanPlace'

/* Where a person is in the simple UI (UI-v2): asked of the interface's store at the instant it is asked. */

afterEach(() => {
  useUI.setState({ appMode: 'factory', factoryView: 'build' })
  layEscDoor(null)
})

describe('the open place of the simple UI', () => {
  it('is the open view while the interface is AI factory, a view that was added among them, and Basic in the plain interface, whatever view stands open under it', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'observe' })
    expect(placeNow()).toBe('observe')
    useUI.setState({ factoryView: 'x-costs' })
    expect(placeNow()).toBe('x-costs')
    useUI.setState({ appMode: 'basic' })
    expect([placeNow(), BASIC_PLACE]).toEqual(['basic', 'basic'])
    expect(placeOf({ appMode: 'factory', factoryView: 'build' })).toBe('build')
  })
})

describe('the door of the simple UI’s words, for a sentence that is read outside its two lines', () => {
  const CLASSIC = 'Opens the Agent tab, ready to type. Again for Design'
  const reworded = (sentence: string): string => sentence.replace('the Agent tab', 'the chat')

  afterEach(() => {
    layRewording(null)
    startShell('full')
  })

  it('answers the sentence as it is written while the classic UI is in use, also where a rewording is laid, and in the simple UI until the folder has laid one; then it answers the simple UI’s words; a second line that is not there stays away', () => {
    expect(saidInUse(CLASSIC)).toBe(CLASSIC)
    startShell('lean')
    expect(saidInUse(CLASSIC)).toBe(CLASSIC)
    layRewording(reworded)
    expect(saidInUse(CLASSIC)).toBe('Opens the chat, ready to type. Again for Design')
    expect(saidInUse(undefined)).toBeUndefined()
    startShell('full')
    expect(saidInUse(CLASSIC)).toBe(CLASSIC)
    expect(saidInUse(undefined)).toBeUndefined()
  })
})

describe('Escape’s door of the simple UI', () => {
  it('with no door laid, asked, answers that nothing was closed, and what a press let go is told to nobody (a guard)', () => {
    expect(escCloses()).toBeNull()
    expect(() => escLetGo('tool', doc())).not.toThrow()
  })

  it('with a door laid has the folder close its next thing and answers what that was; hands it what a press let go with the document as it stood; and with the door taken away answers nothing again', () => {
    const told: Array<[LetGo, boolean]> = []
    const before = doc()
    const closes = ['panel', 'page', null] as const
    let asked = 0
    layEscDoor({ closeNext: () => closes[asked++], letGo: (what, was) => void told.push([what, was === before]) })
    expect([escCloses(), escCloses(), escCloses()]).toEqual(['panel', 'page', null])
    escLetGo('out', before)
    expect(told).toEqual([['out', true]])
    layEscDoor(null)
    expect([escCloses(), asked]).toEqual([null, 3])
  })
})

describe('the classic bars of the simple UI, by place', () => {
  const KEY = 'superglass.lean.bars'
  /** How often the browser was asked for the key, or told it, by a spy's calls. */
  const ofKey = (calls: unknown[][]): number => calls.filter(([key]) => key === KEY).length

  beforeEach(() => {
    localStorage.clear()
    startShell('lean')
  })

  afterEach(() => {
    vi.restoreAllMocks()
    forgetClassicBars()
    startShell(null)
    localStorage.clear()
  })

  it('keeps “Advanced bars here” for each place apart: on in Build it is off in Story and in Basic, and the browser’s object holds Build alone; off again, Build is out of it; a page that starts reads what was kept when it is first asked, once, and takes nothing but “on”', async () => {
    setClassicBars('build', true)
    expect([classicBarsHere('build'), classicBarsHere('story'), classicBarsHere(BASIC_PLACE)]).toEqual([true, false, false])
    expect(localStorage.getItem(KEY)).toBe('{"build":true}')
    // With no place named it answers for the open one.
    useUI.setState({ appMode: 'factory', factoryView: 'story' })
    expect(classicBarsHere()).toBe(false)
    useUI.setState({ factoryView: 'build' })
    expect(classicBarsHere()).toBe(true)
    setClassicBars('x-costs', true)
    setClassicBars('build', false)
    expect([classicBarsHere('build'), localStorage.getItem(KEY)]).toEqual([false, '{"x-costs":true}'])

    // A page that starts in the simple UI: the files anew, over what the browser keeps.
    localStorage.setItem(KEY, '{"build":true,"observe":"yes","story":false}')
    const read = vi.spyOn(Storage.prototype, 'getItem')
    vi.resetModules()
    const choice = await import('../../store/shellChoice')
    const fresh = await import('./leanPlace')
    choice.startShell('lean')
    expect(ofKey(read.mock.calls)).toBe(0)
    expect([fresh.classicBarsHere('build'), fresh.classicBarsHere('observe'), fresh.classicBarsHere('story')]).toEqual([true, false, false])
    expect(ofKey(read.mock.calls)).toBe(1)
  })

  it('reads nothing as the file loads; and while the classic UI is in use it answers “off”, reads nothing and writes nothing (a guard)', async () => {
    localStorage.setItem(KEY, '{"build":true}')
    const [read, write] = [vi.spyOn(Storage.prototype, 'getItem'), vi.spyOn(Storage.prototype, 'setItem')]
    vi.resetModules()
    const fresh = await import('./leanPlace')
    expect(fresh.classicBarsHere('build')).toBe(false)
    fresh.setClassicBars('story', true)
    fresh.forgetClassicBars()
    expect([ofKey(read.mock.calls), ofKey(write.mock.calls)]).toEqual([0, 0])
  })

  it('forgets every place’s classic bars at once, and the browser’s object is empty; with none kept, forgetting writes nothing', () => {
    const write = vi.spyOn(Storage.prototype, 'setItem')
    forgetClassicBars()
    expect(ofKey(write.mock.calls)).toBe(0)
    setClassicBars('build', true)
    setClassicBars('observe', true)
    forgetClassicBars()
    expect([classicBarsHere('build'), classicBarsHere('observe'), localStorage.getItem(KEY)]).toEqual([false, false, '{}'])
  })
})

describe('where Enter and a double press open a name in place', () => {
  const selects = (nodeIds: string[], edgeIds: string[] = []): void => useUI.setState({ selection: { nodeIds, edgeIds } })
  /** The places where the name leads now, asked of each view of the app's own list and of the plain interface. */
  function leadsIn(): string[] {
    const places: string[] = []
    for (const factoryView of FACTORY_VIEWS) {
      useUI.setState({ appMode: 'factory', factoryView })
      if (nameLeads()) places.push(factoryView)
    }
    useUI.setState({ appMode: 'basic' })
    if (nameLeads()) places.push(BASIC_PLACE)
    return places
  }

  afterEach(() => {
    startShell('full')
    selects([])
    vi.restoreAllMocks()
  })

  it('the name leads in the simple UI, in Build and on a plain diagram, with one thing selected; not in the six other places, not with several things or none, not in the classic UI', () => {
    startShell('lean')
    expect(FACTORY_VIEWS).toHaveLength(7)
    selects(['a'])
    expect(leadsIn(), 'one shape').toEqual(['build', BASIC_PLACE])
    selects([], ['ab'])
    expect(leadsIn(), 'one connector').toEqual(['build', BASIC_PLACE])
    const notOne: Array<[string[], string[]]> = [[[], []], [['a', 'b'], []], [[], ['ab', 'bc']], [['a'], ['ab']]]
    for (const [nodeIds, edgeIds] of notOne) {
      selects(nodeIds, edgeIds)
      expect(leadsIn(), `${nodeIds.length} shapes and ${edgeIds.length} connectors`).toEqual([])
    }
    startShell('full')
    selects(['a'])
    expect(leadsIn(), 'the classic UI').toEqual([])
  })

  it('names lead in a place whatever is selected there: in the simple UI in Build and on a plain diagram, with nothing selected and with several things; in none of the six other places, and nowhere in the classic UI', () => {
    const here = (): string[] => {
      const places: string[] = FACTORY_VIEWS.filter((factoryView) => {
        useUI.setState({ appMode: 'factory', factoryView })
        return nameLeadsHere()
      })
      useUI.setState({ appMode: 'basic' })
      return nameLeadsHere() ? [...places, BASIC_PLACE] : places
    }
    startShell('lean')
    expect(here(), 'nothing selected').toEqual(['build', BASIC_PLACE])
    selects(['a', 'b'], ['ab'])
    expect(here(), 'several things selected').toEqual(['build', BASIC_PLACE])
    startShell('full')
    expect(here(), 'the classic UI').toEqual([])
  })

  it('in the classic UI it answers no before the interface’s store is read (a guard)', () => {
    selects(['a'])
    const read = vi.spyOn(useUI, 'getState')
    expect([nameLeads(), read.mock.calls.length]).toEqual([false, 0])
  })
})

describe('what a place is for the keys', () => {
  const selects = (nodeIds: string[], edgeIds: string[] = []): void => useUI.setState({ selection: { nodeIds, edgeIds } })
  /** A view that was added while the app ran. */
  const ADDED = 'x-costs'
  /** Every view: those of the app's own list and the added one. */
  const VIEWS: ReadonlyArray<Exclude<Place, typeof BASIC_PLACE>> = [...FACTORY_VIEWS, ADDED]
  /** The places where `asked` says yes now, asked in each view of the app's own list, in an added view and in the plain interface. */
  function placesWhere(asked: () => boolean): string[] {
    const places: string[] = VIEWS.filter((factoryView) => {
      useUI.setState({ appMode: 'factory', factoryView })
      return asked()
    })
    useUI.setState({ appMode: 'basic' })
    return asked() ? [...places, BASIC_PLACE] : places
  }
  const arrowsMoveViewIn = (): string[] => placesWhere(arrowsMoveViewHere)

  afterEach(() => {
    startShell('full')
    selects([])
    vi.restoreAllMocks()
  })

  it('has one row a place: names lead in Build and on a plain diagram, the arrow keys move the view in Observe, Story, Simulate, Bottleneck, Movie and a view that was added, and Phases is neither', () => {
    const places: Place[] = [...FACTORY_VIEWS, BASIC_PLACE, ADDED]
    const facts = places.map((place) => [place, placeFacts(place).namesLead, placeFacts(place).arrowsMoveView])
    expect(facts).toEqual([
      ['build', true, false],
      ['story', false, true],
      ['simulate', false, true],
      ['observe', false, true],
      ['bottleneck', false, true],
      ['movie', false, true],
      ['phases', false, false],
      [BASIC_PLACE, true, false],
      [ADDED, false, true],
    ])
  })

  it('the arrow keys move the view in the simple UI in the five places where a run is watched and in an added view, whatever is selected; not in Build, on a plain diagram or in Phases, and nowhere in the classic UI', () => {
    const WATCHED = ['story', 'simulate', 'observe', 'bottleneck', 'movie', ADDED]
    startShell('lean')
    expect(arrowsMoveViewIn(), 'nothing selected').toEqual(WATCHED)
    selects(['a', 'b'], ['ab'])
    expect(arrowsMoveViewIn(), 'several things selected').toEqual(WATCHED)
    startShell('full')
    expect(arrowsMoveViewIn(), 'the classic UI').toEqual([])
  })

  it('in the classic UI it answers no before the interface’s store is read (a guard)', () => {
    useUI.setState({ appMode: 'factory', factoryView: 'observe' })
    selects(['a'])
    const read = vi.spyOn(useUI, 'getState')
    expect([arrowsMoveViewHere(), read.mock.calls.length]).toEqual([false, 0])
  })

  it('the key that goes round the parts of the window lands on the control that plays the run in the simple UI in the same five places and in an added view, whatever is selected; not in Build, on a plain diagram or in Phases, and nowhere in the classic UI, where the store is not read', () => {
    const places: Place[] = [...FACTORY_VIEWS, BASIC_PLACE, ADDED]
    expect(places.filter((place) => placeFacts(place).roundLandsOnPlay), 'the column of the table').toEqual(['story', 'simulate', 'observe', 'bottleneck', 'movie', ADDED])
    const WATCHED = ['story', 'simulate', 'observe', 'bottleneck', 'movie', ADDED]
    startShell('lean')
    expect(placesWhere(roundLandsOnPlayHere), 'nothing selected').toEqual(WATCHED)
    selects(['a'])
    expect(placesWhere(roundLandsOnPlayHere), 'a shape selected').toEqual(WATCHED)
    startShell('full')
    expect(placesWhere(roundLandsOnPlayHere), 'the classic UI').toEqual([])
    useUI.setState({ appMode: 'factory', factoryView: 'observe' })
    const read = vi.spyOn(useUI, 'getState')
    expect([roundLandsOnPlayHere(), read.mock.calls.length]).toEqual([false, 0])
  })
})

describe('what a typed letter does in the open place', () => {
  const KEY = 'superglass.lean.letters'
  /** How often the browser was asked for the choice, by a spy's calls. */
  const readsOf = (calls: unknown[][]): number => calls.filter(([key]) => key === KEY).length

  /** What stands at the head of each column of the table: the interface, a person's choice, and whether single-key shortcuts are on. */
  const COLUMNS = [
    ['lean', 'shape', true],
    ['lean', 'shape', false],
    ['lean', 'find', true],
    ['lean', 'find', false],
    ['lean', 'shortcuts', true],
    ['lean', 'shortcuts', false],
    ['full', 'shape', true],
    ['full', 'shape', false],
    ['full', 'find', true],
    ['full', 'find', false],
    ['full', 'shortcuts', true],
    ['full', 'shortcuts', false],
  ] as const
  /** What a letter does under each column, in a place where nothing else is said of it. */
  const ROW: readonly LetterDoes[] = ['name', 'nothing', 'find', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing']
  /** The whole table, written out: what a letter does in each of the eight places, under each column. */
  const TABLE: ReadonlyArray<readonly [place: Place, does: readonly LetterDoes[]]> = [
    ['build', ['name', 'nothing', 'find', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing']],
    ['story', ['name', 'nothing', 'find', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing']],
    ['simulate', ['name', 'nothing', 'find', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing']],
    ['observe', ['name', 'nothing', 'find', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing']],
    ['bottleneck', ['name', 'nothing', 'find', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing']],
    ['movie', ['name', 'nothing', 'find', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing']],
    ['phases', ['name', 'nothing', 'find', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing']],
    [BASIC_PLACE, ['name', 'nothing', 'find', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing', 'shortcut', 'nothing']],
  ]
  const PLACES = TABLE.map(([place]) => place)

  /** The interface's store as it stands in a place. */
  const standsIn = (place: Place) => (place === BASIC_PLACE ? { appMode: 'basic' as const } : { appMode: 'factory' as const, factoryView: place })

  /** Lays the interface and the choice: the choice by its writer, and in the classic UI, where the writer writes nothing, by the word in the browser. */
  function lay(shell: 'lean' | 'full', letters: 'shape' | 'find' | 'shortcuts'): void {
    startShell('lean')
    if (shell === 'lean') return chooseTypedLetters(letters)
    resetTypedLetters()
    startShell('full')
    if (letters !== 'shape') localStorage.setItem(KEY, letters)
  }

  /** The files anew, as a page that starts in the simple UI (`lean`) or the classic one (`full`) over what the browser keeps: nothing is asked yet. */
  async function pageIn(shell: 'lean' | 'full') {
    vi.resetModules()
    const choice = await import('../../store/shellChoice')
    const store = await import('../../store/uiStore')
    const fresh = await import('./leanPlace')
    choice.startShell(shell)
    return { useUI: store.useUI, asks: fresh.letterDoesHere, does: (place: Place, singleKeys: boolean): LetterDoes => (store.useUI.setState(standsIn(place)), fresh.letterDoesHere(singleKeys)) }
  }

  beforeEach(() => localStorage.clear())

  afterEach(() => {
    vi.restoreAllMocks()
    startShell('lean')
    resetTypedLetters()
    startShell('full')
    localStorage.clear()
  })

  it('answers each of the 96 cells of two interfaces, eight places, three choices and the switch on and off as the table is written: the name of a shape to add in 8, the finding of one in 8, its shortcut in 32, nothing in 48', () => {
    expect(PLACES).toEqual([...FACTORY_VIEWS, BASIC_PLACE])
    const cells = { name: 0, find: 0, shortcut: 0, nothing: 0 }
    COLUMNS.forEach(([shell, letters, singleKeys], column) => {
      lay(shell, letters)
      for (const [place, does] of TABLE) {
        useUI.setState(standsIn(place))
        const answer = letterDoesHere(singleKeys)
        expect(answer, `${place}: ${shell}, ${letters}, the switch ${singleKeys ? 'on' : 'off'}`).toBe(does[column])
        cells[answer] += 1
      }
    })
    expect(TABLE.map(([, does]) => does)).toEqual(Array(8).fill(ROW))
    expect(cells).toEqual({ name: 8, find: 8, shortcut: 32, nothing: 48 })
  })

  it('in a place that was added a letter starts the name of a shape in the simple UI at the choice of names with the switch on, and finds one at the choice of finding, as in the eight places; at the choice of shortcuts and in the classic UI it runs its shortcut, and with the switch off it does nothing', () => {
    const answers = COLUMNS.map(([shell, letters, singleKeys]) => {
      lay(shell, letters)
      useUI.setState(standsIn('x-costs'))
      return letterDoesHere(singleKeys)
    })
    expect(answers).toEqual(ROW)
  })

  it('a browser that keeps `on` for single-key shortcuts and nothing else answers in every interface and place as a browser that keeps nothing', async () => {
    const everywhere = async (): Promise<LetterDoes[][]> => {
      const answers: LetterDoes[][] = []
      for (const shell of ['lean', 'full'] as const) {
        const page = await pageIn(shell)
        for (const singleKeys of [true, false]) answers.push(PLACES.map((place) => page.does(place, singleKeys)))
      }
      return answers
    }
    const keepsNothing = await everywhere()
    expect(keepsNothing).toEqual([0, 1, 6, 7].map((column) => TABLE.map(([, does]) => does[column])))
    localStorage.setItem('superglass.singleKeys', 'on')
    expect(await everywhere()).toEqual(keepsNothing)
  })

  it('with the switch off, and in the classic UI, it answers before the interface’s store is read and before the browser is read (a guard)', async () => {
    localStorage.setItem(KEY, 'shortcuts')
    const browser = vi.spyOn(Storage.prototype, 'getItem')
    for (const [shell, singleKeys, answer] of [['lean', false, 'nothing'], ['full', true, 'shortcut'], ['full', false, 'nothing']] as const) {
      const page = await pageIn(shell)
      page.useUI.setState(standsIn('build'))
      const store = vi.spyOn(page.useUI, 'getState')
      expect([page.asks(singleKeys), store.mock.calls.length, readsOf(browser.mock.calls)], `${shell}, the switch ${singleKeys ? 'on' : 'off'}`).toEqual([answer, 0, 0])
    }
  })

  it('in the simple UI too it answers without reading the interface’s store, at each choice (a guard)', async () => {
    for (const [letters, answer] of [['shape', 'name'], ['find', 'find'], ['shortcuts', 'shortcut']] as const) {
      localStorage.clear()
      if (letters !== 'shape') localStorage.setItem(KEY, letters)
      const page = await pageIn('lean')
      page.useUI.setState(standsIn('observe'))
      const store = vi.spyOn(page.useUI, 'getState')
      expect([page.asks(true), store.mock.calls.length], letters).toEqual([answer, 0])
    }
  })

  it('in the simple UI the choice is read when a letter is first asked about with the switch on, in whichever place, once', async () => {
    localStorage.setItem(KEY, 'shortcuts')
    for (const first of [...PLACES, 'x-costs'] as Place[]) {
      const page = await pageIn('lean')
      const browser = vi.spyOn(Storage.prototype, 'getItem')
      expect([page.does(first, false), readsOf(browser.mock.calls)], first).toEqual(['nothing', 0])
      expect([page.does(first, true), readsOf(browser.mock.calls)], first).toEqual(['shortcut', 1])
      expect([PLACES.map((place) => page.does(place, true)), readsOf(browser.mock.calls)], first).toEqual([Array(8).fill('shortcut'), 1])
      browser.mockRestore()
    }
  })
})
