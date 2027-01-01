import { packArtwork } from '../../../art/registry'
import { currentDoc, phaseForNew, toast, untoast } from '../../../commands/context'
import type { CommandDef } from '../../../commands/meta'
import { chordThatRuns, runCommand, shortcutLabel } from '../../../commands/registry'
import type { ArchDocument, ID } from '../../../model/types'
import { stageOnPage } from '../../../scene/bridge'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { lineSpeaks } from '../../chrome/leanStands'
import type { ToWorker } from './arrange.worker'
import { mayTakeLong, planAsked } from './planAsked'
import type { PlanAsked, PlanOf } from './planAsked'
import { STOP_TITLE, STOPPED, stoppedByUndo } from './sentences'

/**
 * A plan of Arrange or Tidy, reckoned beside the page where it may take long (`mayTakeLong`): the page goes on being
 * drawn, a line says what is under way with the button that stops it, and the plan is written in one step when it is
 * whole. A worker is made for one plan and ended with it, since a plan hears nothing while it is reckoned.
 *
 * One plan is under way at the most. The same press again leaves it going and says its line again; another press takes its place. Where the
 * drawing is changed or left meanwhile the plan is let go at once, and the line says which.
 *
 * Where no worker can be made, or the worker fails, the page reckons the plan itself, once the line has been drawn.
 * A small plan, and any plan where there is no stage to look at, is reckoned in the press.
 */

export const STOP_ARRANGING = 'arrange.stop'

/** What is said of a plan: while it is under way, and where the drawing was changed or left meanwhile. */
interface PlanSays {
  underWay: string
  changed: string
  left: string
}

interface UnderWay {
  /** What was asked, as one text: the same press again has the same. */
  press: string
  doc: ArchDocument
  /** Says what is under way. Said again it stays the one pop-up that it is, and in the simple UI, where another message may have its place, it is said anew. */
  say: () => void
  /** Lets the plan go, and says why where there is a sentence for it. */
  letGo: (says?: string) => void
}

let underWay: UnderWay | null = null

/** What of a document no plan reads and no plan writes: a change of it lets no plan go. */
const NOT_READ: ReadonlySet<string> = new Set<keyof ArchDocument>(['name', 'views', 'explanations', 'decisions', 'cover'])

function changedSince(was: ArchDocument, now: ArchDocument): boolean {
  if (was === now) return false
  const keys = new Set([...Object.keys(was), ...Object.keys(now)]) as Set<keyof ArchDocument>
  return [...keys].some((key) => !NOT_READ.has(key) && was[key] !== now[key])
}

/** The pictures that the shapes of the open diagram name: the build of a worker holds none. */
function picturesOf(doc: ArchDocument): ToWorker['pictures'] {
  return new Map(Object.values(doc.nodes).flatMap(({ art }) => (art === undefined ? [] : [[art, packArtwork(art)] as const])))
}

/** What is still to be said of the drawings that were left while a plan of them was under way, by the drawing. */
const toSayOnReturn = new Map<ID, string>()
let stopLooking: (() => void) | null = null

/** Says it of the drawing in front, where something is still to be said of it. */
function sayOfReturn(): void {
  const { id } = currentDoc()
  const words = toSayOnReturn.get(id)
  if (words === undefined) return
  toSayOnReturn.delete(id)
  if (toSayOnReturn.size === 0) {
    stopLooking?.()
    stopLooking = null
  }
  toast(words)
}

/**
 * Says `words` once more when the drawing is back: what was said as it was left may have been covered by what its
 * leaving says. It is said after what the return itself says, so that it is not covered again.
 */
function sayOnReturn(drawing: ID, words: string): void {
  toSayOnReturn.set(drawing, words)
  stopLooking ??= useDoc.subscribe(({ doc }, before) => {
    if (doc.id !== before.doc.id && toSayOnReturn.has(doc.id)) setTimeout(sayOfReturn, 0)
  })
}

/** Everything of an ask but its drawing. */
const pressOf = ({ doc: _, ...asked }: PlanAsked): string => JSON.stringify(asked, (_key, value: unknown) => (value instanceof Set ? [...(value as Set<ID>)] : value))

/** Runs `then` once what was just said has been drawn: two frames on, or soon where the page draws none. */
function onceDrawn(then: () => void): () => void {
  let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(go)))
  const timer = setTimeout(go, 400)
  function off(): void {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
  }
  function go(): void {
    off()
    then()
  }
  return off
}

/** Runs `then` once no gesture is under way on the stage: what a hand holds is not moved under it. */
function onceHandsFree(then: () => void): () => void {
  if (useUI.getState().gesture === null) {
    then()
    return () => {}
  }
  const off = useUI.subscribe(({ gesture }) => {
    if (gesture !== null) return
    off()
    then()
  })
  return off
}

