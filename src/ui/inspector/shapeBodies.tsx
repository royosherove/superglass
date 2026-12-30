import { Bold, Box, FileUp, Italic, Shapes, Square } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { artworkFor, hasOfficialArt } from '../../art'
import { MAX_HEIGHT, MIN_HEIGHT } from '../../commands/arrange'
import { hasOwnPicture, hasStandingPicture, whyNotFlat, whyNotStand } from '../../commands/defs/standPicture'
import { LAY_FLAT, STAND_UP, STAND_WORDS } from '../../commands/defs/standPictureWords'
import { HEIGHT_ROW, layerReached, standsThrough, TEXT_HAS_NO_HEIGHT } from '../../commands/heightSays'
import { runCommand } from '../../commands/registry'
import { barLength, isSankeyBar } from '../../geometry/sankeyBar'
import { kindHasBody } from '../../geometry/shapes3d'
import { ACCOUNT_ID_MAX_LENGTH, isAccountZone } from '../../model/accountId'
import { backgroundOf } from '../../model/backgroundOf'
import { resolveStroke, resolveTextColor } from '../../model/colors'
import { conceptById, nodeLabelPlacement, PALETTE, resolveNodeSim } from '../../model/defaults'
import { shapeFillRun } from '../../model/fillRun'
import { isNodeEditable } from '../../model/layers'
import { STATE_MAX_LENGTH } from '../../model/shapeState'
import { autoMarkColor, backgroundPatch, colourParts, drawnFill, isRepainted, markPatch, resolveMarkColor } from '../../model/shapeColours'
import { defaultChoice } from '../shapeColours/defaultChoice'
import { asDrawnSays, makersIconSays, ROW_WORDS } from '../shapeColours/words'
import { paintAsDrawn, patchByRule } from '../shapeColours/write'
import { kindName } from '../../model/shapeWords'
import type { Color, ID, Layer, NodeItem, NodeRole, NodeRouting } from '../../model/types'
import { wordsAreAll } from '../../model/wordsAreAll'
import { nameInHand } from '../../scene/overlay/labelCommit'
import { bodyParts, namesModel } from '../../solid/body'
import { countedParts } from '../../solid/words'
import { useDoc } from '../../store/docStore'
import { useDocWithShapesOnStage } from '../../store/shapeOnStage'
import { useSetsNews } from '../extend/icons/sets'
import { Button, ColorField, Field, IconButton, NumberField, Row, Segmented, Select, Switch, Tooltip } from '../kit'
import type { SelectOption } from '../kit'
import {
  endGesture,
  moveToLayer,
  patchNodes,
  setLift,
  setLocked,
  setNodeAccountId,
  setNodeLabel,
  setNodeState,
  setPosition,
  setRotation,
  setSize,
  setZoneDash,
  takesDashes,
  zoneDashShown,
} from './edits'
import { ACCOUNT_ID_ROW, accountIdFull, AWS_ACCOUNT_ID_FORM, NO_ACCOUNT_ID } from './accountIdWords'
import { BAR_LENGTH, barLengthHint, barLengthSaid } from './barWords'
import { chordOf, colorProps, oneUndoStep } from './bind'
import { CornerRadiusRow } from './CornerRadiusRow'
import { NO_DASH_CHOSEN, ZONE_DASH_OPTIONS } from './dashChoices'
import { FillRunRow } from './FillRunRow'
import { FractionSlider, LABEL_KEYS_CLOSING, LabelField, Tip, WordField } from './fields'
import { describeFlowPart, flowPart } from './flowHints'
import { LayerGlyph } from './glyphs'
import { useKeepProportions } from './keepProportions'
import { EXTENT_LIMIT, POSITION_LIMIT } from './limits'
import type { PartView } from './partNames'
import { common, commonNumber, isMixed, unmix } from './mixed'
import { ARTWORK_FILL, DASHES, NODE_ROLES, NODE_ROUTINGS, ZONE_DASHES } from './options'
import { FigurePicture } from './FigurePicture'
import { FigureMeaning } from './FigureMeaning'
import { PictureFillRow } from './PictureFillRow'
import { PictureStrip, ShapePicture } from './pictures'
import { ReadyStates } from './ReadyStates'
import { replaceArtwork } from './replaceArtwork'
import { artworkSource } from './shapeThemes'
import { NO_STATE, STATE_ROW, stateFull, STATES_DIFFER } from './stateWords'
import { shapeName } from './summary'
import { TEXT_SIZE, TextSizeField } from './TextSizeField'
import { OPACITY_LEAVES_FLOOR } from './zoneStrengthRowWords'
import { ZoneStrengthRows, ZoneStrengthsButton } from './ZoneStrengthRows'
import { useZoneStrengthsFold } from './zoneStrengthsFold'
import { changeShapeDoor } from '../turnInto/door'

