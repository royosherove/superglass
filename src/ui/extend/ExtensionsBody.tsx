import { useEffect, useRef, useState } from 'react'
import { runCommand } from '../../commands/registry'
import { saidName } from '../../drop/words'
import { accept, add, keptForThePageOnly, putBack, putNewer, readAgain, setOn, takeOut } from '../../extend/client'
import { EXTENSION_SUFFIX, tooLongToRead } from '../../extend/format'
import type { KindRow } from '../../extend/kinds'
import { takenOut } from '../../extend/known'
import { nothingOn } from '../../extend/shelf'
import type { ShelfAnswer } from '../../extend/shelf'
import { EVERY_SHIPPED_PACK } from '../../model/defaults'
import { comesWith } from '../../packs/said'
import { useUI } from '../../store/uiStore'
import { Button, Dialog, MenuButton, Switch, Tooltip } from '../kit'
import { EXTEND_GUIDE, EXTEND_GUIDE_TITLE } from '../extendGuide/guideCommand'
import { focusInto, tabbables } from '../kit/focus'
import { useKinds, useListed } from './follow'
import { lookFirst, useKindsWithLook } from './look'
import { closeExtensions, pickAsked, useExtendUi } from './open'
import { addedToast, headOf, MAKE_YOUR_OWN, madeBy, offeredSaid, PAGE_ONLY, takenOutSaid, troubleSaid } from './words'
import './extend.css'

interface Example {
  kind: string
  name: string
  extension: unknown
}

/** The examples the registered kinds ship, by name: the owner is never sent to pick a file out of the source. */
function useExamples(kinds: readonly KindRow[]): Example[] {
  const [examples, setExamples] = useState<Example[]>([])
  useEffect(() => {
    let stale = false
    void Promise.all(
      kinds.map(async (kind) => {
        try {
          return ((await kind.examples?.()) ?? []).map((one) => ({ kind: kind.id, name: one.name, extension: one.extension }))
        } catch {
          return []
        }
      }),
    ).then((all) => {
      if (!stale) setExamples(all.flat())
    })
    return () => {
      stale = true
    }
  }, [kinds])
  return examples
}

/**
 * "Put back" or "Newer" of an added row. With nothing that way it is greyed and says so where the pointer or the
 * keyboard rests on it. It is not taken out of reach: the press that took the last state that way leaves the
 * keyboard on the button it pressed.
 */
function StepButton({ label, nothing, busy, onStep }: { label: string; nothing: string | null; busy: boolean; onStep: () => void }) {
  return (
    <Tooltip content={nothing}>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        aria-disabled={nothing ? true : undefined}
        onClick={() => {
          if (!nothing) onStep()
        }}
      >
        {label}
      </Button>
    </Tooltip>
  )
}

/**
 * File, Extensions: what the app is made of and what was added. A section for each REGISTERED kind (its
 * built-in members on one line, then what was added, each with its switch, "Put back", "Newer" and "Take out"),
 * what was taken out and can be put back, what is offered last, and the two ways in for a person: a file, and the
 * examples the kinds ship. "Put back" goes a state back each press and "Newer" forward again; both stand in
 * every row, greyed where there is nothing that way, so that no button moves under a pointer that presses twice.
 */
