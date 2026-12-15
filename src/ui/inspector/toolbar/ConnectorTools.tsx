import { ArrowLeftRight, CircleOff, Eraser, MoveRight, Type } from 'lucide-react'
import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { EDIT_LABEL } from '../../../commands/renameWords'
import { REVERSE_TITLE } from '../../../commands/reverseConnectors'
import { resolveEdgeColor } from '../../../model/colors'
import { LINE_COLORS } from '../../../model/defaults'
import { isLoop, LOOP_LOGIC_KINDS, LOOP_LOGICS, LOOP_WORD, loopLogicOf, NOTHING_SAID } from '../../../model/loopLogic'
import type { LoopLogic } from '../../../model/loopLogic'
import type { ArrowHead, DashStyle, EdgeItem, EdgeRouting, ID } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useShowBends } from '../../connectors/handling/shownBends'
import { RoleLook } from '../../connectors/look/RoleLook'
import { sayLoop } from '../../factory/build/loopRuns'
import { InsideButton } from '../../inside/InsideButton'
import { ariaKeyShortcut, Button, ColorField, cx, Field, IconButton, MenuButton, NumberField, Popover, Segmented, ToolbarGroup, Tooltip } from '../../kit'
import type { MenuItem, SegmentedOption, Side } from '../../kit'
import { RingPicture } from '../../lineSigns/SignPicture'
import { endGesture, patchEdges, setEdgeRouting } from '../edits'
import { chordOf, colorProps, oneUndoStep } from '../bind'
import { BothEndsGlyph, DashGlyph, HeadGlyph, RoutingGlyph, WidthGlyph } from '../glyphs'
import { common, commonNumber, unmix } from '../mixed'
import { ARROW_HEADS, BOTH_ENDS, CONNECTOR_DASHES, CONNECTOR_PATH, DASH_STYLES, DASHES, EDGE_ROUTINGS, LINE_WIDTH_RANGE, LINE_WIDTHS } from '../options'
import { commandAllows, quick } from '../quickActions'
import { DeleteButton } from './parts'

/**
 * What the floating toolbar offers for connectors: the line's colour, its path (right-angled, straight, curved),
 * its dashes and width, its two ends, an arrowhead on both in one click, its direction, its text and, while it has any, its bend points; and on a
 * loop, what the loop says of itself.
 *
 * The path and the dashes are pickers: a button that wears what is in force and opens the choices as
 * pictures, each one click for every selected connector and one undo step. Shift+E and Shift+D still go round.
 */

export interface ConnectorToolProps {
  edges: EdgeItem[]
  ids: ID[]
  /** The side of the bar that faces away from the selection: tooltips and palettes open there. */
  away: Side
}

export function LineColorField({ edges, ids, away, label = 'Line colour' }: ConnectorToolProps & { label?: string }) {
  const background = useDoc((s) => s.doc.settings.background)
  const color = common(edges, (e) => e.style.color.toLowerCase())
  return (
    <ColorField
      label={label}
      {...colorProps(color, 'seltool__line')}
      swatches={LINE_COLORS}
      allowAuto
      autoPreview={resolveEdgeColor(edges[0], background)}
      side={away}
      tooltipSide={away}
      onChange={(next) => patchEdges(ids, { style: { color: next } })}
      {...oneUndoStep}
    />
  )
}

/** A segmented control shows nothing as chosen when it is given a value none of its options has. */
const NO_CHOICE = ''

/* ---------------------------------------------------------- connector path */

const KIND_OPTIONS: Array<SegmentedOption<EdgeRouting | typeof NO_CHOICE>> = EDGE_ROUTINGS.map(
  ({ value, label, tip }) => ({ value, title: tip ?? label, icon: <RoutingGlyph routing={value} /> }),
)

function KindPopover({ edges, ids, away }: ConnectorToolProps) {
  const routing = common(edges, (e) => e.routing)
  return (
    <Popover
      side={away}
      align="center"
      label={CONNECTOR_PATH}
      className="seltool-kind"
      trigger={({ open }) => (
        <IconButton
          // The button wears the kind in force, so one glance says what the line is.
          icon={<RoutingGlyph routing={unmix(routing, 'orthogonal')} />}
          label={CONNECTOR_PATH}
          shortcut={chordOf('style.cycleRouting')}
          active={open}
          tooltipSide={away}
        />
      )}
    >
      <Segmented
        fill
        aria-label={CONNECTOR_PATH}
        value={unmix(routing, NO_CHOICE)}
        options={KIND_OPTIONS}
        onChange={(next) => {
          if (next !== NO_CHOICE) setEdgeRouting(ids, next)
        }}
      />
    </Popover>
  )
}

/* -------------------------------------------------------- connector dashes */

const DASH_OPTIONS: Array<SegmentedOption<DashStyle | typeof NO_CHOICE>> = DASH_STYLES.map(({ value, label }) => ({
  value,
  title: label,
  icon: <DashGlyph dash={value} />,
}))