/** The fields of the selected shapes, group by group, with no frame round them: the list of parts (shapeParts.tsx) names each once, and two views draw from it. */

interface GroupProps {
  nodes: NodeItem[]
  ids: ID[]
}

/** The most pictures the artwork row shows for a selection of several artwork shapes. */
const ARTWORK_ROW_LIMIT = 4

const ROLE_OPTIONS: Array<SelectOption<NodeRole>> = NODE_ROLES.map(({ value, label }) => ({ value, label }))
const ROUTING_OPTIONS: Array<SelectOption<NodeRouting>> = NODE_ROUTINGS.map(({ value, label }) => ({ value, label }))

/** A slider or scrub that is cut short (its fields unmount because the selection changed) must still close its undo step. */
function useCloseUndoStepOnUnmount(): void {
  useEffect(() => endGesture, [])
}

/* ------------------------------------------------------------------- look */

/**
 * "Kind": what the selected shapes are, said on a button that is the command "Change shape…" (ui/turnInto): a
 * press, Enter or Space opens the list of every shape on that kind. The panel has no list of kinds of its own.
 * Greyed with the command's sentence where it cannot run; nothing while the command is not registered.
 */
function KindDoor({ nodes }: { nodes: NodeItem[] }) {
  const door = changeShapeDoor()
  if (!door) return null
  const kind = unmix(common(nodes, kindName), 'Mixed')
  return (
    <Tooltip content={door.label} shortcut={door.chord}>
      <Button icon={<Shapes />} disabled={door.greyed} aria-label={`${kind}. ${door.label}`} onClick={door.open}>
        {kind}
      </Button>
    </Tooltip>
  )
}

/** What the field of a name's colour is called: where every selected shape wears its name under it, as the chooser's row of the bar is. */
function nameColourLabel(nodes: readonly NodeItem[]): string {
  return nodes.every((n) => colourParts(n).nameApart) ? ROW_WORDS.nameUnder : 'Text colour'
}

/**
 * "Mark colour": the colour of what is drawn ON a pre-made icon (the star on a tile, the sign on AWS's square),
 * offered where every selected shape has such a mark. Until a colour is chosen the field shows the one the
 * picture was drawn in, and pressing that very colour is a choice (`unchosen`): a fill chosen later then leaves
 * it alone. "As drawn" gives the picture's own colours back; it stands alone under a picture with no sign that
 * a fill repainted whole ("Notation"'s Agent).
 */
function MarkColour({ nodes, ids }: GroupProps) {
  const drawn = nodes.map((n) => resolveMarkColor(n, artworkFor(n)))
  const signed = nodes.every((n) => colourParts(n).text.includes('markColor'))
  const shown = common(nodes.map((n, at) => n.style.markColor ?? drawn[at]), (colour) => colour?.toLowerCase() ?? '')
  const repainted = nodes.some(isRepainted)
  return (
    <>
      {signed && (
        <Field label="Mark colour">
          <ColorField
            label="Mark colour"
            {...colorProps(shown)}
            unchosen={nodes.some((n) => n.style.markColor === undefined)}
            swatches={PALETTE}
            allowAuto
            autoPreview={autoMarkColor({ fill: drawnFill(nodes[0]) })}
            showValue
            onChange={(color) => patchByRule(ids, (node) => markPatch(node, color))}
            {...oneUndoStep}
          />
        </Field>
      )}
      {/* Under the field, where its words are read whole: beside the colour's code there is no room for them. */}
      {repainted && (
        <Tooltip content={asDrawnSays(nodes.some(hasOfficialArt))}>
          <Button onClick={() => paintAsDrawn(ids)}>As drawn</Button>
        </Tooltip>
      )}
    </>
  )
}

