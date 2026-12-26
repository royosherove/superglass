import { KINDS, LINE_COLORS, PALETTE } from '../../model/defaults'
import { backgroundPatch, drawnFill } from '../../model/shapeColours'
import type { AutoColor, EdgeItem, ID, NodeItem, ShapeKind } from '../../model/types'
import { knownEdgeStyle, knownNodeStyle } from '../../model/validate'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { setEdgeRouting, setZoneDash, takesDashes, zoneDashShown } from '../../ui/inspector/edits'
import { NO_TEXT_BACKGROUND, noTextBackgroundIsOn, pressNoTextBackground } from '../../ui/inspector/lineTextColours'
import { CONNECTOR_DASHES, CONNECTOR_PATH, DASH_STYLES, EDGE_ROUTINGS, ZONE_DASHES, ZONE_OUTLINES } from '../../ui/inspector/options'
import type { Choice } from '../../ui/inspector/options'
import { patchByRule } from '../../ui/shapeColours/write'
import { applyBurst } from '../burst'
import { changeShapes, shapesDrawn } from '../changeShape'
import { currentDoc, editableSelection, keyHint, selectedEdges, selectedNodes, toast } from '../context'
import type { CommandDef } from '../meta'
import { connectorsToTurn, REVERSE_TITLE, reverseConnectors } from '../reverseConnectors'
import {
  DASH_CYCLE,
  heldConnectorLook,
  heldShapeStyle,
  holdStyle,
  nextArrows,
  nextInCycle,
  ROUTING_CYCLE,
  stepFontSize,
  steppedConnectorTextSize,
  ZONE_DASH_CYCLE,
} from '../styleOps'
import { gradientAgain, gradientTitle, turnGradient, whyNoGradient } from './gradientCommand'
import { GRADIENT_COMMAND, GRADIENT_KEYWORDS } from './gradientWords'
import { pictureFillCommand } from './pictureFillCommand'

/**
 * The shapes a text-style command acts on: the selected ones, or the one whose label is being typed
 * (these commands also work from inside the label editor, where the shape may not be selected).
 */
function textTargets(): NodeItem[] {
  const nodes = selectedNodes()
  if (nodes.length > 0) return nodes
  const { editing } = useUI.getState()
  const node = editing?.type === 'node' ? currentDoc().nodes[editing.id] : undefined
  return node ? [node] : []
}

function ids(items: ReadonlyArray<{ id: ID }>): ID[] {
  return items.map((item) => item.id)
}

function hasShapes(): boolean {
  return useUI.getState().selection.nodeIds.length > 0
}

function hasConnectors(): boolean {
  return useUI.getState().selection.edgeIds.length > 0
}

/** Bold / italic: on for everything unless everything already has it. */
function toggleFlag(flag: 'bold' | 'italic'): void {
  const nodes = textTargets()
  if (nodes.length === 0) return
  const on = !nodes.every((node) => node.style[flag])
  useDoc.getState().updateNodes(ids(nodes), { style: flag === 'bold' ? { bold: on } : { italic: on } })
}

function flagCommand(flag: 'bold' | 'italic', title: string, key: string, keywords: string): CommandDef {
  return {
    id: `style.${flag}`,
    title,
    group: 'Style',
    keys: [key],
    keywords,
    // Works while a label is being typed, where it would otherwise fall through to the browser.
    allowInInputs: true,
    run: () => toggleFlag(flag),
    enabled: () => textTargets().length > 0,
    checked: () => {
      const nodes = textTargets()
      return nodes.length > 0 && nodes.every((node) => node.style[flag])
    },
  }
}

/** Whether Larger text and Smaller text have something to step: a shape's name or the text of a selected connector. */
function hasTextToStep(): boolean {
  return textTargets().length > 0 || selectedEdges().length > 0
}

/** One step for every shape and every selected connector, each from its own size; a connector keeps the size as its own. */
function changeFontSize(direction: 1 | -1): void {
  const shapes = ids(textTargets())
  const connectors = ids(selectedEdges())
  if (shapes.length === 0 && connectors.length === 0) return
  applyBurst(`font:${shapes.join(',')}|${connectors.join(',')}`, (draft) => {
    for (const id of shapes) {
      const node = draft.nodes[id]
      if (node) node.style.fontSize = stepFontSize(node.style.fontSize, direction)
    }
    for (const id of connectors) {
      const edge = draft.edges[id]
      const size = edge ? steppedConnectorTextSize(edge, draft.settings, direction) : null
      if (edge && size !== null) edge.style.fontSize = size
    }
  })
}

