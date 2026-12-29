import { ArrowLeftRight, Eraser, Route, SquareSlash } from 'lucide-react'
import { useEffect } from 'react'
import { BEND_ROW, SEVERAL_BARS, THICKNESS, THICKNESS_HINT, thicknessSaid } from '../../commands/defs/sankeyWords'
import { REVERSE_TITLE } from '../../commands/reverseConnectors'
import { backgroundOf } from '../../model/backgroundOf'
import { edgeTextColors, resolveEdgeColor } from '../../model/colors'
import { LINE_COLORS, PALETTE, resolveEdgeFlow } from '../../model/defaults'
import { LINE_MEANINGS } from '../../model/lineMeaning'
import { isLoop, LOOP_LOGIC_KINDS, LOOP_LOGICS, LOOP_WORD, loopLogicOf, NOTHING_SAID } from '../../model/loopLogic'
import type { LoopLogic } from '../../model/loopLogic'
import { connectorTextSize } from '../../model/textSize'
import type { AnchorSide, ArrowHead, EdgeItem, EdgeRouting, ID, NodeItem } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { usePartOnStage } from '../../store/shapeOnStage'
import { useShowBends } from '../connectors/handling/shownBends'
import { RoleLook } from '../connectors/look/RoleLook'
import { useDecisionsAbout } from '../decisions/about'
import { DecisionRows } from '../decisions/DecisionsFold'
import { ExplainSection } from '../explain/ExplainSection'
import { sayLoop } from '../factory/build/loopRuns'
import { InsideField } from '../inside/InsideField'
import { RingPicture } from '../lineSigns/SignPicture'
import { Button, ColorField, cx, Field, IconButton, NumberField, Row, Segmented, Select, Slider, Switch } from '../kit'
import type { SegmentedOption, SelectOption } from '../kit'
import { useAllBands, useAmountOfBands, useBendOfBands } from './bands'
import {
  clearBends,
  endGesture,
  hasPlacedEnds,
  patchEdges,
  pickHeads,
  setEdgeLabel,
  setEdgeRouting,
  setEndPosition,
  setEndSide,
} from './edits'
import type { EndName } from './edits'
import { chordOf, colorProps, oneUndoStep } from './bind'
import { FractionSlider, LABEL_KEYS_CLOSING, LabelField, Tip } from './fields'
import { DASH_OPTIONS } from './dashChoices'
import { HeadGlyph, RoutingGlyph } from './glyphs'
import { layTextColour, NO_TEXT_BACKGROUND, noTextBackgroundIsOn, pressNoTextBackground, textColourShown } from './lineTextColours'
import { MeaningRow } from './meaningRow'
import { common, commonNumber, isMixed, unmix } from './mixed'
import { MovingDashesRow } from './MovingDashesRow'
import {
  ANCHOR_SIDES,
  ARROW_HEADS,
  DASHES,
  EDGE_ROUTINGS,
  hasPosition,
  LINE_WIDTH_RANGE,
  PATH,
  POSITION_STEP,
  positionName,
  SIDES_EXPLAINED,
} from './options'
import type { PartView } from './partNames'
import { PulsingGlowRow } from './PulsingGlowRow'
import { TEXT_SIZE, TextSizeField } from './TextSizeField'
import { quick, runOr } from './quickActions'
import { ConnectorRunBody } from './RunSections'
import { shapeName } from './summary'

/**
 * THE FIELDS OF WHAT A CONNECTOR HAS, each group with no frame round it: no title, no fold, no panel. The list of
 * a connector's parts (connectorParts.tsx) names them, and the right bar (ConnectorSections.tsx) and the dialog
 * of a connector's options each draw their own frame round them.
 */

interface GroupProps {
  edges: EdgeItem[]
  ids: ID[]
}

/** What a part's fields are handed: the selected connectors, which of the two views draws them, and the interface. */
export interface ConnectorBodyProps extends GroupProps {
  view: PartView
  /** The interface is AI factory. */
  factory: boolean
}

/** A part of connectors is about no shape: one list for every drawing of it, so that nothing is reckoned anew. */
const NO_NODES: NodeItem[] = []
const NO_NODE_IDS: readonly ID[] = []

/** In the right bar the explanation keeps its own section (which serves shapes too); a dialog has a frame of its own for it. */
export function ExplainBody({ edges, view }: ConnectorBodyProps) {
  return <ExplainSection nodes={NO_NODES} edges={edges} bare={view === 'dialog'} />
}

