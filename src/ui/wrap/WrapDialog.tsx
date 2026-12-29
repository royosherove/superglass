import { packArtwork } from '../../art'
import { useOfficialArt } from '../../art/official/useOfficialArt'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { shapeThemeOf } from '../../model/themes'
import type { ID } from '../../model/types'
import { planWrap, wrapShape } from '../../model/wrap'
import { useDoc } from '../../store/docStore'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useUI } from '../../store/uiStore'
import { LayerGlyph } from '../inspector/glyphs'
import { Button, Dialog, isImeKey, Segmented, Select, TextField, Tooltip } from '../kit'
import { ArtIcon } from '../rail/ArtIcon'
import { hasArtwork } from '../rail/library'
import type { LibraryEntry } from '../rail/library'
import { ShapeIcon } from '../rail/ShapeIcon'
import { chosenName, entryOf, firstChoice, offered, ownText } from './chooser'
import type { KindChoice } from './chooser'
import { lastWrapKind, selectedShapes, wrapShapes } from './commands'
import { KindChooser } from './KindChooser'
import { runLines, waysAboveLine, waysBelowLine } from './runLines'
import { asRead, dialogTitle, headWords, layersSentence, shapeName } from './words'
import './wrap.css'

/** A list of the kit that is open: it keeps its Enter. (The search field is a list that is always open, and no popup.) */
const OPEN_LIST = '[role="combobox"][aria-expanded="true"]:not([data-wrap-search])'

/** Two layers whose names together stay under this many characters are a switch; more, or longer, a list. */
const SWITCH_NAMES = 40

/** How many lines "For a run" shows before "and {n} more". */
const RUN_LINES = 3

/**
 * The dialog of "Wrap the selection in a new shape": what the new shape is, what it is called and, only where
 * the selected shapes stand on several layers, on which one of those it stands. Mounted only while it is open,
 * so every opening starts afresh.
 */
export function WrapDialog() {
  const open = useUI((s) => s.dialog === 'wrap')
  return open ? <OpenWrapDialog /> : null
}

function Picture({ entry }: { entry: LibraryEntry }) {
  // Drawn again when the official pictures arrive: until its chunk has come, an AWS service is its square alone.
  useOfficialArt()
  const artwork = entry.art ? packArtwork(entry.art) : null
  return <span className="wrap__picture">{artwork ? <ArtIcon artwork={artwork} size={24} /> : <ShapeIcon kind={entry.kind} fill={entry.fill} size={24} />}</span>
}

