import { Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { MOST_FILES } from '../../api/namesOfMany'
import { downloadBlob } from '../../export/download'
import { useUI } from '../../store/uiStore'
import { Button, Checkbox, Dialog, Field, Progress, Segmented, Spinner } from '../kit'
import { Fold } from '../settings/Fold'
import { DiagramTicks } from './DiagramTicks'
import { madeSaid, MAKE_SAYS, MAKES, PICTURES_REST, SEVERAL_TITLE, SEVERAL_WORDS, stepSaid, TABS_SAID, takenAwaySaid, willMake } from './exportSeveralWords'
import { listSeveral } from './severalListed'
import type { SeveralListed } from './severalListed'
import { countAsked, makeSeveral, ON_ONE_SHEET } from './severalMade'
import type { Make, SeveralAsked, SeveralMade, SeveralStep } from './severalMade'
import './exportSeveral.css'

/** Closes this window where it is still the one in front: a window that was opened since stays open. */
const close = (): void => {
  if (useUI.getState().dialog === 'exportSeveral') useUI.getState().openDialog(null)
}

/** Whether there is something to make, and no more pictures than one export makes. */
const canMake = ({ make, rows, everyLevel }: Pick<SeveralAsked, 'make' | 'rows' | 'everyLevel'>): boolean => {
  const count = countAsked({ make, rows, everyLevel })
  return count > 0 && (make === 'page' || count <= MOST_FILES)
}

/**
 * The window of "Export several diagrams…": the diagrams with a tick each, what to make of them, and one button.
 * All are ticked as it opens. While it works it says how far it is, and Stop or Esc keeps what is made by then.
 * Where all went well it closes and says so; where something is missing it stays and names it. A run whose window
 * is taken away, by another window, ends as at Stop, and a line of the app says what was saved.
 */
export default function ExportSeveralBody() {
  const [listed, setListed] = useState<SeveralListed | null>(null)
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())
  const [everyLevel, setEveryLevel] = useState(false)
  const [make, setMake] = useState<Make>('page')
  const [mode, setMode] = useState<SeveralAsked['mode']>('3d')
  const [large, setLarge] = useState(false)
  const [step, setStep] = useState<SeveralStep | null>(null)
  const [made, setMade] = useState<SeveralMade | null>(null)
  const [stopping, setStopping] = useState(false)
  const running = useRef<AbortController | null>(null)
  const takenAway = useRef(false)
  const outcome = useRef<HTMLDivElement>(null)
  // The answer stands under everything else, and a low window scrolls.
  useEffect(() => {
    if (made !== null) outcome.current?.scrollIntoView({ block: 'nearest' })
  }, [made])

  useEffect(() => {
    let here = true
    takenAway.current = false
    void listSeveral().then((read) => {
      if (!here) return
      setListed(read)
      setTicked(new Set(read.rows.filter(({ unreadable }) => unreadable === undefined).map(({ id }) => id)))
    })
    return () => {
      here = false
      // The window was taken away under a run: it stops as at Stop, and says at its end what was made.
      takenAway.current = true
      running.current?.abort()
    }
  }, [])

  const working = step !== null
  const readable = listed?.rows.filter(({ unreadable }) => unreadable === undefined) ?? []
  const rows = readable.filter(({ id }) => ticked.has(id))
  const inside = rows.reduce((count, row) => count + row.inside, 0)
  const ask: SeveralAsked = { make, rows, everyLevel, mode, large, ...(listed?.folder === undefined ? {} : { folder: listed.folder }) }

  const start = async (): Promise<void> => {
    if (running.current !== null || !canMake(ask)) return
    const stop = new AbortController()
    running.current = stop
    setMade(null)
    setStopping(false)
    setStep({ done: 0, of: countAsked(ask), now: rows[0].name })
    const answer = await makeSeveral(ask, stop.signal, setStep)
    running.current = null
    if (answer.file !== null) downloadBlob(answer.file.blob, answer.file.name)
    if (takenAway.current) {
      useUI.getState().toast(takenAwaySaid(answer), answer.stopped ? 'info' : 'success')
      return
    }
    setStep(null)
    if (answer.file !== null && answer.made === answer.of && answer.notes.length === 0) {
      useUI.getState().toast(madeSaid(answer), 'success')
      close()
    } else setMade(answer)
  }
  const stop = (): void => {
    setStopping(true)
    running.current?.abort()
  }

  // While it works Export stays in its place and rests, so a second press on it stops nothing; Stop stands where Cancel stood.
  const footer = (
    <>
      {working ? (
        <Progress className="xs__progress" value={step.of > 1 ? step.done / step.of : null} label={stopping ? SEVERAL_WORDS.stopping : stepSaid(step)} />
      ) : (
        <span className="xs__will">{listed !== null && willMake(make, countAsked(ask), ON_ONE_SHEET)}</span>
      )}
      {working ? (
        <Button key="stop" shortcut="Escape" disabled={stopping} onClick={stop} title={SEVERAL_WORDS.stopKeeps}>
          {SEVERAL_WORDS.stop}
        </Button>
      ) : (
        <Button key="close" onClick={close}>
          {made === null ? SEVERAL_WORDS.cancel : SEVERAL_WORDS.close}
        </Button>
      )}
      <Button key="export" variant="primary" icon={<Download />} disabled={working || !canMake(ask)} onClick={() => void start()}>
        {SEVERAL_WORDS.export}
      </Button>
    </>
  )

  return (
    <Dialog open onClose={working ? stop : close} title={SEVERAL_TITLE} description={listed?.because && TABS_SAID[listed.because]} width={520} footer={footer}>
      {listed === null ? (
        <p className="xs__reading" role="status">
          <Spinner /> {SEVERAL_WORDS.reading}
        </p>
      ) : (
        <div className="xs">
          <Checkbox
            checked={rows.length === readable.length && rows.length > 0}
            indeterminate={rows.length > 0 && rows.length < readable.length}
            disabled={working || readable.length === 0}
            onChange={(on) => setTicked(new Set(on ? readable.map(({ id }) => id) : []))}
            label={SEVERAL_WORDS.all(readable.length)}
          />
          <DiagramTicks
            rows={listed.rows}
            ticked={ticked}
            disabled={working}
            onEnter={() => void start()}
            onTick={(id) =>
              setTicked((before) => {
                const now = new Set(before)
                if (!now.delete(id)) now.add(id)
                return now
              })
            }
          />
          <Field label={SEVERAL_WORDS.make} stack>
            <Segmented value={make} onChange={setMake} disabled={working} fill options={MAKES.map((one) => ({ ...one, disabled: one.value !== 'page' && listed.because !== undefined }))} />
          </Field>
          <p className="xs__says">{MAKE_SAYS[make]}</p>
          {listed.because !== undefined && <p className="xs__says">{PICTURES_REST[listed.because]}</p>}
          {make !== 'page' && inside > 0 && <Checkbox checked={everyLevel} disabled={working} onChange={setEveryLevel} label={SEVERAL_WORDS.levels(inside)} />}
          {make !== 'page' && (
            <Fold says={make === 'sheet' ? SEVERAL_WORDS.view : SEVERAL_WORDS.look}>
              <Field label={SEVERAL_WORDS.view}>
                <Segmented size="sm" value={mode} onChange={setMode} disabled={working} options={[{ value: '3d', label: '3D' }, { value: '2d', label: 'Flat' }]} />
              </Field>
              {make === 'pictures' && (
                <Field label={SEVERAL_WORDS.size}>
                  <Segmented size="sm" value={large ? 'large' : 'usual'} onChange={(size) => setLarge(size === 'large')} disabled={working} options={[{ value: 'usual', label: '1600 × 1000' }, { value: 'large', label: '3200 × 2000' }]} />
                </Field>
              )}
            </Fold>
          )}
          {made !== null && (
            <div ref={outcome} className="xs__made" role="status">
              <p>{madeSaid(made)}</p>
              {made.notes.map((note) => (
                <p key={note}>{note}</p>
              ))}
              {made.missing.length > 0 && (
                <>
                  <p>{SEVERAL_WORDS.missing}:</p>
                  <ul>
                    {made.missing.map(({ name, why }, at) => (
                      <li key={at}>
                        <b>{name}</b>: {why}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}