export function DecisionsBody({ ids }: ConnectorBodyProps) {
  return <DecisionRows records={useDecisionsAbout(NO_NODE_IDS, ids)} selected />
}

export function RunBody({ ids }: ConnectorBodyProps) {
  return <ConnectorRunBody ids={ids} />
}

/** A segmented control shows nothing as chosen when it is given a value none of its options has. */
const NO_CHOICE = ''

/** The button that gives a connector with a text size of its own the size of its drawing again. */
export const DRAWINGS_TEXT_SIZE = 'Use the drawing’s text size'

/** The row of the two colours of a connector's text, and what its two fields are called. */
export const TEXT_COLOURS = 'Text colours'
export const TEXT_COLOUR = 'Text colour'
export const TEXT_BACKGROUND = 'Text background'

/** The two fields of that row: the property each lays, its swatches, and which answer of `edgeTextColors` it shows for Auto. */
const TEXT_COLOUR_FIELDS = [
  { label: TEXT_COLOUR, property: 'textColor', swatches: LINE_COLORS, shown: 'text' },
  { label: TEXT_BACKGROUND, property: 'textBackground', swatches: PALETTE, shown: 'plate' },
] as const

const ROUTING_OPTIONS: Array<SegmentedOption<EdgeRouting | typeof NO_CHOICE>> = EDGE_ROUTINGS.map(({ value, label, tip }) => ({
  value,
  // "Curved" says what it does where one bow cannot be drawn, as the bar's picker does.
  title: tip ?? label,
  icon: <RoutingGlyph routing={value} />,
}))

function headOptions(at: 'start' | 'end'): Array<SelectOption<ArrowHead>> {
  return ARROW_HEADS.map(({ value, label }) => ({ value, label, icon: <HeadGlyph head={value} at={at} /> }))
}

const START_HEAD_OPTIONS = headOptions('start')
const END_HEAD_OPTIONS = headOptions('end')
const SIDE_OPTIONS: Array<SelectOption<AnchorSide>> = ANCHOR_SIDES.map(({ value, label }) => ({ value, label }))

/** The list's own word for a loop that says nothing: a list chooses among words, and such a loop keeps none. */
const NOT_SAID = 'none'

/**
 * What a loop can say, in the model's order (src/model/loopLogic.ts), each kind with the ring its loop wears, and
 * "Nothing said" last, as the bar's button lists them. The empty choice has no picture, as the one of "When".
 */
const LOOP_OPTIONS: Array<SelectOption<LoopLogic | typeof NOT_SAID>> = [
  ...LOOP_LOGIC_KINDS.map((kind) => ({ value: kind, label: LOOP_LOGICS[kind].words, icon: <RingPicture glyph={LOOP_LOGICS[kind].drawing} tone="plain" /> })),
  { value: NOT_SAID, label: NOTHING_SAID },
]


/* ------------------------------------------------------------------- line */

/** The text on the connectors. In the dialog of a connector's options Enter in it also closes, and the line under it says so. */
export function LineLabel({ edges, ids, view }: ConnectorBodyProps) {
  return (
    <LabelField
      value={common(edges, (e) => e.label)}
      rows={1}
      hint={view === 'dialog' ? LABEL_KEYS_CLOSING : undefined}
      placeholder="Text shown on the connector"
      onCommit={(text) => setEdgeLabel(ids, text)}
    />
  )
}

/**
 * "Loop": what the selected loops say of themselves. A pick lays by `sayLoop`, the one function the bar's button
 * and the commands of the list lay by: every selected loop in one undo step, with what a run reads in AI factory.
 */
function LoopSaid({ edges, ids }: GroupProps) {
  const said = common(edges, (e) => loopLogicOf(e) ?? NOT_SAID)
  return (
    <Field label={LOOP_WORD}>
      <Select
        value={unmix(said, null)}
        options={LOOP_OPTIONS}
        placeholder="Mixed"
        onChange={(next) => sayLoop(ids, next === NOT_SAID ? undefined : next)}
      />
    </Field>
  )
}

/** "Reverse" with its key: the one thing of a line's look that a band of a Sankey has too. */
function ReverseRowButton() {
  return (
    <Button icon={<ArrowLeftRight />} shortcut={chordOf('style.reverse')} onClick={quick.reverse}>
      {REVERSE_TITLE}
    </Button>
  )
}

/**
 * The look of bands of a Sankey. Where the path of a line would stand it says the bend of the band, which is
 * changed on the stage and takes no typing here. A band is as thick as its amount and wears the colours of its
 * Sankey: where the width of a line would stand it says so, with the amount and how to change it, and it
 * offers nothing of a line that a band does not draw.
 */
