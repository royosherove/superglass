import { useEffect, useMemo, useReducer } from 'react'
import { nameInMarksWhole } from '../../api/labelSaid'
import { LAYERS_APART_HINT, LAYERS_APART_TITLE } from '../../commands/defs/layersApartWords'
import { ICON_SET, NEXT_ICON_SET } from '../../commands/defs/themeWords'
import { hasOwnCanvas, ONLY_THIS_DIAGRAM, setCanvasColour, turnOnlyThisDiagram, whyNotOnlyThis } from '../../commands/canvasColour'
import { DRAWS_BY_HAND, drawsByHand } from '../../freehand/words'
import { backgroundOf, seenOnItsOwn } from '../../model/backgroundOf'
import { BACKGROUNDS, conceptById } from '../../model/defaults'
import { isInsideSubDiagram } from '../../model/diagrams'
import { canvasRun } from '../../model/fillRun'
import type { RunInSeat } from '../../model/fillRun'
import { shapeThemeOf } from '../../model/themes'
import type { LabelMode } from '../../model/types'
import { CANVAS_COLOUR } from '../../scene/overlay/showProperties'
import { useDoc } from '../../store/docStore'
import { ColorField, cx, Field, NumberField, Row, Section, Segmented, Select, Slider, Swatch, Switch } from '../kit'
import type { SegmentedOption } from '../kit'
import { endGesture, patchSettings, setFlowSpeed, setShowCounters } from './edits'
import { useRegistryVersion } from '../rail/run'
import { chordOf, oneUndoStep } from './bind'
import { BrandRow } from './BrandRow'
import { CanvasPictureRow } from './CanvasPictureRow'
import { CanvasRunRow } from './CanvasRunRow'
import { Lead, Tip } from './fields'
import { GridLookRow } from './GridLookRow'
import { KeptSection } from './KeptSection'
import { LABEL_MODES } from './options'
import { shapesWithOwnLabel } from '../look/edits'
import { labelsSayWithOwn } from '../look/words'
import { PictureStrip } from './pictures'
import { quick, runOr } from './quickActions'
import { LookSection } from './RunSections'
import { SavedViews } from './SavedViews'
import { useChooserSets } from '../extend/icons/sets'
import { StepBackRow } from '../dimLevel/StepBackRow'
import { themeSamples } from './shapeThemes'

/**
 * What the panel shows while nothing is selected: settings of the diagram as a whole (the shape theme first:
 * it changes the most), of its data flow, and the saved camera views.
 *
 * The theme, the canvas and the data flow are settings of the document: every diagram in it uses them. While
 * the diagram inside a shape is open the panel's header names that diagram, so the panel says whose the
 * settings are (`WholeDocumentNote`). The saved views really are the open diagram's own, and so is the canvas
 * colour where "Only this diagram" is on.
 *
 * The data flow is the Basic interface's. AI factory neither draws it nor steps it (docs/design/ai-factory-core.md,
 * 1.5), so there its section is not in the panel at all: nothing offers its settings or speaks of it. What AI
 * factory says of the factory as a whole comes first in the panel instead (RunSections.tsx), and the theme and
 * the canvas follow it under a title of their own, "Look of the diagram".
 */

const LABEL_MODE_OPTIONS: Array<SegmentedOption<LabelMode>> = LABEL_MODES.map(({ value, label }) => ({ value, label }))

interface DiagramSectionsProps {
  /** Nothing is selected. */
  shown: boolean
  /** The interface is AI factory: no data flow, and the theme and the canvas under a title of their own. */
  factory: boolean
}

export function DiagramSections({ shown, factory }: DiagramSectionsProps) {
  const off = cx(!shown && 'insp-off')
  return (
    <>
      {factory ? (
        <LookSection title="Look of the diagram" after="Diagram" shown={shown}>
          {shown && <ShapeTheme />}
          {shown && <BrandRow />}
          {shown && <StepBackRow />}
          {shown && <Canvas />}
        </LookSection>
      ) : (
        shown && (
          <Lead>
            <ShapeTheme />
            <BrandRow />
            <Canvas />
          </Lead>
        )
      )}
      {!factory && (
        <KeptSection fold="flow-diagram" title="Data flow" className={off}>
          {shown && <FlowSettings />}
        </KeptSection>
      )}
      <Section title="Saved views" collapsible className={off}>
        {shown && <SavedViews />}
      </Section>
    </>
  )
}