/**
 * The state of the shapes, the short word of where they stand: typed into the field, or taken from the list of the
 * ready ones (`ReadyStates`), whose first row takes it off.
 */
function ShapeState({ nodes, ids }: GroupProps) {
  const state = common(nodes, (n) => n.state)
  return (
    <WordField
      label={STATE_ROW}
      value={unmix(state, undefined) ?? ''}
      onCommit={(text) => setNodeState(ids, text)}
      placeholder={isMixed(state) ? STATES_DIFFER : NO_STATE}
      maxLength={STATE_MAX_LENGTH}
      full={stateFull(STATE_MAX_LENGTH)}
    >
      <ReadyStates states={nodes.map((n) => n.state)} onPick={(word) => setNodeState(ids, word ?? '')} none />
    </WordField>
  )
}

/** What the empty field of the account id says of zones that keep none: the form of an id of AWS where every zone is an account of AWS. */
const noAccountIdSays = (nodes: readonly NodeItem[]): string => (nodes.every((n) => conceptById(n.concept)?.aws !== undefined) ? AWS_ACCOUNT_ID_FORM : NO_ACCOUNT_ID)

/**
 * The id of the account that the account zones stand for, typed into the field; an emptied field takes it off.
 * Any text is kept as it is typed, whatever its form.
 */
function AccountId({ nodes, ids }: GroupProps) {
  const accountId = common(nodes, (n) => n.accountId)
  return (
    <WordField
      label={ACCOUNT_ID_ROW}
      value={unmix(accountId, undefined) ?? ''}
      onCommit={(text) => setNodeAccountId(ids, text)}
      placeholder={isMixed(accountId) ? STATES_DIFFER : noAccountIdSays(nodes)}
      maxLength={ACCOUNT_ID_MAX_LENGTH}
      full={accountIdFull(ACCOUNT_ID_MAX_LENGTH)}
    />
  )
}

/** The first rows of "Look": what the shapes are, their name ("Text" for a text and a note: their words are all they are) and, in the right bar, their state and, of account zones, the id of their account. In the dialog Enter also closes, and the field of the name says so. */
export function ShapeIdentity({ nodes, ids, view }: GroupProps & { view: PartView }) {
  const background = useDoc((s) => backgroundOf(s.doc))
  // The name as the phase in hand draws it, asked anew at every change of the store: what the field writes counts from that phase on.
  const name = useDoc(() => common(nodes, (n) => nameInHand(n.id) ?? n.label))
  // The name of artwork is a caption under it, unless the picture asks for it on its face: only the shape knows.
  const captioned = nodes.every((n) => nodeLabelPlacement(n) === 'below')
  return (
    <>
      <Field label="Kind">
        <KindDoor nodes={nodes} />
      </Field>
      {nodes.every((n) => n.kind === 'art') && <Artwork nodes={nodes} background={background} />}
      <LabelField
        label={nodes.every(wordsAreAll) ? undefined : 'Name'}
        hint={view === 'dialog' ? LABEL_KEYS_CLOSING : undefined}
        value={name}
        placeholder={captioned ? 'Name shown under the shape' : 'Text shown on the shape'}
        onCommit={(text) => setNodeLabel(ids, text)}
      />
      {view === 'bar' && <ShapeState nodes={nodes} ids={ids} />}
      {view === 'bar' && nodes.every(isAccountZone) && <AccountId nodes={nodes} ids={ids} />}
    </>
  )
}