function fillCommand(swatch: (typeof PALETTE)[number]): CommandDef {
  const same = (node: NodeItem) => drawnFill(node).toLowerCase() === swatch.color.toLowerCase()
  return {
    id: `style.fill.${swatch.id}`,
    title: `Fill: ${swatch.name}`,
    group: 'Style',
    keywords: `colour color paint background shade ${swatch.id}`,
    // By the rule of a shape's two colours, each shape its own patch: a picture with a mark takes its mark's colour beside the fill, and a text, which has no body, is left as it is.
    run: () => patchByRule(ids(selectedNodes()), (node) => backgroundPatch(node, swatch.color)),
    enabled: hasShapes,
    checked: () => {
      const nodes = selectedNodes()
      return nodes.length > 0 && nodes.every(same)
    },
    meta: { swatch: swatch.color },
  }
}

function lineCommand(id: string, name: string, color: AutoColor): CommandDef {
  const same = (edge: EdgeItem) => edge.style.color.toLowerCase() === color.toLowerCase()
  return {
    id: `style.line.${id}`,
    // "Line colour" is what the toolbar and the properties panel call it.
    title: `Line colour: ${name}`,
    group: 'Style',
    keywords: `color connector stroke arrow edge paint ${id}`,
    run: () => useDoc.getState().updateEdges(ids(selectedEdges()), { style: { color } }),
    enabled: hasConnectors,
    checked: () => {
      const edges = selectedEdges()
      return edges.length > 0 && edges.every(same)
    },
    meta: color === 'auto' ? { hint: 'Dark on light backgrounds, light on dark ones' } : { swatch: color },
  }
}

/** The press of the button of that name in the row "Text colours", for the selected connectors. */
const noTextBackgroundCommand: CommandDef = {
  id: 'style.noTextBackground',
  title: NO_TEXT_BACKGROUND,
  group: 'Style',
  keywords: 'connector label words plate bare transparent clear',
  run: () => pressNoTextBackground(selectedEdges()),
  enabled: hasConnectors,
  checked: () => noTextBackgroundIsOn(selectedEdges()),
  meta: { hint: 'The text of a connector with no plate under it' },
}

function canBecome(kind: ShapeKind): boolean {
  const nodes = editableSelection()
  if (nodes.length === 0) return false
  // A shape can only turn (back) into a picture when it still carries one.
  return kind !== 'image' || nodes.every((node) => !!node.imageSrc)
}

/**
 * Why no selected shape can change its shape at all: nothing is selected, or nothing that may be changed.
 * Undefined while one can. What "Change shape…" (ui/turnInto) is greyed by too.
 */
export function whyNoShapeChanges(): string | undefined {
  const selected = selectedNodes()
  if (selected.length === 0) return 'Select a shape first'
  if (editableSelection().length > 0) return undefined
  const one = selected.length === 1
  // The shape's own lock comes off with one key; a locked or hidden layer is the layers panel's business.
  if (selected.every((node) => node.locked)) {
    return one ? `The selected shape is locked. Unlock it${keyHint('edit.lock')} first` : `The selected shapes are locked. Unlock them${keyHint('edit.lock')} first`
  }
  return one ? 'The selected shape is on a hidden or locked layer' : 'The selected shapes are locked, or on a hidden or locked layer'
}

/** Why a change of shape is greyed, in the order `canBecome` fails: nothing selected, nothing that may change, no picture. */
function whyNotBecome(kind: ShapeKind): string | undefined {
  const none = whyNoShapeChanges()
  if (none !== undefined) return none
  const nodes = editableSelection()
  if (kind === 'image' && !nodes.every((node) => !!node.imageSrc)) {
    return nodes.length === 1 ? 'The selected shape holds no picture' : 'Not every selected shape holds a picture'
  }
  return undefined
}

function changeShape(kind: ShapeKind): void {
  // A ready-made shape that is drawn as this outline (a Queue as a pipe, in the classic shape theme) changes too: it becomes the plain outline.
  changeShapes({ kind }, KINDS[kind].name, 'command')
}

/**
 * The kinds a shape can be turned into: every kind but artwork. A shape becomes artwork by being given a
 * picture (`insert.artwork`, a shape theme), not by a change of kind.
 */
const TARGET_KINDS = (Object.keys(KINDS) as ShapeKind[]).filter((kind) => kind !== 'art')

function shapeCommand(kind: ShapeKind): CommandDef {
  const spec = KINDS[kind]
  return {
    id: `style.shape.${kind}`,
    title: `Change shape to ${spec.name.toLowerCase()}`,
    group: 'Style',
    keywords: `${spec.hint} convert turn into switch kind type swap morph`,
    run: () => changeShape(kind),
    enabled: () => canBecome(kind),
    checked: () => {
      const nodes = shapesDrawn(currentDoc(), selectedNodes())
      return nodes.length > 0 && nodes.every((node) => node.kind === kind)
    },
    meta: { unavailable: () => whyNotBecome(kind) },
  }
}