function BandLook({ edges, essentials }: Pick<GroupProps, 'edges'> & { essentials: boolean }) {
  const amount = useAmountOfBands(edges)
  const bend = useBendOfBands(edges)
  return (
    <>
      <Field label={BEND_ROW}>
        <span className="insp-end__shape">{isMixed(bend) ? 'Mixed' : bend}</span>
      </Field>
      <Field label={THICKNESS} hint={THICKNESS_HINT}>
        <span className="insp-end__shape">{thicknessSaid(amount)}</span>
      </Field>
      {!essentials && (
        <Row gap={1} wrap>
          <ReverseRowButton />
        </Row>
      )}
    </>
  )
}

/**
 * The line itself: its path, colour, width, dashes, heads and how see-through, what it says while every
 * selected connector is a loop, and what it says of its two shapes. With `essentials` it is what the right bar offers for connectors selected with
 * shapes: nothing that is a matter for connectors alone. Bands of a Sankey have a look of their own (`BandLook`).
 */
export function LineLook({ edges, ids, factory = false, essentials = false }: GroupProps & { factory?: boolean; essentials?: boolean }) {
  useEffect(() => endGesture, [])
  const settings = useDoc((s) => s.doc.settings)
  const background = useDoc((s) => backgroundOf(s.doc))
  const first = edges[0]

  const routing = common(edges, (e) => e.routing)
  const color = common(edges, (e) => e.style.color.toLowerCase())
  // To two decimals, as the bar's number: the look of a call is 1.75 wide, and a step up and a step down lead back to it.
  const width = commonNumber(edges, (e) => e.style.width)
  const dash = common(edges, (e) => e.style.dash)
  const arrowStart = common(edges, (e) => e.style.arrowStart)
  const arrowEnd = common(edges, (e) => e.style.arrowEnd)
  const opacity = commonNumber(edges, (e) => e.style.opacity)
  // The size each text is drawn at: its own, or the one it follows.
  const textSize = commonNumber(edges, (e) => connectorTextSize(e, settings))
  const hasBends = useShowBends(edges)
  const bands = useAllBands(edges)

  if (bands) return <BandLook edges={edges} essentials={essentials} />
  return (
    <>
      <Field label={PATH} hint={isMixed(routing) ? 'Mixed' : undefined}>
        <Segmented
          fill
          value={unmix(routing, NO_CHOICE)}
          options={ROUTING_OPTIONS}
          onChange={(next) => {
            if (next !== NO_CHOICE) setEdgeRouting(ids, next)
          }}
        />
      </Field>
      <Field label="Line">
        <ColorField
          label="Line colour"
          {...colorProps(color)}
          swatches={LINE_COLORS}
          allowAuto
          autoPreview={resolveEdgeColor(first, background)}
          showValue
          onChange={(next) => patchEdges(ids, { style: { color: next } })}
          {...oneUndoStep}
        />
        <NumberField
          // Five characters (12.25, 39.75) need the room the padding takes, as "Mixed" does: no digit is cut.
          className={cx('insp-narrow', String(unmix(width, 0)).length > 4 && 'insp-narrow--long')}
          aria-label="Line width"
          value={unmix(width, null)}
          {...LINE_WIDTH_RANGE}
          onChange={(next) => patchEdges(ids, { style: { width: next } })}
          {...oneUndoStep}
        />
      </Field>
      <Field label={DASHES} hint={isMixed(dash) ? 'Mixed' : undefined}>
        <Segmented
          fill
          value={unmix(dash, NO_CHOICE)}
          options={DASH_OPTIONS}
          onChange={(next) => {
            if (next !== NO_CHOICE) patchEdges(ids, { style: { dash: next } })
          }}
        />
      </Field>
      {!essentials && <MovingDashesRow edges={edges} ids={ids} />}
      {!essentials && <PulsingGlowRow edges={edges} ids={ids} />}
      {/* Beside the dashes: the word changes how the line is drawn, and here it is in sight with nothing scrolled. */}
      {!essentials && LINE_MEANINGS.map((word) => <MeaningRow key={word} edges={edges} ids={ids} word={word} factory={factory} />)}
      <Field label="Start head">
        <Select
          value={unmix(arrowStart, null)}
          options={START_HEAD_OPTIONS}
          placeholder="Mixed"
          onChange={(next) => pickHeads(ids, { arrowStart: next })}
        />
      </Field>
      <Field label="End head">
        <Select
          value={unmix(arrowEnd, null)}
          options={END_HEAD_OPTIONS}
          placeholder="Mixed"
          onChange={(next) => pickHeads(ids, { arrowEnd: next })}
        />
      </Field>
      {/* In AI factory: whether dashes, width and ends still follow what the connector is in a run, and the way back. */}
      {factory && <RoleLook ids={ids} />}
      <Field label={TEXT_SIZE}>
        <TextSizeField value={unmix(textSize, null)} onChange={(size) => patchEdges(ids, { style: { fontSize: size } })} />
      </Field>
      {/* The way back to the size of the drawing, only while a selected connector says its own: on a row of its own, where its words have room. */}
      {edges.some((e) => e.style.fontSize !== undefined) && (
        <Row gap={1} wrap>
          <Button size="sm" onClick={() => patchEdges(ids, { style: { fontSize: undefined } })}>
            {DRAWINGS_TEXT_SIZE}
          </Button>
        </Row>
      )}
      {/* Two chips, each named by its tip: two codes do not fit the row. Auto shows what the text and its background take once the connector gives that colour back, so never the colour that is set. The button after them is named by its tip too: its words do not fit the row, so the row says them under the chips while it is on. */}
      {!essentials && (
        <Field label={TEXT_COLOURS} hint={noTextBackgroundIsOn(edges) ? NO_TEXT_BACKGROUND : undefined}>
          {TEXT_COLOUR_FIELDS.map(({ label, property, swatches, shown }) => (
            <ColorField
              key={property}
              label={label}
              {...colorProps(common(edges, (e) => textColourShown(e, property)))}
              swatches={swatches}
              allowAuto
              autoPreview={edgeTextColors({ ...first, style: { ...first.style, [property]: undefined } }, background)[shown]}
              onChange={(next) => layTextColour(ids, property, next)}
              {...oneUndoStep}
            />
          ))}
          <IconButton icon={<SquareSlash />} label={NO_TEXT_BACKGROUND} active={noTextBackgroundIsOn(edges)} onClick={() => pressNoTextBackground(edges)} />
        </Field>
      )}
      <Field label="Opacity">
        <FractionSlider
          value={opacity}
          mixedAt={first.style.opacity}
          onChange={(next) => patchEdges(ids, { style: { opacity: next } })}
        />
      </Field>
      {edges.every(isLoop) && <LoopSaid edges={edges} ids={ids} />}
      {!essentials && (
        <Row gap={1} wrap>
          <ReverseRowButton />
          {hasBends && (
            <Button
              icon={<Eraser />}
              shortcut={chordOf('edge.clearBends')}
              onClick={() => runOr('edge.clearBends', () => clearBends(ids))}
            >
              Remove all bend points
            </Button>
          )}
        </Row>
      )}
    </>
  )
}

