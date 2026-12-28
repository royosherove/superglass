import { Ellipsis, Eye, EyeOff, Focus, GripVertical, Lock, LockOpen } from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, MouseEvent, PointerEvent, RefObject } from 'react'
import { HIDE_LAYER_HERE_HINT } from '../../commands/defs/layerHide'
import { keyWord } from '../../commands/registry'
import { LAYER_COLORS, PALETTE } from '../../model/defaults'
import { layerById } from '../../model/layers'
import type { ID, Layer } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Checkbox, ColorField, cx, IconButton, isImeKey, MenuButton, TextField, Tooltip } from '../kit'
import type { ColorSwatch } from '../kit'
import { useNameDraft } from '../nameDraft'
import { chordOf, useRegistryVersion } from '../rail/run'
import { CutPin } from './CutPin'
import { eyeClickWasDrag, followEyeDrag } from './eyeDrag'
import {
  ABOVE_CUT_TOOLTIP,
  countText,
  countTooltip,
  FADED_TOOLTIP,
  focusMarkerTooltip,
  GROUND_TOOLTIP,
  layerRowId,
  nameTooltip,
  HIDDEN_HERE_LABEL,
  rowSummary,
  WAITING_LABEL,
  WAITING_TOOLTIP,
} from './layerMath'
import type { RowCut, RowDive, RowFloor, RowFocus } from './layerMath'
import { CLICK_FOCUSES } from './focusWords'
import { useDeletingKeyName } from './keyTakes'
import { layerMenuItems } from './layerMenu'
import { RowSheet } from './SheetSlider'
import { showsSheetTint } from './sheetTint'
import { SheetTintSlider } from './SheetTintSlider'
import { solidSummary, solidTag, useSheetRows } from './sheetSolid'
import {
  activateForMenu,
  commitRename,
  endRename,
  recolorLayer,
  renameLayer,
  toggleLayerLocked,
  toggleLayerVisible,
  toggleSolo,
} from './layerOps'
import { setTick, tickRunTo } from './ticks'

const LAYER_COLOR_NAMES = ['Layer blue', 'Layer green', 'Layer amber', 'Layer rose', 'Layer violet', 'Layer lime']

/** The tints new layers are given, then the general palette. */
const SWATCHES: ColorSwatch[] = [
  ...LAYER_COLORS.map((color, i) => ({ id: `layer-${i}`, name: LAYER_COLOR_NAMES[i] ?? `Layer colour ${i + 1}`, color })),
  ...PALETTE,
]

const SOLO_KEY = keyWord('Alt')
/**
 * Tooltip of a row's box: what ticking is for, said once where the pointer finds it. Sheets and their sliders are
 * the 3D view's (`spatial`): the flat view draws no sheet and shows no slider, so there the box promises none.
 */
function tickTooltip(spatial: boolean): string {
  return `Tick layers to focus on those, ${spatial ? 'to set their sheets with one slider, ' : ''}or to merge, hide, lock or delete them together`
}
/** Tooltip of the tag on a row whose sheet is not see-through. */
const SHEET_TAG_TOOLTIP =
  'How solid this layer’s sheet is in the 3D view. The slider is under the row of the layer you work on, in the 3D view; “Sheet sliders” above the list shows one under every layer'

export interface LayerRowProps {
  layer: Layer
  /** New shapes go on this layer. */
  active: boolean
  /** Its box is ticked: it is one of the layers the bar under the list works on. */
  ticked: boolean
  /** The ground layer. */
  ground: boolean
  /** True when solo is showing this layer on its own. */
  alone: boolean
  /** While layers are in focus: whether this is one of them ('in') or one of the dimmed rest ('out'). */
  focus: RowFocus
  /** How many layers are in focus. */
  focused: number
  /**
   * What the 3D camera's zoom has done to this layer: zoomed through it and left it as a ghost ('faded'), or
   * not reached it yet, so that it is still to appear ('waiting').
   */
  dive: RowDive
  /**
   * What the cut has to do with this layer: the cut is at it ('at': the row carries the pin), or it is one of the
   * layers above the cut, which are not on the stage ('above': the row is muted).
   */
  cut: RowCut
  /** The layer is hidden in this window (`rowHiddenHere`): the row says so in one mark, in place of any other reason why it is not showing. */
  hiddenHere?: boolean
  /** The row is the topmost that a cut leaves, and the cut has taken layers away: a thin rule above the row parts them from what is shown. */
  cutRule: boolean
  /** On the row of the layer of the cut: the layers beside it that show, for the words of the row. */
  cutMates?: readonly string[]
  /** The row among the rows of its storey (`rowFloors`): it bears its part of the bracket that joins them. Null for a layer alone on its storey. */
  floor?: RowFloor<Layer> | null
  /** Shapes on the layer, and how many of them are selected. */
  count: number
  selected: number
  /** While "show only" is on: how many of the layer's shapes are shown. Null while everything is. */
  shown: number | null
  renaming: boolean
  /** True while the row is in hand, being dragged to a new place. */
  dragging: boolean
  /** How far the row is from its resting place, in px: carried by the pointer, or stepping aside for the row in hand. */
  shift: number
  /** The list the row sits in: a rename started from its keyboard hands the keyboard back to it. */
  listRef: RefObject<HTMLElement | null>
  onPointerDown: (e: PointerEvent<HTMLElement>, id: ID) => void
  onContextMenu: (e: MouseEvent<HTMLElement>, id: ID) => void
}