const WIDTH_OPTIONS: Array<SegmentedOption> = LINE_WIDTHS.map((width) => ({
  value: String(width),
  title: `Width ${width}`,
  icon: <WidthGlyph width={width} />,
}))

function LinePopover({ edges, ids, away }: ConnectorToolProps) {
  const dash = common(edges, (e) => e.style.dash)
  return (
    <Popover
      side={away}
      align="center"
      label={CONNECTOR_DASHES}
      className="seltool-line"
      trigger={({ open }) => (
        <IconButton
          icon={<DashGlyph dash={unmix(dash, 'solid')} />}
          label={CONNECTOR_DASHES}
          shortcut={chordOf('style.cycleDash')}
          active={open}
          tooltipSide={away}
        />
      )}
    >
      <LineChoices edges={edges} ids={ids} />
    </Popover>
  )
}

/** The inside of the popover of the dashes: mounted while it is open, so a scrub of the width ends with it. */
function LineChoices({ edges, ids }: Pick<ConnectorToolProps, 'edges' | 'ids'>) {
  useEffect(() => endGesture, [])
  const dash = common(edges, (e) => e.style.dash)
  // The number reads as the panel's does, to two decimals: the look of a call is 1.75 wide, and a number shown as
  // 1.8 would step to 2.3 and back to 1.8, a look of the person's own where they see what they started from. A
  // picture is marked only for exactly its width, so that a line 2.47 wide marks none and one click on a picture
  // makes it that picture's width.
  const shown = unmix(commonNumber(edges, (e) => e.style.width), null)
  const exact = unmix(common(edges, (e) => e.style.width), null)
  return (
    <>
      <Field label={DASHES}>
        <Segmented
          fill
          value={unmix(dash, NO_CHOICE)}
          options={DASH_OPTIONS}
          onChange={(next) => {
            if (next !== NO_CHOICE) patchEdges(ids, { style: { dash: next } })
          }}
        />
      </Field>
      <Field label="Width">
        <Segmented
          fill
          // A width that is none of the four pictures marks none: the number beside them says what it is.
          value={exact !== null && LINE_WIDTHS.includes(exact) ? String(exact) : NO_CHOICE}
          options={WIDTH_OPTIONS}
          onChange={(next) => {
            if (next !== NO_CHOICE) patchEdges(ids, { style: { width: Number(next) } })
          }}
        />
        <NumberField
          className="insp-narrow"
          aria-label="Line width"
          value={shown}
          {...LINE_WIDTH_RANGE}
          onChange={(next) => patchEdges(ids, { style: { width: next } })}
          {...oneUndoStep}
        />
      </Field>
      <RoleLook ids={ids} />
    </>
  )
}

/* -------------------------------------------------------------------- ends */

function headOptions(at: 'start' | 'end'): Array<SegmentedOption<ArrowHead | typeof NO_CHOICE>> {
  return ARROW_HEADS.map(({ value, label }) => ({ value, title: label, icon: <HeadGlyph head={value} at={at} /> }))
}

const START_HEADS = headOptions('start')
const END_HEADS = headOptions('end')

function HeadsPopover({ edges, ids, away }: ConnectorToolProps) {
  const start = common(edges, (e) => e.style.arrowStart)
  const end = common(edges, (e) => e.style.arrowEnd)
  return (
    <Popover
      side={away}
      align="center"
      label="Arrowheads"
      className="seltool-heads"
      trigger={({ open }) => <IconButton icon={<MoveRight />} label="Arrowheads" active={open} tooltipSide={away} />}
    >
      <Field label="Start">
        <Segmented
          fill
          value={unmix(start, NO_CHOICE)}
          options={START_HEADS}
          onChange={(head) => {
            if (head !== NO_CHOICE) patchEdges(ids, { style: { arrowStart: head } })
          }}
        />
      </Field>
      <Field label="End">
        <Segmented
          fill
          value={unmix(end, NO_CHOICE)}
          options={END_HEADS}
          onChange={(head) => {
            if (head !== NO_CHOICE) patchEdges(ids, { style: { arrowEnd: head } })
          }}
        />
      </Field>
      <RoleLook ids={ids} />
    </Popover>
  )
}

/**
 * "Arrow at both ends": one click gives every selected connector an arrowhead at its start and at its end, in
 * one undo step. It stands pressed while each of them has both, and a click then takes the one at the start
 * away. It sets the ends as "Arrowheads" does. On a stage too narrow for the whole bar it is the first button to
 * go, with the word of "Reverse" (the stylesheet, by `seltool__bothends`): "Arrowheads" still sets the ends there.
 */
function BothEndsButton({ edges, ids, away }: ConnectorToolProps) {
  const both = edges.every((e) => e.style.arrowStart === 'arrow' && e.style.arrowEnd === 'arrow')
  return (
    <IconButton
      className="seltool__bothends"
      icon={<BothEndsGlyph />}
      label={BOTH_ENDS}
      active={both}
      tooltipSide={away}
      onClick={() => patchEdges(ids, { style: { arrowStart: both ? 'none' : 'arrow', arrowEnd: 'arrow' } })}
    />
  )
}

