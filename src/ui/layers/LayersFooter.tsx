import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { keyWord } from '../../commands/registry'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { Button, Field, Kbd, Slider, Switch, Tooltip } from '../kit'
import { chordOf } from '../rail/run'
import {
  FADE_SETTING,
  focusSwitchLabel,
  focusSwitchTooltip,
  modClickLabel,
  spreadLabel,
  tickedLayers,
  VIEW_3D_SETTINGS,
  viewSettingsOpen,
} from './layerMath'
import type { FoldChoice } from './layerMath'
import {
  beginSpread,
  endSpread,
  setDive,
  setLayerFocus,
  setReveal,
  setSpread,
  SPREAD_MAX,
  SPREAD_STEP,
  toggleSheets,
} from './layerOps'
import { SheetSlider } from './SheetSlider'
import { readSheets, SHEETS_OFF, sheetsScope, sheetsText, sheetsTooltip, sheetTargets, slideSheets } from './sheetSolid'
import { useTicks } from './ticks'

const MOD_CLICK = modClickLabel(keyWord('Mod'))
/**
 * Tooltip of the hint beside the Focus switch; the shortcut shown with it is `layer.focusToggle`. The click with
 * Cmd or Ctrl ticks a layer, and Focus works on the ticked layers.
 */
const FOCUS_HINT = `${MOD_CLICK} a layer to tick it. Dimming works on the ticked layers when any are ticked. This shortcut adds the active layer to the layers that stay bright, or takes it out`

/**
 * How the stack as a whole is shown.
 *
 * Focus (which layers are worked on) does the same in both views and is always there. The rest only shows
 * in the 3D view: how far apart the layers are, their sheets, and what zooming in from above does (two
 * switches that work side by side: a layer fades as the camera goes through it, and the layers below wait
 * out of sight until the camera gets to them). Those sit under a heading that says so, and in the 2D view,
 * where they change nothing on the stage, they are folded to that one line: the room goes to the layers
 * and to the properties. The line opens them there too, to set the 3D view up before going to it.
 */
