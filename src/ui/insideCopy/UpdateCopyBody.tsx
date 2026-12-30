import { useEffect, useMemo, useRef, useState } from 'react'
import { changedInWords } from '../../api/copySaid'
import { currentDoc, onlySelectedNode, toast } from '../../commands/context'
import type { ArchDocument } from '../../model/types'
import { useRemote } from '../../remote/status'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Checkbox, Dialog, Segmented } from '../kit'
import { useWorkspaceNames } from '../linkedDiagram/workspaceNames'
import { copyInHand } from './copyInHand'
import { followCopyHere, notAskedHere, saysFollow } from './followCopyHere'
import './updateCopy.css'
import { bringsSomething, broughtBy, planUpdate, readOriginal, updateCopyHere } from './updateCopyHere'
import type { UpdateSide } from './updateCopyHere'
import { alsoLost, bothHeading, bothRow, BRING, CANCEL, cannotFollow, CLOSE, firstNames, FOLLOW, FOLLOW_TICK, FOLLOW_WAITS, FOLLOWS_NOT, followsNoMoreSaid, followsSaid, goesToo, KEEP_HERE, nothingNew, READING_ORIGINAL, staysHere, STOP_FOLLOWING, TAKE_ORIGINAL, updateTitle } from './updateCopySaid'

const close = (): void => useUI.getState().openDialog(null)

type Way = 'keep' | 'take'
const WAYS: Array<{ value: Way; label: string }> = [
  { value: 'keep', label: KEEP_HERE },
  { value: 'take', label: TAKE_ORIGINAL },
]