/**
 * One layer in the panel: colour, name, what state it is in, shape count, eye, lock and its options menu.
 * To assistive technology it is a row of the layers grid: the name is its header and every control sits in a
 * cell of its own (the cells have no box: the row lays their contents out itself).
 */
export const LayerRow = memo(function LayerRow({
  layer,
  active,
  ticked,
  ground,
  alone,
  focus,
  focused,
  dive,
  cut,
  hiddenHere = false,
  cutRule,
  cutMates,
  floor = null,
  count,
  selected,
  shown,
  renaming,
  dragging,
  shift,
  listRef,
  onPointerDown,
  onContextMenu,
}: LayerRowProps) {
  // The row is memoised, so it follows the registry itself to keep the shortcuts in its tooltips current.
  useRegistryVersion()
  const id = layer.id
  /** True when the name does not fit: only then is it worth a tooltip. Checked as the pointer arrives. */
  const [clipped, setClipped] = useState(false)
  /** True when the "ground" tag has given its room to the name: the name's tooltip then says what the tag would. */
  const [tagGone, setTagGone] = useState(false)
  const deletingKey = useDeletingKeyName(id)
  const eyeLabel = alone
    ? 'Only this layer is showing. Click to bring the others back'
    : `${layer.visible ? 'Hide' : 'Show'} layer. ${SOLO_KEY}-${CLICK_FOCUSES}`
  // The layer hotkeys act on the active layer, so only its row can honestly show them.
  const keys = (command: string) => (active ? chordOf(command) : undefined)
  /** How solid its sheet is, in the two words that fit beside a name; nothing for a see-through one. */
  const sheet = solidTag(layer)
  /** Sheets are drawn in the 3D view only: the slider under a row is there only. */
  const spatial = useUI((s) => s.viewMode === '3d')
  /**
   * Its slider is under the row: the layer being worked on, or every layer while "Sheet sliders" is on, or a
   * layer a press has just taken the work from, until the pointer has left the list (`keepSheetLine`).
   */
  const slider = useSheetRows((s) => s.every || active || s.kept.includes(id)) && spatial

  return (
    <>
      <div
        role="row"
        id={layerRowId(id)}
        data-layer-row={id}
        aria-label={rowSummary(layer.name, count, { hidden: !layer.visible, locked: layer.locked, ground, ticked, cut, hiddenHere, sheet: solidSummary(layer), beside: floor?.beside?.name, cutMates })}
        aria-selected={active}
        aria-current={active || undefined}
        className={cx(
          'layers__row',
          active && 'is-active',
          ticked && 'is-ticked',
          !layer.visible && 'is-hidden',
          focus === 'in' && 'is-focused',
          focus === 'out' && 'is-unfocused',
          dive === 'faded' && 'is-faded',
          (dive === 'waiting' || hiddenHere) && 'is-waiting',
          cut === 'above' && 'is-cut',
          cut === 'at' && 'is-cut-at',
          cutRule && 'has-cut-rule',
          dragging && 'is-dragging',
        )}
        data-ticked={ticked || undefined}
        data-focus={focus ?? undefined}
        data-dive={dive ?? undefined}
        data-cut={cut ?? undefined}
        data-hidden-here={hiddenHere || undefined}
        // The mark of the active row is in its layer's own colour, as its sheet on the stage is (layers.css).
        style={{ '--layer-color': layer.color, transform: shift !== 0 ? `translateY(${shift}px)` : undefined } as CSSProperties}
        onPointerDown={(e) => onPointerDown(e, id)}
        onContextMenu={(e) => onContextMenu(e, id)}
      >
        {/* The row's part of the bracket that joins the rows of one storey: paint alone, down through the line of a slider under the row (layers.css). */}
        {floor && <span className="layers__floor" aria-hidden="true" data-floor={floor.place} data-over-line={(slider && !dragging && floor.place !== 'last') || undefined} />}
        {/* Where a finger takes hold of the row to drag it: shown on touch screens only (see layers.css). */}
        <span className="layers__grip" aria-hidden="true" data-layers="grip">
          <GripVertical />
        </span>
        {/* The box: ticks this layer. With Shift it ticks the run from the row ticked last, as a click on the row does. */}
        <span
          role="gridcell"
          className="layers__cell"
          onClickCapture={(e) => {
            if (!e.shiftKey) return
            e.preventDefault()
            e.stopPropagation()
            tickRunTo(id)
          }}
        >
          <Tooltip content={tickTooltip(spatial)}>
            <span className="layers__quiet layers__tickbox" data-layers="tick">
              <Checkbox
                className="layers__tick"
                checked={ticked}
                onChange={(on) => setTick(id, on)}
                aria-label={`Tick ${layer.name.trim() || 'this layer'}`}
              />
            </span>
          </Tooltip>
        </span>
        <span role="gridcell" className="layers__cell">
          <ColorField
            size="sm"
            className="layers__quiet"
            label="Layer colour"
            value={layer.color}
            swatches={SWATCHES}
            onChange={(color) => recolorLayer(id, color)}
            onChangeStart={() => useDoc.getState().begin()}
            onChangeEnd={() => useDoc.getState().commit()}
          >
            {spatial && showsSheetTint(layer) && <SheetTintSlider layer={layer} />}
          </ColorField>
        </span>
        <span role="rowheader" className="layers__cell">
          {renaming ? (
            <RenameField layer={layer} listRef={listRef} />
          ) : (
            // The name and the tag of the ground layer share a line while both fit. A name that would be cut takes
            // the tag's room: the tag goes to a second line, which is out of sight (see layers.css).
            <span className="layers__title">
              <Tooltip content={nameTooltip(layer.name, clipped, ground && tagGone, deletingKey)}>
                <span
                  className="layers__name"
                  onDoubleClick={() => renameLayer(id)}
                  onPointerEnter={(e) => {
                    const el = e.currentTarget
                    const tag = el.parentElement?.querySelector<HTMLElement>('.layers__tag')
                    setClipped(el.scrollWidth > el.clientWidth)
                    setTagGone(!!tag && tag.offsetTop >= el.offsetTop + el.offsetHeight)
                  }}
                >
                  {layer.name}
                </span>
              </Tooltip>
              {ground && (
                <Tooltip content={GROUND_TOOLTIP}>
                  <span className="layers__tag">ground</span>
                </Tooltip>
              )}
            </span>
          )}
          {dive === 'faded' && !renaming && (
            <Tooltip content={FADED_TOOLTIP}>
              <span className="layers__tag layers__dive">faded</span>
            </Tooltip>
          )}
          {dive === 'waiting' && !renaming && (
            <Tooltip content={WAITING_TOOLTIP}>
              <span className="layers__tag layers__dive">{WAITING_LABEL}</span>
            </Tooltip>
          )}
          {hiddenHere && !renaming && (
            <Tooltip content={HIDE_LAYER_HERE_HINT}>
              <span className="layers__tag layers__dive">{HIDDEN_HERE_LABEL}</span>
            </Tooltip>
          )}
          {cut === 'above' && !hiddenHere && !renaming && (
            <Tooltip content={ABOVE_CUT_TOOLTIP}>
              <span className="layers__tag layers__dive">not showing</span>
            </Tooltip>
          )}
          {/* A row with the slider under it needs no tag; every other row says how solid its sheet is. */}
          {sheet && !slider && !renaming && (
            <Tooltip content={SHEET_TAG_TOOLTIP}>
              <span className="layers__tag layers__dive" data-layers="sheet-tag">
                {sheet}
              </span>
            </Tooltip>
          )}
          {focus === 'in' && (
            <Tooltip content={focusMarkerTooltip(focused)} shortcut={keys('layer.focusToggle')}>
              <span className="layers__focus">
                <Focus aria-hidden="true" />
                <span className="layers__sr">Bright</span>
              </span>
            </Tooltip>
          )}
          <Tooltip content={countTooltip(count, selected, shown)}>
            <span className={cx('layers__count', selected > 0 && 'has-selection')} data-shown={shown ?? undefined}>
              <span aria-hidden="true">{countText(count, shown)}</span>
              <span className="layers__sr">{countTooltip(count, selected, shown)}</span>
            </span>
          </Tooltip>
        </span>
        {/* The pin of the cut: where to let go of a held layer to keep the view, and what takes a pinned cut away. */}
        {cut === 'at' && (
          <span role="gridcell" className="layers__cell">
            <CutPin layerId={id} name={layer.name} where="row" />
          </span>
        )}
        <span role="gridcell" className="layers__cell">
          <IconButton
            size="sm"
            className="layers__quiet layers__eye"
            icon={layer.visible ? <Eye /> : <EyeOff />}
            label={eyeLabel}
            shortcut={keys(alone ? 'layer.solo' : 'layer.toggleVisible')}
            active={alone || undefined}
            // Pressed and dragged down or up the column, every eye it crosses follows this one (./eyeDrag).
            onPointerDown={(e) => followEyeDrag(e.nativeEvent, id)}
            onClick={(e) => {
              if (eyeClickWasDrag()) return
              if (e.altKey) toggleSolo(id)
              else toggleLayerVisible(id)
            }}
          />
        </span>
        <span role="gridcell" className="layers__cell">
          <IconButton
            size="sm"
            className="layers__quiet layers__lock"
            icon={layer.locked ? <Lock /> : <LockOpen />}
            label={layer.locked ? 'Unlock layer' : 'Lock layer'}
            shortcut={keys('layer.toggleLock')}
            active={layer.locked}
            onClick={() => toggleLayerLocked(id)}
          />
        </span>
        {/*
          The row whose menu opens is the active one, however it was opened (a tap, the keyboard on the button). Only
          a click on the button itself: one on an item of the menu also comes by here, and by then its layer may be gone.
        */}
        <span
          role="gridcell"
          className="layers__cell"
          onClick={(e) => {
            if (e.target instanceof Element && e.currentTarget.contains(e.target)) activateForMenu(id)
          }}
        >
          <MenuButton
            size="sm"
            className="layers__more"
            icon={<Ellipsis />}
            label="Layer options"
            align="end"
            items={() => layerMenuItems(id)}
          />
        </span>
      </div>
      {/*
        Its sheet, from see-through to solid: under the row of the layer being worked on, in the 3D view, and
        under every row while "Sheet sliders" is on. The flat view draws no sheet, so there the pane is as it
        always was (a row whose sheet is not see-through says so).
      */}
      {slider && !dragging && <RowSheet layer={layer} active={active} />}
    </>
  )
})