/** The rest of "Look": the colours, the size of the name, how see-through. Alone, it is what the right bar offers for shapes selected with connectors. */
export function ShapeColours({ nodes, ids }: GroupProps) {
  useCloseUndoStepOnUnmount()
  const background = useDoc((s) => backgroundOf(s.doc))
  const look = useDoc((s) => s.doc.settings.palette)
  const first = nodes[0]

  // Free text has no body to fill.
  const hasBody = nodes.some((n) => n.kind !== 'text')
  // While the fill of every shape has a gradient, the row "Fill" shows its two colours in the place of the one.
  const gradient = nodes.length > 0 && nodes.every((n) => shapeFillRun(n) !== undefined)
  // Artwork is drawn in its own lines: a border is not something it has, so the border fields are about the rest.
  const bordered = nodes.filter((n) => n.kind !== 'art')
  const borderedIds = bordered.map((n) => n.id)
  const allArtwork = bordered.length === 0

  const fill = common(nodes, (n) => drawnFill(n).toLowerCase())
  const stroke = common(bordered, (n) => n.style.stroke.toLowerCase())
  const strokeWidth = commonNumber(bordered, (n) => n.style.strokeWidth, 1)
  const dash = common(nodes, zoneDashShown)
  const textColor = common(nodes, (n) => n.style.textColor.toLowerCase())
  const fontSize = commonNumber(nodes, (n) => n.style.fontSize, 1)
  const bold = common(nodes, (n) => n.style.bold)
  const italic = common(nodes, (n) => n.style.italic)
  const opacity = commonNumber(nodes, (n) => n.style.opacity)
  const strengths = useZoneStrengthsFold(nodes)

  return (
    <>
      {gradient && <FillRunRow nodes={nodes} ids={ids} />}
      {hasBody && !gradient && (
        <Field label="Fill">
          <ColorField
            // Written by the rule of a shape's two colours and never as a fill alone: a picture with a mark would keep its old line, and a maker's icon would not change at all.
            label={allArtwork ? ARTWORK_FILL : 'Fill'}
            {...colorProps(fill)}
            swatches={PALETTE}
            showValue
            first={defaultChoice(nodes, { background, palette: look }) ?? undefined}
            onChange={(color) => patchByRule(ids, (node) => backgroundPatch(node, color))}
            {...oneUndoStep}
          />
        </Field>
      )}
      <PictureFillRow nodes={nodes} ids={ids} />
      {!allArtwork && (
        <Field label="Border">
          <ColorField
            label="Border colour"
            {...colorProps(stroke)}
            swatches={PALETTE}
            allowAuto
            autoPreview={resolveStroke(bordered[0], background)}
            showValue
            onChange={(color) => patchNodes(borderedIds, { style: { stroke: color } })}
            {...oneUndoStep}
          />
          <NumberField
            className="insp-narrow"
            aria-label="Border width"
            value={unmix(strokeWidth, null)}
            min={0}
            max={40}
            step={0.5}
            precision={1}
            onChange={(width) => patchNodes(borderedIds, { style: { strokeWidth: width } })}
            {...oneUndoStep}
          />
        </Field>
      )}
      {nodes.every(takesDashes) && (
        <Field label={DASHES} hint={isMixed(dash) ? 'Mixed' : undefined}>
          <Segmented
            fill
            // Beside a connector the right bar has two rows of this label: the control says whose dashes it sets.
            aria-label={ZONE_DASHES}
            value={unmix(dash, NO_DASH_CHOSEN)}
            options={ZONE_DASH_OPTIONS}
            onChange={(next) => {
              if (next !== NO_DASH_CHOSEN) setZoneDash(ids, next)
            }}
          />
        </Field>
      )}
      <CornerRadiusRow nodes={nodes} />
      <Field label={nameColourLabel(nodes)}>
        <ColorField
          label={nameColourLabel(nodes)}
          {...colorProps(textColor)}
          swatches={PALETTE}
          allowAuto
          autoPreview={resolveTextColor(first, background)}
          showValue
          onChange={(color) => patchNodes(ids, { style: { textColor: color } })}
          {...oneUndoStep}
        />
      </Field>
      <MarkColour nodes={nodes} ids={ids} />
      <Field label={TEXT_SIZE}>
        <TextSizeField value={unmix(fontSize, null)} onChange={(size) => patchNodes(ids, { style: { fontSize: size } })} />
        <IconButton
          icon={<Bold />}
          label="Bold"
          shortcut={chordOf('style.bold')}
          active={bold === true}
          onClick={() => patchNodes(ids, { style: { bold: bold !== true } })}
        />
        <IconButton
          icon={<Italic />}
          label="Italic"
          shortcut={chordOf('style.italic')}
          active={italic === true}
          onClick={() => patchNodes(ids, { style: { italic: italic !== true } })}
        />
      </Field>
      <Field label="Opacity" hint={strengths?.floorSaid ? OPACITY_LEAVES_FLOOR : undefined}>
        <FractionSlider
          value={opacity}
          mixedAt={first.style.opacity}
          onChange={(value) => patchNodes(ids, { style: { opacity: value } })}
        />
        {strengths && <ZoneStrengthsButton fold={strengths} />}
      </Field>
      {strengths?.open && <ZoneStrengthRows fold={strengths} zones={nodes} />}
    </>
  )
}