/* --------------------------------------------------- text and bend points */

/** Why the text cannot be typed from the bar while several connectors are selected. */
const ONE_CONNECTOR_FOR_TEXT = 'Select one connector to type its text'

/**
 * "Edit label" opens the editor on the line: it is the connector's "Rename" (`edit.text`), whose chord it shows.
 * It types into one connector, so with several selected it rests and says why. On a stage too narrow for the
 * whole bar it is the first to go (the stylesheet, by `seltool__text`): the chord and the right click are still there.
 */
function TextButton({ edges, away }: Pick<ConnectorToolProps, 'edges' | 'away'>) {
  const one = edges.length === 1
  const can = one && commandAllows('edit.text')
  return (
    <IconButton
      className="seltool__text"
      icon={<Type />}
      label={one ? EDIT_LABEL : ONE_CONNECTOR_FOR_TEXT}
      shortcut={one ? chordOf('edit.text') : undefined}
      aria-disabled={can ? undefined : true}
      tooltipSide={away}
      onClick={() => {
        if (can) quick.editText()
      }}
    />
  )
}

/** "Remove all bend points": there only while a selected connector shows one. */
function BendsButton({ away }: Pick<ConnectorToolProps, 'away'>) {
  return (
    <IconButton
      icon={<Eraser />}
      label="Remove all bend points"
      shortcut={chordOf('edge.clearBends')}
      tooltipSide={away}
      onClick={quick.clearBends}
    />
  )
}

/** What turns a connector stands in a group of this one name, on every bar that has it. */
export function DirectionGroup({ children }: { children: ReactNode }) {
  return <ToolbarGroup aria-label="Direction">{children}</ToolbarGroup>
}

/**
 * "Reverse": its two arrows and its word, over connectors and over shapes selected with their connectors. Under
 * a resting pointer and for a screen reader it has the command's whole name. On a narrow bar or window the word
 * goes and the arrows stay (the stylesheet, by `seltool__reverse`).
 */
export function ReverseButton({ away }: Pick<ConnectorToolProps, 'away'>) {
  const chord = chordOf('style.reverse')
  return (
    <Tooltip content={REVERSE_TITLE} shortcut={chord} side={away}>
      <Button
        variant="ghost"
        className="seltool__reverse"
        icon={<ArrowLeftRight />}
        aria-label={REVERSE_TITLE}
        // The key is in the tooltip, not beside the word (the bar has no room for it): said here for a screen reader.
        aria-keyshortcuts={chord ? ariaKeyShortcut(chord) : undefined}
        onClick={quick.reverse}
      >
        Reverse
      </Button>
    </Tooltip>
  )
}

/* -------------------------------------------------------------------- loop */

/**
 * "Loop": what a loop says of itself (src/model/loopLogic.ts), there only while every selected connector is a
 * loop, a connector from a shape back to itself. Its rows are the kinds, each with the icon its loop will wear,
 * and "Nothing said"; the one in force is ticked. A row is one click for every selected loop and one undo step:
 * what it lays is `sayLoop`'s to say, for this row and for the commands of the list alike.
 */
function LoopButton({ edges, ids, away }: ConnectorToolProps) {
  const rows = (): MenuItem[] => {
    const said = common(edges, loopLogicOf)
    const row = (id: string, label: string, icon: ReactNode, logic: LoopLogic | undefined): MenuItem => ({
      id,
      label,
      icon,
      checked: said === logic,
      onSelect: () => sayLoop(ids, logic),
    })
    return [
      ...LOOP_LOGIC_KINDS.map((kind) => row(kind, LOOP_LOGICS[kind].words, <RingPicture glyph={LOOP_LOGICS[kind].drawing} tone="plain" />, kind)),
      row('none', NOTHING_SAID, <CircleOff />, undefined),
    ]
  }
  return <MenuButton label={LOOP_WORD} side={away} items={rows} />
}

export function ConnectorTools(props: ConnectorToolProps) {
  const { edges, away } = props
  const hasBends = useShowBends(edges)

  return (
    <>
      <ToolbarGroup aria-label="Line">
        <LineColorField {...props} />
        <KindPopover {...props} />
        <LinePopover {...props} />
      </ToolbarGroup>
      <DirectionGroup>
        <HeadsPopover {...props} />
        <BothEndsButton {...props} />
        <ReverseButton away={away} />
        <InsideButton edgeId={edges.length === 1 ? edges[0].id : null} away={away} />
      </DirectionGroup>
      {edges.every(isLoop) && (
        <ToolbarGroup aria-label={LOOP_WORD}>
          <LoopButton {...props} />
        </ToolbarGroup>
      )}
      <ToolbarGroup aria-label="Text and bend points" className={cx(!hasBends && 'seltool__textonly')}>
        <TextButton edges={edges} away={away} />
        {hasBends && <BendsButton away={away} />}
      </ToolbarGroup>
      <ToolbarGroup aria-label="Actions">
        <DeleteButton away={away} />
      </ToolbarGroup>
    </>
  )
}