/**
 * Says, while the diagram inside a shape is open, that the settings are not that diagram's alone. The panel
 * puts it under its header, outside what scrolls: the header names the open diagram at every scroll position,
 * so this has to be in view wherever a document-wide setting is being changed.
 */
export function WholeDocumentNote() {
  const documentName = useDoc((s) => (isInsideSubDiagram(s.doc) ? s.doc.name : null))
  const ownCanvas = useDoc((s) => seenOnItsOwn(s.doc))
  if (documentName === null) return null
  return (
    <p className="insp-note insp__scope" data-testid="whole-document-note">
      {ownCanvas ? `${CANVAS_COLOUR} is for this diagram alone. The other` : 'These'} settings are for the whole document, {nameInMarksWhole(documentName)}: every
      diagram in it uses them. Saved views belong to this diagram.
    </p>
  )
}

/**
 * The shape theme: which set of pictures the concept shapes are drawn with. A few of the chosen theme's
 * pictures are shown under the field, on the diagram's own background, so a theme can be judged before the
 * whole diagram changes its clothes.
 */
function ShapeTheme() {
  const themeId = useDoc((s) => shapeThemeOf(s.doc))
  const byHand = useDoc((s) => drawsByHand(s.doc.settings.shapeTheme))
  const background = useDoc((s) => backgroundOf(s.doc))
  // Themes can be added while the app runs (`registerShapeTheme`), and the registry has no way to say so. They
  // are few, so the list is simply read on every render, and once more whenever the field is about to be used.
  const [, readAgain] = useReducer((count: number) => count + 1, 0)
  const themes = useChooserSets(themeId)
  const theme = themes.find((t) => t.id === themeId)
  const samples = themeSamples(themeId)
  const next = chordOf('theme.next')
  const select = (
    <Select value={themeId} options={themes.map((t) => ({ value: t.id, label: t.name }))} onChange={quick.shapeTheme} />
  )
  return (
    <>
      <Field label={ICON_SET} hint={theme?.description || undefined}>
        <span className="insp-tip" onPointerDownCapture={readAgain} onFocusCapture={readAgain}>
          {/* Choosing from the list has no key of its own; stepping to the next theme has. */}
          {next ? (
            <Tip text={NEXT_ICON_SET} shortcut={next}>
              {select}
            </Tip>
          ) : (
            select
          )}
        </span>
      </Field>
      <PictureStrip
        nodes={samples}
        background={background}
        size={36}
        label={`A few shapes in ${theme?.name ?? 'this theme'}`}
        name={(node) => conceptById(node.concept)?.name ?? node.label}
      />
      <p className="insp-note">{byHand ? DRAWS_BY_HAND : 'Changes how concept shapes are drawn. Your diagram stays as it is.'}</p>
    </>
  )
}

/** The gradient that is seen on the canvas, asked again where the settings of the drawing changed; nothing where the canvas is one colour. */
function useCanvasRun(): RunInSeat | undefined {
  const settings = useDoc((s) => s.doc.settings)
  const ownCanvas = useDoc((s) => seenOnItsOwn(s.doc))
  return useMemo(() => (ownCanvas ? undefined : canvasRun(settings)), [settings, ownCanvas])
}

/**
 * Whether the canvas colour is of this diagram alone: there only while the diagram inside a shape is open. It waits
 * under a look of the drawing, which colours every diagram, and says so.
 */
function OnlyThisDiagram() {
  const inside = useDoc((s) => isInsideSubDiagram(s.doc))
  const own = useDoc((s) => hasOwnCanvas(s.doc))
  const waits = useDoc((s) => whyNotOnlyThis(s.doc))
  if (!inside) return null
  return (
    <Field label={ONLY_THIS_DIAGRAM} hint={waits}>
      <Tip text="Give this diagram a canvas colour of its own">
        <Switch checked={own} disabled={waits !== undefined} aria-label={ONLY_THIS_DIAGRAM} onChange={turnOnlyThisDiagram} />
      </Tip>
    </Field>
  )
}