/** The name, being edited in place. Enter (or clicking away) takes what was typed; Escape leaves the name as it stands. */
function RenameField({ layer, listRef }: { layer: Layer; listRef: RefObject<HTMLElement | null> }) {
  /** Whether the list had the keyboard when the rename began (null until the field has mounted). */
  const fromList = useRef<boolean | null>(null)
  const finished = useRef(false)

  useLayoutEffect(() => {
    // Only the first run counts: by the second (development double-invokes effects) the field itself has focus.
    if (fromList.current === null) fromList.current = document.activeElement === listRef.current
  }, [listRef])
  // After the look at who had the keyboard: this takes it.
  const { input, value, onChange, typed } = useNameDraft(layer.name)

  // A layer that is gone takes its open name with it: the field does not come back with the layer.
  useEffect(
    () => () => {
      if (!layerById(useDoc.getState().doc, layer.id)) endRename(layer.id)
    },
    [layer.id],
  )

  const finish = (keep: boolean, byKey: boolean) => {
    // Removing the focused field can fire one more blur; the rename is over by then.
    if (finished.current) return
    finished.current = true
    if (keep && typed !== null) commitRename(layer.id, typed)
    else endRename(layer.id)
    if (byKey && fromList.current) listRef.current?.focus()
  }

  return (
    <TextField
      ref={input}
      size="sm"
      className="layers__rename"
      value={value}
      onChange={onChange}
      aria-label="Layer name"
      maxLength={60}
      spellCheck={false}
      autoComplete="off"
      onBlur={() => finish(true, false)}
      onKeyDown={(e) => {
        // An Enter or an Escape that an input method is using to finish a word is not the end of the rename.
        if (isImeKey(e.nativeEvent)) return
        if (e.key !== 'Enter' && e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        finish(e.key === 'Enter', true)
      }}
    />
  )
}