export function LayersFooter() {
  const viewMode = useUI((s) => s.viewMode)
  const spacing = useDoc((s) => s.doc.settings.layerSpacing)
  const sheets = useDoc((s) => s.doc.settings.showLayerPlanes)
  const focused = useUI((s) => s.focusLayerIds.length)
  const focus = focused > 0
  const ticked = useTicks((s) => s.ids.length)
  const dive = useUI((s) => s.dive)
  const reveal = useUI((s) => s.reveal)
  // The one slider for the sheets: the ticked layers when any are ticked, else every layer of the open diagram.
  const layers = useDoc((s) => s.doc.layers)
  const tickedIds = useTicks((s) => s.ids)
  const tickedNow = tickedLayers(layers, tickedIds)
  const sheetsOf = readSheets(tickedNow.length > 0 ? tickedNow : layers)
  const scope = sheetsScope(tickedNow.length)

  /** What the user did with the fold in each view; until then the view decides. */
  const [choice, setChoice] = useState<FoldChoice>({})
  const open = viewSettingsOpen(viewMode, choice)
  const settingsId = useId()

  const closer = chordOf('layer.spreadLess')
  const apart = chordOf('layer.spreadMore')

  return (
    <div className="layers__foot">
      <div className="layers__toggle">
        <Switch
          checked={focus}
          onChange={setLayerFocus}
          label={
            <Tooltip content={focusSwitchTooltip(ticked, focused)} shortcut={chordOf('layer.focus')}>
              <span data-layers="focus-label">{focusSwitchLabel(ticked, focused)}</span>
            </Tooltip>
          }
        />
        <Tooltip content={FOCUS_HINT} shortcut={chordOf('layer.focusToggle')}>
          <span className="layers__hint" data-layers="focus-hint">
            {MOD_CLICK} ticks layers
          </span>
        </Tooltip>
      </div>
      <div className="layers__3d" data-layers="view-settings">
        <h3 className="layers__3d-head">
          <Button
            size="sm"
            variant="ghost"
            className="layers__3d-toggle"
            icon={<ChevronDown />}
            aria-expanded={open}
            aria-controls={settingsId}
            onClick={(e) => {
              setChoice({ ...choice, [viewMode]: !open })
              // The kit leaves the keyboard on a control that says it is expanded, as on one whose menu is
              // open. This is a fold, not a menu: after a click with the pointer the keyboard goes back to
              // the stage, as it does from any docked control (Space plays, Enter edits). From the keyboard
              // the focus stays, so Enter folds again and Tab goes on to the settings.
              if (e.detail > 0 && !e.currentTarget.matches(':focus-visible')) e.currentTarget.blur()
            }}
          >
            {VIEW_3D_SETTINGS}
          </Button>
        </h3>
        {/* Kept mounted while folded: a drag of the slider or a held key ends where it began. */}
        <div id={settingsId} className="layers__3d-body" hidden={!open}>
          <Tooltip
            content={
              closer && apart ? (
                <>
                  At least how far apart the layers stand in the 3D view. A tall shape gets more space. Closer <Kbd chord={closer} />, further apart
                </>
              ) : (
                'At least how far apart the layers stand in the 3D view. A tall shape gets more space'
              )
            }
            shortcut={closer && apart ? apart : undefined}
          >
            <div className="layers__spread">
              {/* One line, like the switches under it: the name, the track, the distance. */}
              <Field label="Spread">
                <Slider
                  value={spacing}
                  min={0}
                  max={SPREAD_MAX}
                  step={SPREAD_STEP}
                  format={spreadLabel}
                  onChange={setSpread}
                  // A whole drag (or a held arrow key) is one undo step.
                  onChangeStart={beginSpread}
                  onChangeEnd={endSpread}
                />
              </Field>
            </div>
          </Tooltip>
          <Switch
            checked={sheets}
            onChange={toggleSheets}
            label={
              <Tooltip content="Draw each layer as a sheet in the 3D view" shortcut={chordOf('view.sheets')}>
                <span>Show sheets</span>
              </Tooltip>
            }
          />
          {/*
            How solid the sheets are, all at once: every layer, or the ticked ones (the line then says how many).
            Greyed while "Show sheets" is off: no sheet is drawn then, and the tooltip says how to bring them back.
          */}
          <Tooltip content={sheets ? sheetsTooltip(tickedNow.length) : SHEETS_OFF}>
            <div className="layers__sheets" data-layers="sheets" data-mixed={sheetsOf.mixed || undefined} data-off={!sheets || undefined}>
              <Field label={scope ?? 'Sheets'}>
                <SheetSlider
                  position={sheetsOf.position}
                  text={sheetsText(sheetsOf)}
                  label={scope ? `How solid the sheets of the ${scope === '1 layer' ? 'ticked layer' : `${tickedNow.length} ticked layers`} are` : 'How solid every sheet is'}
                  onChange={(next) => slideSheets(sheetTargets(), next)}
                  off={!sheets}
                />
              </Field>
            </div>
          </Tooltip>
          <Switch
            checked={dive}
            onChange={setDive}
            label={
              <Tooltip
                content="In the 3D view, a layer fades to a ghost as you zoom down through it"
                shortcut={chordOf('view.dive')}
              >
                <span>{FADE_SETTING}</span>
              </Tooltip>
            }
          />
          <Switch
            checked={reveal}
            onChange={setReveal}
            label={
              <Tooltip
                content="In the 3D view, looking down shows only the top layer at first. Each layer below appears when you zoom in far enough to reach it"
                shortcut={chordOf('view.reveal')}
              >
                <span>Reveal lower layers as you zoom in</span>
              </Tooltip>
            }
          />
        </div>
      </div>
    </div>
  )
}