function OpenWrapDialog() {
  const doc = useDoc((s) => s.doc)
  // The wrap is planned on the file; the head and the lines call each shape what the stage calls it.
  const drawn = useDocWithShapesOnStage()
  const basic = useUI((s) => s.appMode === 'basic')
  // The shapes that were selected when the dialog opened: to change the set, cancel and select again.
  const [ids] = useState<ID[]>(selectedShapes)
  const theme = shapeThemeOf(doc)
  const entries = useMemo(() => offered(theme, basic), [theme, basic])
  const [choice, setChoice] = useState<KindChoice>(() => firstChoice(entries, lastWrapKind(), basic, theme))
  const entry = entryOf(entries, choice, theme)
  const [name, setName] = useState(() => ownText(entry))
  /** True once the person typed a name of their own: until then the name follows the kind. */
  const named = useRef(false)
  const [layer, setLayer] = useState<ID | null>(null)
  const nameField = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  /** The chooser's way to empty its search, for an Esc pressed outside the search field. */
  const emptySearch = useRef<(() => boolean) | null>(null)
  const labels = useId()

  const plan = useMemo(() => {
    const shape = wrapShape(doc, { ...choice, label: '' })
    return planWrap(doc, ids, shape, layer ? { layerId: layer } : {})
  }, [doc, ids, choice, layer])
  // Worked out when the kind or the layer changes, not at every key. Basic has no runs: there only what the
  // connectors of the diagram above said of these shapes, and what connectors said inside one of these shapes,
  // is said, which is the document's and not a run's.
  const lines = useMemo(() => {
    if (!plan) return []
    if (!basic) return runLines(doc, plan, drawn)
    return [waysAboveLine(doc, plan), waysBelowLine(doc, plan, drawn)].filter((line): line is string => line !== null)
  }, [doc, plan, basic, drawn])

  const close = (): void => useUI.getState().openDialog(null)
  const wrap = (): void => {
    if (!plan) return
    const label = name.trim() || ownText(entry)
    close()
    wrapShapes(ids, { ...choice, label, layerId: plan.layerId })
  }
  const latest = useRef({ wrap })
  useEffect(() => {
    latest.current = { wrap }
  })

  // A live change took a shape: there is nothing left to ask about.
  const gone = plan === null
  useEffect(() => {
    if (gone) useUI.getState().openDialog(null)
  }, [gone])

  useEffect(() => {
    /** The dialog's surface when the key was pressed inside it (or on nothing at all), and what it was pressed on. */
    const within = (e: KeyboardEvent) => {
      const surface = root.current?.closest<HTMLElement>('[role="dialog"]')
      const target = e.target instanceof HTMLElement ? e.target : null
      if (!surface || !target) return null
      const loose = target === document.body || target === surface
      return loose || surface.contains(target) ? { target, loose } : null
    }
    // Mod+Enter wraps from inside any control. In the capture phase, before the control: but an open list keeps it.
    const onAnyKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' || !(e.metaKey || e.ctrlKey) || isImeKey(e) || e.repeat) return
      const where = within(e)
      if (!where || where.target.matches(OPEN_LIST)) return
      e.preventDefault()
      e.stopPropagation()
      latest.current.wrap()
    }
    // Plain Enter belongs to the control it is pressed on: in the name, on the layers or on nothing it wraps. A
    // key that was handled where it was pressed (the search field chooses with it) is passed over.
    const onKeyDown = (e: KeyboardEvent): void => {
      if (e.key !== 'Enter' || e.defaultPrevented || isImeKey(e) || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
      const where = within(e)
      if (!where) return
      const { target, loose } = where
      if (target.matches(OPEN_LIST)) return
      if (loose || target.matches('[data-wrap-name]') || target.closest('[data-wrap-layers]')) {
        e.preventDefault()
        latest.current.wrap()
      }
    }
    // Esc empties a search, else closes: wherever in the dialog the keyboard is. In the capture phase, before
    // the dialog's own Esc closes it. The search field empties itself, and an open list keeps its Esc.
    const onEscape = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || isImeKey(e) || e.metaKey || e.ctrlKey || e.altKey) return
      const where = within(e)
      if (!where || where.target.matches(OPEN_LIST) || where.target.matches('[data-wrap-search]')) return
      if (!emptySearch.current?.()) return
      e.preventDefault()
      e.stopPropagation()
    }
    document.addEventListener('keydown', onAnyKey, true)
    document.addEventListener('keydown', onEscape, true)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onAnyKey, true)
      document.removeEventListener('keydown', onEscape, true)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [])

  if (!plan) return null

  const choose = (next: KindChoice, from: 'pointer' | 'keyboard'): void => {
    setChoice(next)
    if (!named.current) setName(ownText(entryOf(entries, next, theme)))
    if (from === 'keyboard') {
      // Enter in the search goes on to the name, with its text selected: typing replaces it.
      requestAnimationFrame(() => {
        nameField.current?.focus()
        nameField.current?.select()
      })
    }
  }

  const head = headWords(asRead(drawn, plan.inside).map(shapeName), plan.between.length, plan.crossing.length)
  // Top of the stack first, as the layers pane lists them.
  const stack = [...plan.layers].reverse().flatMap((at) => {
    const found = doc.layers.find((l) => l.id === at.id)
    return found ? [{ layer: found, count: at.count }] : []
  })
  const asSwitch = stack.length === 2 && stack[0].layer.name.length + stack[1].layer.name.length < SWITCH_NAMES
  const options = stack.map(({ layer: l, count }) => ({ value: l.id, label: `${l.name} · ${count}`, icon: <LayerGlyph color={l.color} /> }))
  const shown = lines.slice(0, RUN_LINES)
  const rest = lines.slice(RUN_LINES)

  const footer = (
    <>
      <Button onClick={close}>Cancel</Button>
      <Button variant="primary" shortcut="Enter" onClick={wrap}>
        Wrap
      </Button>
    </>
  )

  return (
    <Dialog open onClose={close} title={dialogTitle(plan.inside.length)} width={560} footer={footer} className="wrap-dialog">
      <div className="wrap" ref={root} data-wrap-dialog="">
        <p className="wrap__head" data-wrap-head="">
          {head.before}
          {head.more && (
            <Tooltip content={head.everyName}>
              <span className="wrap__more" tabIndex={0}>
                {head.more}
              </span>
            </Tooltip>
          )}
          {head.after}
        </p>

        <div className="wrap__row wrap__row--kinds">
          <span className="wrap__label" id={`${labels}-kind`}>
            What is it?
          </span>
          <div className="wrap__control">
            {entry && (
              <div className="wrap__chosen" data-wrap-chosen="" aria-live="polite">
                <Picture entry={entry} />
                <span className="wrap__chosen-name">{chosenName(entry)}</span>
              </div>
            )}
            <KindChooser entries={entries} theme={theme} chosen={choice} onChoose={choose} grid={hasArtwork(entries)} label="What is it?" emptySearchRef={emptySearch} />
          </div>
        </div>

        <div className="wrap__row">
          <span className="wrap__label" id={`${labels}-name`}>
            Name
          </span>
          <div className="wrap__control">
            <TextField
              ref={nameField}
              value={name}
              onChange={(text) => {
                named.current = text.trim() !== ''
                setName(text)
              }}
              onFocus={(e) => e.currentTarget.select()}
              onBlur={() => {
                // Emptied, it is the kind's own text again.
                if (name.trim() === '') setName(ownText(entry))
              }}
              aria-labelledby={`${labels}-name`}
              maxLength={200}
              autoComplete="off"
              spellCheck={false}
              data-wrap-name=""
            />
          </div>
        </div>

        {stack.length > 1 && (
          <div className="wrap__row">
            <span className="wrap__label" id={`${labels}-layer`}>
              It stands on
            </span>
            <div className="wrap__control" data-wrap-layers="">
              {asSwitch ? (
                <Segmented aria-label="It stands on" value={plan.layerId} onChange={setLayer} options={options} />
              ) : (
                <Select aria-label="It stands on" value={plan.layerId} onChange={setLayer} options={options} />
              )}
              <p className="wrap__hint" data-wrap-layers-hint="">
                {layersSentence(plan.inside.length, stack.length)}
              </p>
            </div>
          </div>
        )}

        {shown.length > 0 && (
          <div className="wrap__row">
            <span className="wrap__label">{basic ? 'Connectors' : 'For a run'}</span>
            <div className="wrap__control">
              <ul className="wrap__lines" data-wrap-run="">
                {shown.map((line) => (
                  <li key={line}>{line}</li>
                ))}
                {rest.length > 0 && (
                  <li>
                    <Tooltip content={rest.join(' ')}>
                      <span className="wrap__more" tabIndex={0}>
                        and {rest.length} more
                      </span>
                    </Tooltip>
                  </li>
                )}
              </ul>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  )
}