/* ------------------------------------------------------------------- ends */

/**
 * Where the two ends attach (docs/ARCHITECTURE.md §4.14). One connector shows, for each end, the shape it is
 * on, the side and the place along that side; several show the two sides, and a choice goes to all of them.
 *
 * The ends of a band of a Sankey are laid by its Sankey at every step: bands show the bar at each end, the bar
 * they share or that they are on several, and no side or place to choose.
 */
export function Ends({ edges, ids }: GroupProps) {
  useEffect(() => endGesture, [])
  const placed = edges.some(hasPlacedEnds)
  const bands = useAllBands(edges)
  return (
    <>
      <End end="source" edges={edges} ids={ids} bands={bands} />
      <End end="target" edges={edges} ids={ids} bands={bands} />
      {!bands && (
        <Row gap={1} wrap>
          <Button icon={<Route />} disabled={!placed} shortcut={chordOf('edge.endsAuto')} onClick={quick.endsAuto}>
            Attach ends automatically
          </Button>
        </Row>
      )}
    </>
  )
}

const END_WORDS: Record<EndName, { field: string; side: string; position: string }> = {
  source: {
    field: 'Starts at',
    side: 'Side of the shape the connector starts at',
    position: 'Position of the start along that side',
  },
  target: {
    field: 'Ends at',
    side: 'Side of the shape the connector ends at',
    position: 'Position of the end along that side',
  },
}