/* ---------------------------------------------------------------- artwork */

/**
 * The picture that shapes made of artwork are drawn with, on the diagram's own background, and for one shape
 * where that picture comes from: the shape theme, or the shape itself.
 */
function Artwork({ nodes, background }: { nodes: NodeItem[]; background: Color }) {
  useSetsNews() // what is said of a shape's set follows a set that goes or comes, and the shelf
  if (nodes.length > 1) {
    const shown = nodes.slice(0, ARTWORK_ROW_LIMIT)
    return (
      <Field label="Artwork">
        <PictureStrip
          className="insp-artwork__strip"
          nodes={shown}
          background={background}
          size={24}
          label="The artwork of the selected shapes"
          name={shapeName}
        />
        {nodes.length > shown.length && <span className="insp-artwork__more">+{nodes.length - shown.length}</span>}
      </Field>
    )
  }
  const node = nodes[0]
  const figure = bodyParts(node)
  return (
    <>
      <Field label="Artwork">
        <span className="insp-artwork__thumb" style={{ background }}>
          {figure ? <FigurePicture parts={figure} fill={node.style.fill} size={36} /> : <ShapePicture node={node} background={background} size={36} />}
        </span>
        <span className="insp-artwork__source">{bodySaid(node)}</span>
      </Field>
      {figure && <FigureMeaning node={node} />}
      {hasOfficialArt(node) && <p className="insp-note">{makersIconSays(1)}</p>}
      {/* A picture from a shape theme changes with the theme; only a shape's own picture is its to replace. */}
      {node.artSvg !== undefined && <ReplaceArtwork node={node} />}
      {hasOwnPicture(node) && <StandButton id={STAND_UP} whyNot={whyNotStand} />}
      {hasStandingPicture(node) && <StandButton id={LAY_FLAT} whyNot={whyNotFlat} />}
    </>
  )
}

/** What an art shape is drawn from, in a few words: how many parts its figure has, that it is a 3D model, where its picture is from, or that it has none. */
function bodySaid(node: NodeItem): string {
  const parts = bodyParts(node)
  if (parts) return countedParts(parts.parts.length)
  if (namesModel(node)) return '3D model'
  return artworkFor(node) ? artworkSource(node) : 'Its picture is missing'
}

/** Swaps the shape's own picture for another SVG file. It takes the new picture's proportions, so it must be free to resize. */
function ReplaceArtwork({ node }: { node: NodeItem }) {
  const whyFrozen = useWhyFrozen([node])
  const [reading, setReading] = useState(false)
  const replace = () => {
    setReading(true)
    void replaceArtwork(node.id).finally(() => setReading(false))
  }
  const button = (
    <Button icon={<FileUp />} disabled={whyFrozen !== null || reading} onClick={replace}>
      Replace with an SVG file
    </Button>
  )
  return whyFrozen ? <Tooltip content={whyFrozen}>{button}</Tooltip> : button
}

/** Stands the shape's own picture up in 3D, or lays it flat again: the command, in its words, greyed with its reason. */
function StandButton({ id, whyNot }: { id: typeof STAND_UP | typeof LAY_FLAT; whyNot: () => string | undefined }) {
  useDoc((s) => s.doc) // a lock that goes on or comes off turns the reason
  const why = whyNot()
  const button = (
    <Button icon={id === STAND_UP ? <Box /> : <Square />} disabled={why !== undefined} onClick={() => void runCommand(id)}>
      {STAND_WORDS[id === STAND_UP ? 'up' : 'flat'].title}
    </Button>
  )
  return why ? <Tooltip content={why}>{button}</Tooltip> : button
}

