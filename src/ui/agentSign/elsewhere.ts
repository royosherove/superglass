import { useEffect, useMemo, useState } from 'react'
import { insideCurlyMarks } from '../../api/fields'
import { tailLine } from '../../api/tailLine'
import { cutTo } from '../../model/line'
import type { WorkspaceNames } from '../../model/linkedDiagram'
import { openDiagramOfWorkspace } from '../../remote/openDiagram'
import { useRemote } from '../../remote/status'
import { readWorkspaceNames, useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import type { Run } from './atWork'
import { useTold } from './news'
import type { Told } from './news'
import { agentsAtWork, agentsElsewhere, AT_WORK_ELSEWHERE, atWorkIn, nameAlone, OPEN_DIAGRAM, openNamed, SIGN_SAYS } from './words'

/** The most of a diagram's name that the sign shows, in UTF-16 units. */
const NAME_HOLDS = 40

/** The most buttons that the card holds: as many as a server runs agents at once, unless its file says otherwise. */
const MOST_WAYS = 4

/** A diagram that the workspace's list does not name is not asked for again within this long. */
export const ASK_AGAIN_MS = 10_000

/** The most diagrams that are remembered as asked for: one news of who is at work names no more. */
export const MOST_ASKED = 32

/** A run of an agent about a diagram that is not on the stage: which run, when it began, its diagram, and the diagram's name as the sign shows it (null where the workspace's list has none). */
export interface Elsewhere {
  key: string
  began: number
  diagram: string
  name: string | null
}

/** A button of the card: the diagram that it opens and what it says. */
export interface Way {
  diagram: string
  says: string
}

/**
 * A diagram's name as the sign shows it. It is a stranger's text (an agent may have named the diagram): one
 * line with every mark that no person sees written out, as `tailLine` writes a line of the agent, then cut at
 * its end to `NAME_HOLDS` units, and unable to close the curly marks that it stands between. Null for no name.
 */
export function nameShown(name: string | undefined): string | null {
  const said = tailLine(name ?? '')
  if (said === '') return null
  return insideCurlyMarks(said.length <= NAME_HOLDS ? said : `${cutTo(said, NAME_HOLDS - 1)}…`)
}

/**
 * The runs that the server says are at work on diagrams other than `here`, the diagram on the stage (null on a
 * tab that is linked to no workspace diagram), the one that began first first. Each diagram is named by `names`,
 * the page's own list of the workspace's diagrams: the news carries no name.
 */
export function runsElsewhere(told: readonly Told[], here: string | null, names: WorkspaceNames): Elsewhere[] {
  return told
    .filter((run) => run.diagram !== here)
    .toSorted((a, b) => a.began - b.began)
    .map((run) => ({ key: `${run.chat}@${run.began}`, began: run.began, diagram: run.diagram, name: nameShown(names?.get(run.diagram)) }))
}

/** A run elsewhere as the sign stands for it: at work, known by the server's word alone, with no chat that this tab listens to. */
export function runOfElsewhere(run: Elsewhere): Run {
  return { key: run.key, began: run.began, state: 'working', told: true, elsewhere: true }
}

/** What the sign says while agents work: `here` where one of them works on the diagram on the stage, `elsewhere` the runs about other diagrams. One run elsewhere is said with its diagram's name, or as in another diagram where it has none. */
export function workSaid(here: boolean, elsewhere: readonly Elsewhere[]): string {
  const count = elsewhere.length + (here ? 1 : 0)
  if (count > 1) return here ? agentsAtWork(count) : agentsElsewhere(count)
  if (here) return SIGN_SAYS.working
  const name = elsewhere[0]?.name ?? null
  return name === null ? AT_WORK_ELSEWHERE : atWorkIn(name)
}

/**
 * The line of the card above the button `OPEN_DIAGRAM`: the name of the diagram of the one agent that the sign
 * names, whole as far as the sign shows a name, where the folded row may have cut it. Null among several agents,
 * whose buttons name their diagrams, and for a diagram that has no name.
 */
export function whereSaid(here: boolean, elsewhere: readonly Elsewhere[]): string | null {
  const name = !here && elsewhere.length === 1 ? (elsewhere[0]?.name ?? null) : null
  return name === null ? null : nameAlone(name)
}

/**
 * The card's buttons: one for each other diagram in which an agent works and that the workspace's list names,
 * `MOST_WAYS` at the most. The one agent that the sign names has `OPEN_DIAGRAM`; among several each button names its diagram.
 */
export function waysThere(here: boolean, elsewhere: readonly Elsewhere[]): Way[] {
  const alone = !here && elsewhere.length === 1
  const ways = new Map<string, Way>()
  for (const { diagram, name } of elsewhere) if (name !== null && !ways.has(diagram)) ways.set(diagram, { diagram, says: alone ? OPEN_DIAGRAM : openNamed(name) })
  return [...ways.values()].slice(0, MOST_WAYS)
}

/**
 * A person pressed the button of `diagram`: it is opened by the app's own way of opening a diagram of the
 * workspace, which puts away what the stage holds as before any replacement. Where the workspace has it no
 * longer, the app has said so, and the list is read again so that the sign stops naming it.
 */
export function openWay(diagram: string): void {
  void openDiagramOfWorkspace(diagram).then((took) => {
    if (took === false) void readWorkspaceNames()
  })
}

/**
 * Makes what asks the workspace's list again for diagrams that it does not name. Which runs and diagrams there
 * are is the server's word, so the asking has bounds that no news moves: one request at a time, none for a
 * diagram that was asked for within `ASK_AGAIN_MS`, and `MOST_ASKED` diagrams remembered, so never more requests
 * than that in such a span. What was wanted while a request was on its way is looked at when it ends.
 */
export function namesAsker(read: () => Promise<unknown> = readWorkspaceNames): (diagrams: readonly string[]) => void {
  const askedAt = new Map<string, number>()
  let onItsWay = false
  let wanted: readonly string[] = []
  const ask = (diagrams: readonly string[]): void => {
    if (onItsWay) {
      wanted = diagrams
      return
    }
    const now = Date.now()
    // A clock that was put back must not keep a diagram remembered for longer than the span.
    for (const [diagram, at] of askedAt) if (now - at >= ASK_AGAIN_MS || at > now) askedAt.delete(diagram)
    const fresh = [...new Set(diagrams)].filter((diagram) => !askedAt.has(diagram)).slice(0, MOST_ASKED - askedAt.size)
    if (fresh.length === 0) return
    for (const diagram of fresh) askedAt.set(diagram, now)
    onItsWay = true
    const ended = (): void => {
      onItsWay = false
      const next = wanted
      wanted = []
      ask(next)
    }
    void read().then(ended, ended)
  }
  return ask
}

/**
 * The runs of agents about other diagrams, for the sign. The workspace's list is asked again as a run comes
 * whose diagram it does not name, within the bounds of `namesAsker`: the command line makes a new diagram a
 * moment before its agent starts.
 */
export function useRunsElsewhere(): readonly Elsewhere[] {
  const here = useRemote((remote) => remote.documentId)
  const told = useTold((news) => news.runs)
  const names = useWorkspaceNames((list) => list.names)
  const runs = useMemo(() => runsElsewhere(told, here, names), [told, here, names])
  const [ask] = useState(() => namesAsker())
  useEffect(() => {
    ask(runs.filter((run) => run.name === null).map((run) => run.diagram))
  }, [ask, runs])
  return runs
}
