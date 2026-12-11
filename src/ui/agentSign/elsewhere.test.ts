import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { ASK_AGAIN_MS, MOST_ASKED, namesAsker, nameShown, openWay, runOfElsewhere, runsElsewhere, waysThere, whereSaid, workSaid } from './elsewhere'
import type { Elsewhere } from './elsewhere'
import type { Told } from './news'
import { HEARD_ELSEWHERE, HIDE_WAY, OPEN_DIAGRAM, SHOW_WAY } from './words'

/*
 * The runs of agents about diagrams that are not on the stage, as the sign reads them: from the news of who is
 * at work and the page's list of the workspace's diagrams. The workspace is a stand-in: no request is made.
 */

const opens = vi.hoisted(() => ({ open: vi.fn<(id: string) => Promise<boolean | null>>(), read: vi.fn(async () => null) }))
vi.mock('../../remote/openDiagram', () => ({ openDiagramOfWorkspace: opens.open }))
vi.mock('../linkedDiagram/workspaceNames', async (original) => ({ ...(await original<typeof import('../linkedDiagram/workspaceNames')>()), readWorkspaceNames: opens.read }))

const NOW = 1_700_000_000_000
const told = (chat: string, diagram: string, ago: number): Told => ({ chat, diagram, from: 'command', began: NOW - ago })
const NAMES = new Map([
  ['shop', 'shop architecture'],
  ['bills', 'billing'],
])
const there = (name: string | null, key = 'c1@1', diagram = 'shop'): Elsewhere => ({ key, began: NOW, diagram, name })

beforeEach(() => {
  opens.open.mockReset()
  opens.read.mockClear()
  useWorkspaceNames.setState({ names: undefined })
})