/* --------------------------------------------------------------- geometry */

/**
 * Why none of the selected shapes may be moved, resized or sent to another layer, in words for a hint;
 * null when at least one of them may. (The edits themselves skip the shapes that may not: see edits.ts.)
 */
function useWhyFrozen(nodes: readonly NodeItem[]): string | null {
  const doc = useDoc((s) => s.doc)
  if (nodes.some((n) => isNodeEditable(doc, n))) return null
  if (nodes.some((n) => n.locked)) return 'Locked. Unlock to move or resize.'
  return nodes.length === 1 ? 'Its layer is locked or hidden.' : 'Their layers are locked or hidden.'
}

export function Geometry({ nodes, ids, view }: GroupProps & { view: PartView }) {
  useCloseUndoStepOnUnmount()
  const whyFrozen = useWhyFrozen(nodes)
  const frozen = whyFrozen !== null
  // A bar of a Sankey keeps the place and the height that a hand gives it, and its Sankey lays the rest of it:
  // how long it is stands in words, and a width, a depth, a turn and a lift are those of the other shapes.
  const doc = useDoc((s) => s.doc)
  const bars = nodes.filter((n) => isSankeyBar(doc, n.id))
  const own = bars.length === 0 ? nodes : nodes.filter((n) => !bars.includes(n))
  const ownIds = own === nodes ? ids : own.map((n) => n.id)
  const length = bars.length === 1 && nodes.length === 1 ? barLength(doc, bars[0].id) : null

  // X and Y, and Width, Depth and Height, are the place and the size in which the stage draws each shape: those of the phase shown.
  const drawn = useDocWithShapesOnStage().nodes
  const x = commonNumber(nodes, (n) => (drawn[n.id] ?? n).position.x, 1)
  const z = commonNumber(nodes, (n) => (drawn[n.id] ?? n).position.z, 1)
  const width = commonNumber(own, (n) => (drawn[n.id] ?? n).size.width, 1)
  const depth = commonNumber(own, (n) => (drawn[n.id] ?? n).size.depth, 1)
  // Free text lies flat: the height is that of the shapes that have one, and a number typed is theirs alone.
  const bodies = nodes.filter((n) => kindHasBody(n.kind))
  const height = commonNumber(bodies, (n) => (drawn[n.id] ?? n).size.height, 1)
  // So the field is greyed where none of THEM may be changed, as the two commands are (commands/defs/arrange.ts).
  // Beside a text that may be changed the other fields stay in hand, and the reason stands under this one;
  // where nothing of the selection may be changed the section's last line says it of every field (for bars alone that line is this one).
  const whyBodiesFrozen = useWhyFrozen(bodies)
  const noHeight = bodies.length === 0 ? `${TEXT_HAS_NO_HEIGHT}.` : frozen ? null : whyBodiesFrozen
  const through = useDoc((s) => (nodes.length === 1 ? layerReached(s.doc, nodes[0]) : null))
  // An official picture is not turned (AWS's own rule for its icons): the field is about the other shapes.
  const turnable = own.filter((n) => !hasOfficialArt(n))
  const rotation = commonNumber(turnable, (n) => n.rotation, 1)
  const lift = commonNumber(own, (n) => n.lift, 1)

  const number = { step: 1, precision: 1, disabled: frozen, ...oneUndoStep }
  // No further than a file can hold (model/validate.ts), so what is typed here survives a reload as typed.
  const place = { ...number, min: -POSITION_LIMIT, max: POSITION_LIMIT }
  const extent = { ...number, max: EXTENT_LIMIT }

  // Artwork is a picture: by default its width and depth change together (see `resized` in edits.ts), and the
  // tips say so. It is fitted into its shape and never stretched, so the two may also be set apart.
  const artwork = nodes.some((n) => n.kind === 'art')
  const allArtwork = nodes.every((n) => n.kind === 'art')
  const keepProportions = useKeepProportions()
  const free = !keepProportions
  const together = artwork && keepProportions ? '. Artwork keeps its proportions, so the other one follows.' : ''

  // The letters are for the eye; a screen reader gets the word each one stands for.
  return (
    <>
      <Row gap={1}>
        <Tip text="Position across the layer, left to right">
          <NumberField label="X" aria-label="X position" value={unmix(x, null)} onChange={(v) => setPosition(ids, 'x', v)} {...place} />
        </Tip>
        <Tip text="Position down the layer: top to bottom in 2D, back to front in 3D">
          <NumberField label="Y" aria-label="Y position" value={unmix(z, null)} onChange={(v) => setPosition(ids, 'z', v)} {...place} />
        </Tip>
      </Row>
      {own.length > 0 && (
        <Row gap={1}>
          <Tip text={`Width: left to right${together}`}>
            <NumberField
              label="W"
              aria-label="Width"
              value={unmix(width, null)}
              min={1}
              onChange={(v) => setSize(ownIds, 'width', v, free)}
              {...extent}
            />
          </Tip>
          <Tip text={`Depth: front to back (top to bottom on a flat page)${together}`}>
            <NumberField
              label="D"
              aria-label="Depth"
              value={unmix(depth, null)}
              min={1}
              onChange={(v) => setSize(ownIds, 'depth', v, free)}
              {...extent}
            />
          </Tip>
        </Row>
      )}
      {bars.length > 0 && (
        <Field label={BAR_LENGTH} hint={barLengthHint(length, view === 'dialog' && nodes.length === 1)}>
          <span className="insp-end__shape">{barLengthSaid(length)}</span>
        </Field>
      )}
      {artwork && (
        <Field
          label="Keep proportions"
          hint={free ? 'The picture is fitted into the shape, never stretched: the rest is room to spare.' : undefined}
        >
          <Tip text="Width and depth of artwork change together">
            <Switch
              checked={keepProportions}
              aria-label="Keep proportions"
              disabled={frozen}
              onChange={(keep) => useKeepProportions.setState(keep, true)}
            />
          </Tip>
        </Field>
      )}
      {/* The height has its word and a line of its own, directly under what belongs to W and D, and a class by which a double click on its handle finds it. */}
      <Field label="Height" className={HEIGHT_ROW} hint={noHeight ?? (own.length === 0 ? whyFrozen : null) ?? (through ? standsThrough(through) : undefined)}>
        <Tip
          text={allArtwork ? 'Height: how tall the base of the picture stands in 3D' : 'Height: how tall it stands in 3D'}
          shortcut={chordOf('arrange.taller')}
        >
          <NumberField
            aria-label="Height"
            value={unmix(height, null)}
            placeholder={bodies.length === 0 ? 'None' : undefined}
            min={MIN_HEIGHT}
            max={MAX_HEIGHT}
            onChange={(v) => setSize(ids, 'height', v)}
            {...number}
            disabled={frozen || noHeight !== null}
          />
        </Tip>
      </Field>
      {turnable.length > 0 && (
        <Field label="Rotation">
          <Tip text="Turn in degrees, clockwise seen from above" shortcut={chordOf('arrange.rotateCw')}>
            <NumberField
              aria-label="Rotation"
              value={unmix(rotation, null)}
              suffix="°"
              onChange={(v) => setRotation(turnable.map((n) => n.id), v)}
              {...number}
            />
          </Tip>
        </Field>
      )}
      {own.length > 0 && (
        <Field label="Lift" hint={whyFrozen ?? undefined}>
          <Tip text="How far it floats above its layer">
            <NumberField aria-label="Lift" value={unmix(lift, null)} min={0} onChange={(v) => setLift(ownIds, v)} {...extent} />
          </Tip>
        </Field>
      )}
    </>
  )
}