function Canvas() {
  useEffect(() => endGesture, [])
  // The keys in the tips of the grid's two switches follow what a typed letter does: drawn again when that changes.
  useRegistryVersion()
  const background = useDoc((s) => backgroundOf(s.doc))
  const gridSize = useDoc((s) => s.doc.settings.gridSize)
  const showGrid = useDoc((s) => s.doc.settings.showGrid)
  const snapToGrid = useDoc((s) => s.doc.settings.snapToGrid)
  const showShadows = useDoc((s) => s.doc.settings.showShadows)
  const layersApart = useDoc((s) => s.doc.settings.layersApart === true)
  const labelMode = useDoc((s) => s.doc.settings.labelMode)
  const ownLabels = useDoc((s) => shapesWithOwnLabel(s.doc))
  const labelsDo = LABEL_MODES.find((m) => m.value === labelMode)?.hint
  const current = background.toLowerCase()
  // While the canvas has a gradient the row shows its two colours in the place of the one.
  const run = useCanvasRun()

  return (
    <>
      {run ? (
        <CanvasRunRow run={run} />
      ) : (
        <Field label={CANVAS_COLOUR} stack>
          <Row gap={2} className="insp-swatches">
            {BACKGROUNDS.map((preset) => (
              <Swatch
                key={preset.id}
                color={preset.color}
                label={preset.name}
                selected={preset.color.toLowerCase() === current}
                onClick={() => runOr(`view.background.${preset.id}`, () => setCanvasColour(preset.color))}
              />
            ))}
            <ColorField
              label={CANVAS_COLOUR}
              value={background}
              swatches={BACKGROUNDS}
              showValue
              align="end"
              onChange={setCanvasColour}
              {...oneUndoStep}
            />
          </Row>
        </Field>
      )}
      <OnlyThisDiagram />
      <CanvasPictureRow />
      <Field label="Grid size">
        <NumberField
          aria-label="Grid size"
          value={gridSize}
          min={5}
          max={200}
          step={5}
          precision={0}
          onChange={(size) => patchSettings({ gridSize: size })}
          {...oneUndoStep}
        />
      </Field>
      <Field label="Show grid">
        <Tip text="Draw the grid on the active layer" shortcut={chordOf('view.grid')}>
          <Switch checked={showGrid} aria-label="Show grid" onChange={(on) => patchSettings({ showGrid: on })} />
        </Tip>
      </Field>
      {showGrid && <GridLookRow />}
      <Field label="Snap to grid">
        <Tip text="Shapes land on grid lines when you move or resize them" shortcut={chordOf('view.snap')}>
          <Switch checked={snapToGrid} aria-label="Snap to grid" onChange={(on) => patchSettings({ snapToGrid: on })} />
        </Tip>
      </Field>
      <Field label="Shadows">
        <Tip text="Shapes cast soft shadows in the 3D view" shortcut={chordOf('view.shadows')}>
          <Switch checked={showShadows} aria-label="Shadows" onChange={(on) => patchSettings({ showShadows: on })} />
        </Tip>
      </Field>
      <Field label={LAYERS_APART_TITLE}>
        <Tip text={LAYERS_APART_HINT} shortcut={chordOf('view.layersApart')}>
          <Switch checked={layersApart} aria-label={LAYERS_APART_TITLE} onChange={(on) => patchSettings({ layersApart: on ? true : undefined })} />
        </Tip>
      </Field>
      <Field label="Labels" stack hint={labelsDo && labelsSayWithOwn(labelsDo, ownLabels)}>
        <Segmented
          fill
          value={labelMode}
          options={LABEL_MODE_OPTIONS}
          onChange={(mode) => patchSettings({ labelMode: mode })}
        />
      </Field>
    </>
  )
}

function FlowSettings() {
  useEffect(() => endGesture, [])
  const speed = useDoc((s) => s.doc.settings.sim.speed)
  const maxPackets = useDoc((s) => s.doc.settings.sim.maxPackets)
  const showCounters = useDoc((s) => s.doc.settings.sim.showCounters)

  return (
    <>
      <Field label="Speed">
        <Tip text="How fast all data flows">
          {/* A way of watching, not an edit: like the transport bar it files no undo step (see edits.ts). */}
          <Slider
            aria-label="Data flow speed"
            min={0.25}
            max={4}
            step={0.25}
            value={speed}
            format={(v) => `${v}×`}
            onChange={setFlowSpeed}
          />
        </Tip>
      </Field>
      <Field label="Packet limit" hint="The most packets on the move at once.">
        <NumberField
          aria-label="Packet limit"
          value={maxPackets}
          min={10}
          max={20000}
          step={50}
          precision={0}
          onChange={(limit) => patchSettings({ sim: { maxPackets: limit } })}
          {...oneUndoStep}
        />
      </Field>
      <Field label="Show counters" hint="Count the packets each shape handles.">
        <Tip text="Show a counter on every shape while data flows" shortcut={chordOf('flow.counters')}>
          <Switch checked={showCounters} aria-label="Show counters" onChange={setShowCounters} />
        </Tip>
      </Field>
    </>
  )
}