/**
 * The title of a command that gives the selected connectors or zones the next of some choices: what it changes, as
 * its control calls it, then the choices in their picker's own words and in the order the key goes round them.
 */
function nextOf(name: string, choices: readonly Choice<string>[]): string {
  return `Next ${name.charAt(0).toLowerCase()}${name.slice(1)}: ${choices.map((choice) => choice.label.toLowerCase()).join(', ')}`
}

function cycleDash(): void {
  const edges = selectedEdges()
  if (edges.length === 0) return
  useDoc.getState().updateEdges(ids(edges), { style: { dash: nextInCycle(DASH_CYCLE, edges[0].style.dash) } })
}

function selectedZones(): NodeItem[] {
  return selectedNodes().filter(takesDashes)
}

/** The next outline of the first selected zone, its dashes or its corner brackets, on every selected zone, through the writer of the row under Border. */
function cycleZoneDash(): void {
  const zones = selectedZones()
  if (zones.length === 0) return
  setZoneDash(ids(zones), nextInCycle(ZONE_DASH_CYCLE, zoneDashShown(zones[0])))
}

/**
 * The next kind of line, through the writer the bar's picker and the panel's field share: a change to
 * right-angled gives back the bend points that would make the line loop back on itself, in the same undo step.
 */
function cycleRouting(): void {
  const edges = selectedEdges()
  if (edges.length === 0) return
  setEdgeRouting(ids(edges), nextInCycle(ROUTING_CYCLE, edges[0].routing))
}

function cycleArrows(): void {
  const edges = selectedEdges()
  if (edges.length === 0) return
  const [arrowStart, arrowEnd] = nextArrows(edges[0].style)
  useDoc.getState().sayEdgeHeads(ids(edges), { arrowStart, arrowEnd })
}

/** True for a connector that has an end pinned to a side, or to a spot along one. */
function hasPinnedEnd(edge: EdgeItem): boolean {
  return [edge.source, edge.target].some((end) => end.side !== 'auto' || end.offset !== undefined)
}

/**
 * Both ends of the selected connectors go back to choosing their own side (ARCHITECTURE.md section 4.14): the
 * way to undo an end that was dragged to a side or a spot, from the keyboard and for many connectors at once.
 * The store drops the position along a side together with the side.
 */
function attachEndsAutomatically(): void {
  const edges = selectedEdges().filter(hasPinnedEnd)
  if (edges.length === 0) return
  useDoc.getState().updateEdges(ids(edges), { source: { side: 'auto' }, target: { side: 'auto' } })
  toast(
    edges.length === 1
      ? 'Both ends of the connector choose their own side again.'
      : `The ends of ${edges.length} connectors choose their own side again.`,
  )
}

function copyStyle(): void {
  const node = selectedNodes()[0]
  const edge = selectedEdges()[0]
  if (!node && !edge) return
  holdStyle(node ? node.style : null, edge ? { style: edge.style, routing: edge.routing } : null)
  const what = node && edge ? 'shape and connector styles' : node ? 'shape style' : 'connector style'
  const where = node && edge ? 'other shapes or connectors' : node ? 'other shapes' : 'other connectors'
  toast(`Copied the ${what}. Select ${where} and paste it${keyHint('style.paste')}.`)
}

function canPasteStyle(): boolean {
  return (hasShapes() && heldShapeStyle() !== null) || (hasConnectors() && heldConnectorLook() !== null)
}

/** Why Paste style is greyed: no style has been copied, or the one that was is not for what is selected. */
function whyNotPasteStyle(): string | undefined {
  const shape = heldShapeStyle() !== null
  const connector = heldConnectorLook() !== null
  if (!shape && !connector) return `No style has been copied yet. Copy one${keyHint('style.copy')} first`
  if (shape && connector) return hasShapes() || hasConnectors() ? undefined : 'Select a shape or a connector first'
  if (shape) return hasShapes() ? undefined : 'The copied style is for shapes. Select a shape first'
  return hasConnectors() ? undefined : 'The copied style is for connectors. Select a connector first'
}

/** Why Attach ends automatically is greyed: no connector is selected, or none of them has an end to let go of. */
function whyNotEndsAuto(): string {
  return hasConnectors() ? 'Both ends choose their own side already' : 'Select a connector first'
}

function pasteStyle(): void {
  const shape = heldShapeStyle()
  const connector = heldConnectorLook()
  const nodeIds = shape ? ids(selectedNodes()) : []
  const edgeIds = connector ? ids(selectedEdges()) : []
  if (nodeIds.length === 0 && edgeIds.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const id of nodeIds) {
      const node = draft.nodes[id]
      // The properties of the target that are kept without being known stay on it.
      if (node && shape) node.style = knownNodeStyle(shape, node.style)
    }
    for (const id of edgeIds) {
      const edge = draft.edges[id]
      if (!edge || !connector) continue
      edge.style = knownEdgeStyle(connector.style, edge.style)
      edge.routing = connector.routing
    }
  })
}