/* ------------------------------------------------------------------ layer */

/** What the list calls a layer: its name, and what stands in the way of using it. */
function layerLabel(layer: Layer): string {
  if (layer.locked) return `${layer.name} (${layer.visible ? 'locked' : 'locked, hidden'})`
  return layer.visible ? layer.name : `${layer.name} (hidden)`
}

/**
 * The layers a shape can be sent to. A locked layer takes no shapes (as with Shift+] and the layers panel), so
 * it can be read but not chosen, unless it is the layer the selection is on. A hidden one can be chosen: it is
 * shown again as the shapes arrive (see `moveToLayer`).
 */
function layerOptions(layers: readonly Layer[], current: ID | null): Array<SelectOption<ID>> {
  // Top of the stack first, the way the layers panel lists them.
  return [...layers].reverse().map((layer) => ({
    value: layer.id,
    label: layerLabel(layer),
    icon: <LayerGlyph color={layer.color} />,
    disabled: layer.locked && layer.id !== current,
  }))
}

export function Placement({ nodes, ids }: GroupProps) {
  const layers = useDoc((s) => s.doc.layers)
  const frozen = useWhyFrozen(nodes) !== null
  const layerId = common(nodes, (n) => n.layerId)
  const current = unmix(layerId, null)
  const options = useMemo(() => layerOptions(layers, current), [layers, current])
  const locked = common(nodes, (n) => n.locked === true)

  return (
    <>
      <Field label="On layer">
        <Select
          value={current}
          options={options}
          placeholder="Mixed"
          disabled={frozen}
          onChange={(next) => moveToLayer(ids, next)}
        />
      </Field>
      <Field label="Locked" hint={locked === true ? 'It cannot be moved, resized or deleted.' : undefined}>
        <Tip text="Keep it where it is" shortcut={chordOf('edit.lock')}>
          <Switch
            checked={locked === true}
            label={isMixed(locked) ? 'Mixed' : undefined}
            aria-label="Locked"
            onChange={(next) => setLocked(ids, next)}
          />
        </Tip>
      </Field>
    </>
  )
}