/** What comes, what goes and what changes, a line each: how many, and the first names of the shapes. */
function Lines({ side: { did, came, went, taken } }: { side: UpdateSide }) {
  const lines = ([['New', did.came, came], ['Gone', did.went, went], ['Changed', did.taken, taken]] as const).flatMap(([head, counts, names]) => {
    const what = changedInWords(counts)
    return what === undefined ? [] : [{ head, what, names: firstNames(names) }]
  })
  if (lines.length === 0) return null
  return (
    <dl className="update-copy__lines">
      {lines.map(({ head, what, names }) => (
        <div key={head}>
          <dt>{head}</dt>
          <dd>
            {what}
            {names && <span className="update-copy__names">{names}</span>}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * The window that brings the copy in hand up to date: what comes, goes and changes, what stays, and what was changed
 * both here and in the original, with one choice for all of it. It reads the original once, as it opens, and what it
 * says is reckoned anew whenever the drawing changes. One tick has the copy follow its original by itself; in a drawing
 * of the workspace alone. Nothing is written before its button is pressed.
 */
export default function UpdateCopyBody() {
  const doc = useDoc((s) => s.doc)
  const [copy] = useState(() => copyInHand(currentDoc(), onlySelectedNode()))
  const [original, setOriginal] = useState<ArchDocument | 'gone' | null | 'reading'>('reading')
  const [way, setWay] = useState<Way>('keep')
  const [failed, setFailed] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)
  // Whether it follows now, and what the person made of the tick; undefined where they left it alone.
  const inWorkspace = useRemote((s) => s.documentId !== null)
  const [notAsked, setNotAsked] = useState(false)
  const [ticked, setTicked] = useState<boolean | undefined>()
  const open = useRef(true)

  useEffect(() => {
    open.current = true
    if (copy) void readOriginal(copy).then((read) => open.current && setOriginal(read))
    else close()
    // A drawing that came from elsewhere may say that a copy follows, though nobody here asked for it.
    if (copy && saysFollow(currentDoc(), copy)) void notAskedHere(copy).then((not) => open.current && setNotAsked(not))
    return () => {
      open.current = false
    }
  }, [copy])

  const held = useWorkspaceNames((s) => (copy ? s.names?.get(copy.of) : undefined))
  const called = held ?? copy?.of ?? ''
  const planned = useMemo(() => (copy && original !== 'reading' ? planUpdate(doc, copy, original, called) : null), [doc, copy, original, called])
  const shown = useRef({ planned, way, ticked })
  useEffect(() => {
    shown.current = { planned, way, ticked }
  })
  if (!copy) return null

  const plan = planned && 'plan' in planned ? planned.plan : null
  const name = plan?.original.name ?? called
  const says = failed ?? (planned && 'says' in planned ? planned.says : undefined)
  const goes = plan ? goesToo(plan[way].did.wentAlong, plan[way].inside) : undefined
  const writes = plan !== null && failed === undefined && bringsSomething(plan)

  const follows = !notAsked && saysFollow(doc, copy)
  const follow = ticked ?? follows
  const turns = failed === undefined && follow !== follows ? (follow ? 'on' : 'off') : undefined
  // A copy whose original is gone or cannot be read can be told to follow no more, and nothing else.
  const tick = inWorkspace && planned !== null && failed === undefined && (plan !== null || follows)
  const waits = follow && plan !== null && ((way === 'keep' && plan.both.length > 0) || changedInWords(plan[way].did.changedHere) !== undefined)

  const asShown = (): boolean => open.current && shown.current.planned === planned && shown.current.way === way && shown.current.ticked === ticked && currentDoc() === doc

  /** Turns following on or off. Answers as updateCopyHere does. */
  const turn = async (live: boolean): Promise<string | false | undefined> => {
    const answer = await followCopyHere(copy, live, way === 'take', asShown)
    if (answer === false) return false
    if (typeof answer === 'object') return answer.says
    const brought = live && writes ? [broughtBy(plan.original, plan[way])] : []
    if (answer === 'done') toast([...brought, live ? followsSaid(name) : followsNoMoreSaid(name)].join(' '), 'success')
    else toast([...brought, cannotFollow(name)].join(' '), 'error')
    return undefined
  }

  const bring = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    const why = turns !== undefined ? await turn(turns === 'on') : plan ? await updateCopyHere(copy, plan, way === 'take', asShown) : undefined
    if (!open.current) return
    setBusy(false)
    // The drawing or the choice was changed between the press and the writing: the window says it anew.
    if (why === false) return
    if (why === undefined) close()
    else setFailed(why)
  }

  return (
    <Dialog
      // Opened anew when the original is here, so that the keyboard goes to the button that is there then.
      key={planned ? 'planned' : 'reading'}
      open
      onClose={close}
      title={<span className="update-copy__title">{updateTitle(name)}</span>}
      width={460}
      footer={
        writes || turns !== undefined ? (
          <>
            <Button onClick={close}>{CANCEL}</Button>
            {/* An Enter that is still held from the list of commands presses nothing: the window is read first. */}
            <Button variant="primary" data-autofocus="" disabled={busy} onKeyDown={(e) => e.repeat && e.preventDefault()} onClick={() => void bring()}>
              {turns === 'off' ? STOP_FOLLOWING : writes ? BRING : FOLLOW}
            </Button>
          </>
        ) : (
          <Button data-autofocus="" onClick={close}>
            {CLOSE}
          </Button>
        )
      }
    >
      <div className="update-copy">
        {!planned && <p role="status">{READING_ORIGINAL}</p>}
        {says !== undefined && <p role="status">{says}</p>}
        {plan && !writes && turns !== 'off' && failed === undefined && <p role="status">{nothingNew(name, plan.keep.did.changedHere)}</p>}
        {plan && writes && turns !== 'off' && (
          <>
            <Lines side={plan[way]} />
            {goes !== undefined && <p role="status">{goes}</p>}
            {plan.both.length > 0 && (
              <div className="update-copy__both" role="group" aria-label={bothHeading(name)}>
                <p className="update-copy__head">{bothHeading(name)}</p>
                <ul>
                  {plan.both.map((one) => (
                    <li key={`${one.diagram} ${one.sort} ${one.id}`}>{bothRow(one, name)}</li>
                  ))}
                </ul>
                <Segmented aria-label={bothHeading(name)} fill value={way} options={WAYS} onChange={setWay} />
                {way === 'take' && alsoLost(plan.lost) !== undefined && <p role="status">{alsoLost(plan.lost)}</p>}
              </div>
            )}
            <p className="update-copy__stays">{staysHere(plan[way].did.changedHere)}</p>
          </>
        )}
        {tick && <Checkbox checked={follow} onChange={setTicked} disabled={busy} label={FOLLOW_TICK} />}
        {tick && turns === 'off' && <p role="status">{FOLLOWS_NOT}</p>}
        {tick && waits && <p role="status">{FOLLOW_WAITS}</p>}
      </div>
    </Dialog>
  )
}