function End({ end, edges, ids, bands }: GroupProps & { end: EndName; bands: boolean }) {
  const words = END_WORDS[end]
  const side = common(edges, (e) => e[end].side)
  const only = edges.length === 1 ? edges[0] : null
  // The shape that every selected connector has at this end, where it is one shape, by the name that the stage draws.
  const on = usePartOnStage((drawn) => common(edges, (e) => drawn.nodes[e[end].nodeId]))
  const shape = unmix(on, undefined)
  const name = <span className="insp-end__shape">{shape ? shapeName(shape) : isMixed(on) ? SEVERAL_BARS : 'A shape that is gone'}</span>
  const sideField = (
    <Tip text={SIDES_EXPLAINED}>
      <Select
        value={unmix(side, null)}
        options={SIDE_OPTIONS}
        placeholder="Mixed"
        aria-label={words.side}
        onChange={(next) => setEndSide(ids, end, next)}
      />
    </Tip>
  )
  // Several connectors: the side alone, for all of them. Where along it is a matter for one end at a time.
  if (!only) return <Field label={words.field}>{bands ? name : sideField}</Field>

  const at = only[end]
  const movable = hasPosition(at.side)
  return (
    <div className="insp-end" role="group" aria-label={shape ? `${words.field} ${shapeName(shape)}` : words.field}>
      <Field label={words.field}>{name}</Field>
      <InsideField edgeId={only.id} end={end} />
      {!bands && (
        <>
          <Field label="Side" hint={ANCHOR_SIDES.find((s) => s.value === at.side)?.hint}>
            {sideField}
          </Field>
          <Slider
            label="Position"
            aria-label={words.position}
            min={-1}
            max={1}
            step={POSITION_STEP}
            value={movable ? (at.offset ?? 0) : 0}
            format={(value) => positionName(at.side, value)}
            disabled={!movable}
            onChange={(next) => setEndPosition(ids, end, next)}
            {...oneUndoStep}
          />
        </>
      )}
    </div>
  )
}

/* -------------------------------------------------------------- data flow */

/**
 * What a connector carries in a run. A run plays a band of a Sankey by its amount, at one speed, by its share
 * and with one size of dot (src/sim/sankeyRun.ts): bands show whether they carry data and the colour of what
 * they carry, and no speed, weight or size.
 */
export function Flow({ edges, ids }: GroupProps) {
  useEffect(() => endGesture, [])
  const bands = useAllBands(edges)
  const background = useDoc((s) => backgroundOf(s.doc))
  const first = edges[0]

  const enabled = common(edges, (e) => resolveEdgeFlow(e).enabled)
  const speed = commonNumber(edges, (e) => resolveEdgeFlow(e).speed, 0)
  const weight = commonNumber(edges, (e) => resolveEdgeFlow(e).weight)
  const color = common(edges, (e) => resolveEdgeFlow(e).color.toLowerCase())
  const size = commonNumber(edges, (e) => resolveEdgeFlow(e).size, 1)
  // With data switched off on every selected connector the rest has nothing to act on.
  const off = enabled === false

  return (
    <>
      <Field label="Carries data" hint={off ? 'Packets do not travel along it.' : undefined}>
        <Switch
          checked={enabled === true}
          label={isMixed(enabled) ? 'Mixed' : undefined}
          aria-label="Carries data"
          onChange={(next) => patchEdges(ids, { flow: { enabled: next } })}
        />
      </Field>
      {!bands && (
        <>
          <Field label="Speed" hint="How far a packet travels each second.">
            <NumberField
              aria-label="Speed"
              value={unmix(speed, null)}
              min={10}
              max={5000}
              step={10}
              precision={0}
              disabled={off}
              onChange={(next) => patchEdges(ids, { flow: { speed: next } })}
              {...oneUndoStep}
            />
          </Field>
          <Field label="Weight" hint="How often packets pick it over the other ways out.">
            <NumberField
              aria-label="Weight"
              value={unmix(weight, null)}
              min={0}
              max={100}
              step={0.5}
              disabled={off}
              onChange={(next) => patchEdges(ids, { flow: { weight: next } })}
              {...oneUndoStep}
            />
          </Field>
        </>
      )}
      <Field label="Packet colour">
        <ColorField
          label="Packet colour"
          {...colorProps(color)}
          swatches={PALETTE}
          allowAuto
          autoPreview={resolveEdgeColor(first, background)}
          showValue
          disabled={off}
          onChange={(next) => patchEdges(ids, { flow: { color: next } })}
          {...oneUndoStep}
        />
      </Field>
      {!bands && (
        <Field label="Packet size">
          <NumberField
            aria-label="Packet size"
            value={unmix(size, null)}
            min={1}
            max={40}
            step={1}
            precision={1}
            disabled={off}
            onChange={(next) => patchEdges(ids, { flow: { size: next } })}
            {...oneUndoStep}
          />
        </Field>
      )}
    </>
  )
}