describe('the name of a diagram on the sign of an agent at work', () => {
  it('names the diagram in 40 units at the most, in letters alone', () => {
    expect(nameShown('shop architecture')).toBe('shop architecture')
    expect(nameShown('a'.repeat(40))).toBe('a'.repeat(40))
    expect(nameShown('a'.repeat(41))).toBe(`${'a'.repeat(39)}…`)
    expect(nameShown('x'.repeat(10_000))).toBe(`${'x'.repeat(39)}…`)
    // Markup stays the letters that it is; a mark that turns the order of a line is written by its number.
    expect(nameShown('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>')
    const turned = nameShown(`shop${String.fromCodePoint(0x202e)}gpj.exe`)
    expect([turned?.includes(String.fromCodePoint(0x202e)), turned?.startsWith('shop'), /202e/i.test(turned ?? '')]).toEqual([false, true, true])
    const unseen = nameShown(String.fromCodePoint(0x200b).repeat(50)) ?? ''
    expect([unseen.length <= 40, unseen.includes(String.fromCodePoint(0x200b))]).toEqual([true, false])
  })

  it('writes every run of white space as one blank, leaves no half of a pair at the cut, and cannot close its own curly marks', () => {
    expect(nameShown('  shop \n\t architecture  ')).toBe('shop architecture')
    const cut = nameShown(`${'a'.repeat(38)}${String.fromCodePoint(0x1f600)}bbb`) ?? ''
    expect([cut, cut.length]).toEqual([`${'a'.repeat(38)}…`, 39])
    expect(nameShown('the “new” shop')).toBe('the ‘new’ shop')
  })

  it('a name that is not there, or is white space alone, is no name', () => {
    expect([nameShown(undefined), nameShown(''), nameShown(' \n ')]).toEqual([null, null, null])
  })
})

describe('the runs of agents about other diagrams that the sign reads', () => {
  it('a run about a diagram that is not on the stage is a run elsewhere, named by the workspace’s list, the one that began first first', () => {
    const news = [told('c1', 'flow', 100), told('c2', 'bills', 200), told('describe-1', 'shop', 900)]
    expect(runsElsewhere(news, 'flow', NAMES)).toEqual([
      { key: `describe-1@${NOW - 900}`, began: NOW - 900, diagram: 'shop', name: 'shop architecture' },
      { key: `c2@${NOW - 200}`, began: NOW - 200, diagram: 'bills', name: 'billing' },
    ])
  })

  it('on a tab that is linked to no workspace diagram every run is elsewhere', () => {
    expect(runsElsewhere([told('c1', 'flow', 100), told('c2', 'bills', 200)], null, NAMES).map((run) => run.diagram)).toEqual(['bills', 'flow'])
  })

  it('a run whose diagram has no name yet, or was deleted, says Agent at work in another diagram and offers no way there', () => {
    for (const names of [undefined, null, new Map<string, string>()]) {
      const runs = runsElsewhere([told('describe-1', 'shop', 900)], 'flow', names)
      expect([runs.map((run) => run.name), workSaid(false, runs), waysThere(false, runs)]).toEqual([[null], 'Agent at work in another diagram', []])
    }
  })

  it('stands on the sign as a run at work that the server told of, with no chat to hear', () => {
    expect(runOfElsewhere(there('shop architecture'))).toEqual({ key: 'c1@1', began: NOW, state: 'working', told: true, elsewhere: true })
  })
})

describe('what the sign says of agents at work in other diagrams', () => {
  it('says Agent at work in the diagram’s name for one run elsewhere', () => {
    expect(workSaid(false, [there('shop architecture')])).toBe('Agent at work in “shop architecture”')
  })

  it('says 2 agents at work in other diagrams for two', () => {
    expect(workSaid(false, [there('shop architecture'), there('billing', 'c2@1', 'bills')])).toBe('2 agents at work in other diagrams')
    expect(workSaid(false, [there('a'), there(null, 'c2@1', 'b'), there('c', 'c3@1', 'c')])).toBe('3 agents at work in other diagrams')
  })

  it('a run here and a run elsewhere are 2 agents at work, the one here first', () => {
    expect(workSaid(true, [there('shop architecture')])).toBe('2 agents at work')
    expect(workSaid(true, [])).toBe('Agent at work')
  })

  it('no sentence for a screen reader holds a number or a name, and the tips say what the press shows', () => {
    expect(HEARD_ELSEWHERE).toEqual({ one: 'An agent is at work in another diagram.', several: 'Agents are at work in other diagrams.' })
    expect([SHOW_WAY, HIDE_WAY]).toEqual(['Show how to get there', 'Hide how to get there'])
  })
})

describe('the way to a diagram in which an agent works', () => {
  it('one run elsewhere has the one button Open the diagram', () => {
    expect([OPEN_DIAGRAM, waysThere(false, [there('shop architecture')])]).toEqual(['Open the diagram', [{ diagram: 'shop', says: 'Open the diagram' }]])
  })

  it('with several runs each diagram that has a name has one button that names it, four at the most', () => {
    const runs = [there('shop architecture'), there('billing', 'c2@1', 'bills'), there('billing', 'c3@1', 'bills'), there(null, 'c4@1', 'gone')]
    expect(waysThere(false, runs)).toEqual([
      { diagram: 'shop', says: 'Open “shop architecture”' },
      { diagram: 'bills', says: 'Open “billing”' },
    ])
    expect(waysThere(true, [there('shop architecture')])).toEqual([{ diagram: 'shop', says: 'Open “shop architecture”' }])
    const many = Array.from({ length: 6 }, (_, at) => there(`d${at}`, `c${at}@1`, `d${at}`))
    expect(waysThere(false, many).map((way) => way.diagram)).toEqual(['d0', 'd1', 'd2', 'd3'])
  })

  it('the card of the one agent elsewhere says the diagram’s whole name between the curly marks; several agents, an agent here and a diagram with no name have no such line', () => {
    expect(whereSaid(false, [there('shop architecture')])).toBe('“shop architecture”')
    const long = nameShown('checkout and payments service blueprint 2027') ?? ''
    expect([long.length, whereSaid(false, [there(long)])]).toEqual([40, `“${long}”`])
    const two = [there('shop architecture'), there('billing', 'c2@1', 'bills')]
    expect([whereSaid(true, [there('shop architecture')]), whereSaid(false, two), whereSaid(false, [there(null)]), whereSaid(false, [])]).toEqual([null, null, null, null])
  })

  it('Open the diagram is the app’s own way to open one, and nothing opens by itself', async () => {
    opens.open.mockResolvedValue(true)
    runsElsewhere([told('describe-1', 'shop', 900)], 'flow', NAMES)
    expect(opens.open).not.toHaveBeenCalled()
    openWay('shop')
    await Promise.resolve()
    expect([opens.open.mock.calls, opens.read.mock.calls.length]).toEqual([[['shop']], 0])
  })

  it('a diagram that is gone when the button is pressed: the list is read again, so that the sign names it no longer', async () => {
    opens.open.mockResolvedValue(false)
    openWay('shop')
    await vi.waitFor(() => expect(opens.read).toHaveBeenCalledTimes(1))
  })
})

describe('asking the workspace’s list again for a diagram that it does not name', () => {
  /** A list that answers, or refuses, when the case says so: `ends` ends the request that began first. */
  const list = () => {
    const begun: { answer: () => void; refuse: () => void }[] = []
    const read = vi.fn(() => new Promise<void>((answer, refuse) => begun.push({ answer, refuse: () => refuse(new Error('no list')) })))
    const ends = async (how: 'answer' | 'refuse' = 'answer'): Promise<void> => {
      begun.shift()?.[how]()
      for (let turns = 0; turns < 4; turns += 1) await Promise.resolve()
    }
    return { read, ends }
  }

  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
  })
  afterEach(() => vi.useRealTimers())

  it('asks once for a diagram however many runs name it, and for the same diagram again after ten seconds, not before', async () => {
    const { read, ends } = list()
    const ask = namesAsker(read)
    ask(['ghost'])
    await ends()
    for (let news = 0; news < 2000; news += 1) ask(['ghost'])
    vi.advanceTimersByTime(ASK_AGAIN_MS - 1)
    ask(['ghost'])
    expect([ASK_AGAIN_MS, read.mock.calls.length]).toEqual([10_000, 1])
    vi.advanceTimersByTime(1)
    ask(['ghost'])
    expect(read).toHaveBeenCalledTimes(2)
  })

  it('begins no request while one is on its way; a diagram that came meanwhile is asked for once that one has ended, also where it failed', async () => {
    for (const how of ['answer', 'refuse'] as const) {
      const { read, ends } = list()
      const ask = namesAsker(read)
      ask(['shop'])
      for (let news = 0; news < 500; news += 1) ask(['shop', `new-${news}`])
      expect(read, how).toHaveBeenCalledTimes(1)
      await ends(how)
      expect(read, how).toHaveBeenCalledTimes(2)
      await ends(how)
      expect(read, how).toHaveBeenCalledTimes(2)
    }
  })

  it('a server that names a new diagram in every news gets 32 requests in ten seconds, and no more', async () => {
    const { read, ends } = list()
    const ask = namesAsker(read)
    for (let news = 0; news < 2000; news += 1) {
      ask([`ghost-${news}`])
      await ends()
    }
    expect([MOST_ASKED, read.mock.calls.length]).toEqual([32, 32])
    vi.advanceTimersByTime(ASK_AGAIN_MS)
    ask(['ghost-again'])
    expect(read).toHaveBeenCalledTimes(33)
  })
})