export function styleCommands(): CommandDef[] {
  return [
    flagCommand('bold', 'Bold', 'Mod+B', 'text weight heavy strong font'),
    flagCommand('italic', 'Italic', 'Mod+I', 'text slanted emphasis font'),
    {
      id: 'style.fontLarger',
      title: 'Larger text',
      group: 'Style',
      keys: ['Shift+Mod+.'],
      keywords: 'font size bigger increase grow label',
      allowInInputs: true,
      run: () => changeFontSize(1),
      enabled: hasTextToStep,
    },
    {
      id: 'style.fontSmaller',
      title: 'Smaller text',
      group: 'Style',
      keys: ['Shift+Mod+,'],
      keywords: 'font size decrease shrink label',
      allowInInputs: true,
      run: () => changeFontSize(-1),
      enabled: hasTextToStep,
    },
    {
      id: 'style.cycleDash',
      title: nextOf(CONNECTOR_DASHES, DASH_STYLES),
      group: 'Style',
      keys: ['Shift+D'],
      keywords: 'dash dashed dotted solid connector stroke pattern cycle',
      run: cycleDash,
      enabled: hasConnectors,
    },
    {
      id: 'style.zoneDash',
      title: nextOf(ZONE_DASHES, ZONE_OUTLINES),
      group: 'Style',
      keywords: 'dotted outline border boundary stroke',
      run: cycleZoneDash,
      enabled: () => selectedZones().length > 0,
    },
    {
      id: 'style.cycleRouting',
      title: nextOf(CONNECTOR_PATH, EDGE_ROUTINGS),
      group: 'Style',
      keys: ['Shift+E'],
      // The words of its first title ("Next connector routing") lead the keywords; the title itself is a row of ../oldTitles.ts.
      keywords: 'connector routing orthogonal elbow right angle straight curved bezier path route cycle right-angled',
      run: cycleRouting,
      enabled: hasConnectors,
    },
    {
      id: 'style.cycleArrows',
      title: 'Next arrowheads',
      group: 'Style',
      keywords: 'arrow head tip end start both none double plain line cycle',
      run: cycleArrows,
      enabled: hasConnectors,
      meta: { hint: 'One way, both ways, none, the other way' },
    },
    {
      id: 'style.reverse',
      title: REVERSE_TITLE,
      group: 'Style',
      keys: ['Shift+X'],
      // After its first words, the words a person says for it: "reverse line direction on selected lines" found nothing before.
      keywords: 'swap flip ends source target arrow turn around line lines round other way back backwards opposite change switch invert selected selection connectors arrows flow',
      run: reverseConnectors,
      enabled: () => connectorsToTurn().edges.length > 0,
    },
    {
      id: 'edge.endsAuto',
      title: 'Attach ends automatically',
      group: 'Style',
      keywords: 'connector side sides anchor reset auto automatic free unpin detach best route position offset middle point north east south west',
      run: attachEndsAutomatically,
      enabled: () => selectedEdges().some(hasPinnedEnd),
      meta: {
        hint: () =>
          !hasConnectors()
            ? 'Select a connector first'
            : selectedEdges().some(hasPinnedEnd)
              ? 'Each end goes back to the side that suits the route'
              : 'Both ends choose their own side already',
        unavailable: whyNotEndsAuto,
      },
    },
    {
      id: 'style.copy',
      title: 'Copy style',
      group: 'Style',
      keys: ['Alt+Mod+C'],
      keywords: 'format painter look appearance colour color pick',
      run: copyStyle,
      enabled: () => hasShapes() || hasConnectors(),
    },
    {
      id: 'style.paste',
      title: 'Paste style',
      group: 'Style',
      keys: ['Alt+Mod+V'],
      keywords: 'format painter look appearance colour color apply',
      run: pasteStyle,
      enabled: canPasteStyle,
      meta: { unavailable: whyNotPasteStyle },
    },
    ...PALETTE.map(fillCommand),
    {
      id: GRADIENT_COMMAND,
      // The title follows the selection (./gradientCommand.ts registers the command again where it turns).
      title: gradientTitle(),
      group: 'Style',
      keywords: GRADIENT_KEYWORDS,
      run: turnGradient,
      enabled: () => whyNoGradient() === undefined,
      meta: { hint: gradientAgain, unavailable: whyNoGradient },
    },
    pictureFillCommand(),
    lineCommand('auto', 'Automatic', 'auto'),
    ...LINE_COLORS.map((swatch) => lineCommand(swatch.id, swatch.name, swatch.color)),
    noTextBackgroundCommand,
    ...TARGET_KINDS.map(shapeCommand),
  ]
}