/** Hands an ask to a worker of its own. `failed` where none can be made, and where it ends with an error. Answers how it is ended. */
function inWorker<Asked extends PlanAsked>(asked: Asked, done: (plan: PlanOf<Asked>) => void, failed: () => void): () => void {
  let worker: Worker | null = null
  const end = (): void => worker?.terminate()
  const fail = (): void => {
    end()
    failed()
  }
  try {
    worker = new Worker(new URL('./arrange.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', ({ data }: MessageEvent<PlanOf<Asked>>) => {
      end()
      done(data)
    })
    worker.addEventListener('error', fail)
    const message: ToWorker = { asked, pictures: picturesOf(asked.doc) }
    worker.postMessage(message)
  } catch {
    fail()
  }
  return end
}

/**
 * Plans what a press asks and hands the plan to `write`: in the press, or later, and then the promise is over when it
 * is written, stopped or let go.
 */
export function whenPlanned<Asked extends PlanAsked>(asked: Asked, says: PlanSays, write: (plan: PlanOf<Asked>) => void): void | Promise<void> {
  const from = currentDoc()
  const press = pressOf(asked)
  if (underWay?.doc === from && underWay.press === press) return underWay.say()
  underWay?.letGo()
  if (!mayTakeLong(asked) || stageOnPage() === null) {
    write(planAsked(asked))
    return
  }
  const phase = phaseForNew()
  return new Promise((resolve, reject) => {
    /** Ends what the plan waits for now. */
    let end = (): void => {}
    const offs: Array<() => void> = []
    const over = (): void => {
      end()
      for (const off of offs) off()
      underWay = null
      untoast(says.underWay)
    }
    const letGo = (why?: string): void => {
      over()
      if (why !== undefined) toast(why)
      resolve()
    }
    const lookForChange = (): void => {
      if (currentDoc().id !== from.id) {
        letGo(says.left)
        sayOnReturn(from.id, says.left)
      } else if (changedSince(from, currentDoc()) || phaseForNew() !== phase) letGo(says.changed)
    }
    const planned = (plan: PlanOf<Asked>): void => {
      end = onceHandsFree(() => {
        over()
        try {
          write(plan)
          resolve()
        } catch (error) {
          reject(error)
        }
      })
    }
    /** On the page: the line stands before the page is held. */
    const here = (): void => {
      end = onceDrawn(() => {
        try {
          planned(planAsked(asked))
        } catch (error) {
          over()
          reject(error)
        }
      })
    }
    const say = (): void => {
      if (lineSpeaks()) untoast(says.underWay)
      useUI.getState().toast(says.underWay, 'info', { stays: true, action: STOP_ARRANGING })
    }
    underWay = { press, doc: from, say, letGo }
    say()
    offs.push(useDoc.subscribe(lookForChange))
    let failed = false
    const endWorker = inWorker(asked, planned, () => {
      failed = true
      here()
    })
    if (!failed) end = endWorker
  })
}

/** Esc is the gesture's or the tool's first, as everywhere; then it stops the plan. */
function stop(): void {
  const { gesture, tool } = useUI.getState()
  if (chordThatRuns() === 'Escape' && (gesture !== null || tool !== 'select')) runCommand('tool.cancel')
  else underWay?.letGo(STOPPED)
}

export const planUnderWay = (): boolean => underWay !== null

/** Takes `words` back at the next step of the history: an undo, a redo, a change or another drawing. */
function untilNextStep(words: string): void {
  const { past } = useDoc.getState()
  const off = useDoc.subscribe((now) => {
    if (now.past === past) return
    off()
    untoast(words)
  })
}

/** Undo is the plan's first: it stops one that is under way and takes nothing back. Answers whether there was one. */
export function undoStopsPlan(): boolean {
  if (underWay === null) return false
  if (useDoc.getState().past.length > 0) {
    const says = stoppedByUndo(shortcutLabel('edit.undo'))
    underWay.letGo(says)
    untilNextStep(says)
  } else underWay.letGo(STOPPED)
  return true
}

/** The command that stops a plan. It can run only while one is under way, and it stands before the tools: Esc reaches it before the selection is let go. */
export function stopArrangingCommands(): CommandDef[] {
  return [
    {
      id: STOP_ARRANGING,
      title: STOP_TITLE,
      group: 'Arrange',
      keys: ['Escape'],
      hidden: true,
      run: stop,
      enabled: planUnderWay,
      meta: { unavailable: 'Only while shapes are arranged or connectors tidied' },
    },
  ]
}