export default function ExtensionsBody() {
  const kinds = useKinds()
  const rows = useListed()
  const pick = useExtendUi((s) => s.pick)
  const examples = useExamples(kinds)
  const file = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  /** What a person just did here: where the keyboard was, and the row that changed. A new object each time. */
  const [acted, setActed] = useState<{ from: Element | null; row?: string } | null>(null)
  const [faults, setFaults] = useState<{ what: string; problems: string[] } | null>(null)
  const [busy, setBusy] = useState(false)
  const offered = rows.filter((row) => !row.accepted && row.kind !== null && !row.fault)
  const faulty = rows.filter((row) => row.kind === null)
  const looks = useKindsWithLook(offered)
  const out = takenOut()

  // The workspace's list is read again as the dialog opens: a tab that follows no stream sees what came meanwhile.
  useEffect(() => void readAgain(), [])

  useEffect(() => {
    // Asked once: the store is read anew, so that an effect that is run twice does not open two pickers.
    if (!pick || !useExtendUi.getState().pick) return
    pickAsked()
    file.current?.click()
  }, [pick])

  const toast = (message: string, tone?: 'info' | 'error'): void => useUI.getState().toast(message, tone)

  // A button is greyed while a change is on its way, and a greyed button gives the keyboard up; "Add", "Take out"
  // and "Put back" move their row to another section, and the pressed button goes with it. Either way the
  // keyboard stays in the dialog: where it was, else on the row where that now stands, else at the dialog's start.
  // (No button here stays out of reach once its change is in: the browser takes the keyboard from such a one a
  // frame later, after this has looked. `StepButton` is greyed within reach.)
  useEffect(() => {
    const dialog = panel.current?.closest<HTMLElement>('[role="dialog"]')
    if (!acted || !dialog || dialog.contains(document.activeElement)) return
    const row = acted.row === undefined ? null : dialog.querySelector<HTMLElement>(`[data-extend-row="${acted.row}"]`)
    const stop = tabbables(dialog).find((el) => el === acted.from) ?? (row ? tabbables(row)[0] : undefined)
    if (stop) stop.focus({ preventScroll: true })
    else focusInto(dialog)
  }, [acted])

  /** One change at a time; a refusal is said where the person looks. */
  const act = async (what: string, change: () => Promise<ShelfAnswer>, done?: (answer: ShelfAnswer & { ok: true }) => void): Promise<void> => {
    const from = document.activeElement
    let row: string | undefined
    setBusy(true)
    try {
      const answer = await change()
      if (answer.ok) {
        row = answer.id
        setFaults(null)
        done?.(answer)
      } else setFaults({ what, problems: answer.problems ?? [answer.error] })
    } catch (error) {
      setFaults({ what, problems: [error instanceof Error ? error.message : String(error)] })
    } finally {
      setBusy(false)
      setActed({ from, row })
    }
  }

  /** A change of one row of the list. */
  const actOn = (row: { id: string; name: string }, change: (id: string) => Promise<ShelfAnswer>, done?: () => void): Promise<void> => act(row.name, () => change(row.id), done)

  const addOwn = (what: string, input: unknown): Promise<void> => act(what, () => add(input), (answer) => toast(addedToast(answer.extension.name)))

  const onFile = async (chosen: File | undefined): Promise<void> => {
    if (!chosen) return
    // A file's name is a stranger's words: the dialog says it as every sentence says a file.
    const named = saidName(chosen.name, 'That file')
    // A file that is longer than the door reads at all is refused by its length, before it is read.
    const tooLong = tooLongToRead(chosen.size, 'bytes')
    if (tooLong) {
      setFaults({ what: named, problems: [tooLong] })
      return
    }
    await addOwn(named, await chosen.text())
  }

  const footer = (
    <>
      <input
        ref={file}
        type="file"
        accept={`${EXTENSION_SUFFIX},.json,application/json`}
        hidden
        data-extend-file
        onChange={(e) => {
          const chosen = e.target.files?.[0]
          e.target.value = ''
          void onFile(chosen)
        }}
      />
      <Button onClick={() => file.current?.click()} disabled={busy} data-extend-add-file>
        Add from a file…
      </Button>
      {examples.length === 1 && (
        <Button onClick={() => void addOwn(examples[0].name, examples[0].extension)} disabled={busy} data-extend-example={examples[0].name}>
          Try an example: {examples[0].name}
        </Button>
      )}
      {examples.length > 1 && (
        <MenuButton
          label="Try an example"
          side="top"
          items={examples.map((example) => ({ id: `${example.kind}/${example.name}`, label: example.name, onSelect: () => void addOwn(example.name, example.extension) }))}
        />
      )}
      <span className="xt__gap" />
      <Button variant="primary" onClick={closeExtensions} data-autofocus>
        Close
      </Button>
    </>
  )

  // The head ends in the way to the dialog that says how each of these is made: it opens in place of this one.
  const head = (
    <>
      {headOf(kinds)} {MAKE_YOUR_OWN}{' '}
      <Button size="sm" onClick={() => runCommand(EXTEND_GUIDE)}>
        {EXTEND_GUIDE_TITLE}
      </Button>
    </>
  )

  return (
    <Dialog open onClose={closeExtensions} title="Extensions" description={head} width={640} className="xt-dialog" footer={footer}>
      <div className="xt" data-extend-dialog ref={panel}>
        <div className="xt__about" data-extend-shipped>{comesWith(EVERY_SHIPPED_PACK)}</div>
        {kinds.map((kind) => {
          const builtIn = kind.builtIn()
          const added = rows.filter((row) => row.kind === kind.id && row.accepted)
          return (
            <section key={kind.id} className="xt__section" data-extend-kind={kind.id}>
              <h3 className="xt__title">{kind.plural}</h3>
              {builtIn.length > 0 && (
                <div className="xt__row xt__row--built" data-extend-built-in>
                  <ul className="xt__names">
                    {builtIn.map((member) => (
                      <li key={member.id}>{member.name}</li>
                    ))}
                  </ul>
                  <span className="xt__note">Built in</span>
                </div>
              )}
              {added.map((row) => (
                <div key={row.id} className="xt__row xt__row--added" data-extend-row={row.id}>
                  <span className="xt__name">{row.name}</span>
                  <span className="xt__about">{row.fault ? `${row.about} ${troubleSaid(row.name, row.fault)}` : row.about}</span>
                  <span className="xt__note">{madeBy(row)}</span>
                  <Switch checked={row.on} onChange={(on) => void actOn(row, (id) => setOn(id, on))} disabled={busy} aria-label={`${row.name}: on`} />
                  <span className="xt__acts">
                    <StepButton label="Put back" nothing={row.canPutBack ? null : nothingOn('behind')} busy={busy} onStep={() => void actOn(row, putBack)} />
                    <StepButton label="Newer" nothing={row.canPutNewer ? null : nothingOn('ahead')} busy={busy} onStep={() => void actOn(row, putNewer)} />
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void actOn(row, takeOut)}>
                      Take out
                    </Button>
                  </span>
                </div>
              ))}
            </section>
          )
        })}
        {faulty.length > 0 && (
          <section className="xt__section" data-extend-faulty>
            <h3 className="xt__title">Files that could not be read</h3>
            {faulty.map((row) => (
              <div key={row.id} className="xt__row xt__row--fault">
                <span className="xt__name">{row.id}</span>
                <span className="xt__about">{row.fault}</span>
              </div>
            ))}
          </section>
        )}
        {out.length > 0 && (
          <section className="xt__section" data-extend-taken-out>
            <h3 className="xt__title">Taken out</h3>
            {out.map((one) => (
              <div key={one.id} className="xt__row xt__row--out" data-extend-row={one.id}>
                <span className="xt__name">{one.name}</span>
                <span className="xt__about">{takenOutSaid(one)}</span>
                <span className="xt__acts">
                  <Button size="sm" variant="ghost" disabled={busy} onClick={() => void actOn(one, putBack)}>
                    Put back
                  </Button>
                </span>
              </div>
            ))}
          </section>
        )}
        {offered.length > 0 && (
          <section className="xt__section" data-extend-offered>
            <h3 className="xt__title">Offered</h3>
            {offered.map((row) => (
              <div key={row.id} className="xt__row xt__row--offered" data-extend-row={row.id}>
                <span className="xt__name">{row.name}</span>
                <span className="xt__about">{offeredSaid(kinds.find((kind) => kind.id === row.kind), row)}</span>
                <span className="xt__acts">
                  {row.kind !== null && looks.has(row.kind) && (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        closeExtensions()
                        void lookFirst(row.id)
                      }}
                    >
                      Look first
                    </Button>
                  )}
                  <Button size="sm" disabled={busy} onClick={() => void actOn(row, accept, () => toast(addedToast(row.name)))}>
                    Add
                  </Button>
                </span>
              </div>
            ))}
          </section>
        )}
        {faults && (
          <div className="xt__faults" role="alert" data-extend-faults>
            <p className="xt__faults-head">{faults.what} was not added:</p>
            <ul>
              {faults.problems.map((problem, i) => (
                <li key={i}>{problem}</li>
              ))}
            </ul>
          </div>
        )}
        {keptForThePageOnly() && (
          <p className="xt__last" data-extend-page-only>
            {PAGE_ONLY}
          </p>
        )}
      </div>
    </Dialog>
  )
}