/* -------------------------------------------------------------- data flow */

/** Says what an automatic role comes to for this one shape. Subscribes to the whole document, so it is its own component. */
function AutoRoleHint({ id }: { id: ID }) {
  const doc = useDoc((s) => s.doc)
  return <>{describeFlowPart(flowPart(doc, id))}</>
}

export function Flow({ nodes, ids }: GroupProps) {
  useCloseUndoStepOnUnmount()
  const role = common(nodes, (n) => resolveNodeSim(n).role)
  const rate = commonNumber(nodes, (n) => resolveNodeSim(n).rate)
  const delay = commonNumber(nodes, (n) => resolveNodeSim(n).delay)
  const routing = common(nodes, (n) => resolveNodeSim(n).routing)

  // A rate only matters for something that can be a source.
  const neverSource = nodes.every((n) => {
    const r = resolveNodeSim(n).role
    return r === 'process' || r === 'sink'
  })
  const roleHint = isMixed(role) ? undefined : NODE_ROLES.find((r) => r.value === role)?.hint
  const routingHint = isMixed(routing) ? undefined : NODE_ROUTINGS.find((r) => r.value === routing)?.hint

  return (
    <>
      <Field
        label="Role"
        hint={role === 'auto' && nodes.length === 1 ? <AutoRoleHint id={nodes[0].id} /> : roleHint}
      >
        <Select
          value={unmix(role, null)}
          options={ROLE_OPTIONS}
          placeholder="Mixed"
          onChange={(next) => patchNodes(ids, { sim: { role: next } })}
        />
      </Field>
      <Field label="Rate" hint="Packets per second, when it is a source.">
        <NumberField
          aria-label="Rate"
          value={unmix(rate, null)}
          min={0}
          max={100}
          step={0.1}
          suffix="/s"
          disabled={neverSource}
          onChange={(value) => patchNodes(ids, { sim: { rate: value } })}
          {...oneUndoStep}
        />
      </Field>
      <Field label="Delay" hint="Seconds each packet waits inside it.">
        <NumberField
          aria-label="Delay"
          value={unmix(delay, null)}
          min={0}
          max={600}
          step={0.1}
          suffix="s"
          onChange={(value) => patchNodes(ids, { sim: { delay: value } })}
          {...oneUndoStep}
        />
      </Field>
      <Field label="Sends to" hint={routingHint}>
        <Select
          value={unmix(routing, null)}
          options={ROUTING_OPTIONS}
          placeholder="Mixed"
          onChange={(next) => patchNodes(ids, { sim: { routing: next } })}
        />
      </Field>
    </>
  )
}
