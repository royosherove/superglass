import { LOOKS, shapeOutOfLook } from '../../look/palette'
import type { Look } from '../../look/palette'
import { FILL_DIRECTION_USUAL, fillRunShade, shapeFillRun, withFillRun, withoutFillRun } from '../../model/fillRun'
import type { DocSettings, NodeItem, NodeStyle, ShapeKind } from '../../model/types'
import { useDoc } from '../../store/docStore'
import { useUI } from '../../store/uiStore'
import { LOOK_NAMES, lookTitle } from '../../ui/look/words'
import { restyle } from '../../ui/shapeColours/write'
import { selectedNodes } from '../context'
import { getCommand, registerCommands } from '../registry'
import { ADD_GRADIENT, ADD_GRADIENT_AGAIN, fillIsOfTheLook, GRADIENT_COMMAND, NO_GRADIENT_HERE, REMOVE_GRADIENT, REMOVE_GRADIENT_AGAIN } from './gradientWords'

/**
 * A gradient on the fill of the selected shapes: the words and the press of the one command that adds it and
 * takes it off (./style.ts lists the command, ./gradientWords.ts says its words). A first press runs the fill of each selected shape downward from
 * its colour into a shade of that colour; while every selected shape that draws a gradient has one, the same
 * command takes it off and each shape has its first colour again. Which shapes draw one, the run and the shade
 * are asked of ../../model/fillRun.ts: this file names no kind of shape.
 *
 * UNDER A LOOK OF THE DRAWING THE COMMAND WAITS over a fill that the look coloured. A gradient laid there would
 * start at the colour of the look, and the colour that the shape was drawn in would be gone when the gradient is
 * taken off. So the command is greyed there, under both its titles, and says the way out; a shape whose fill the
 * look left takes a gradient as under no look. Which fill a look coloured is asked of ../../look/palette.ts.
 */

const NO_SHAPE = 'Select a shape first'

/** A style that runs, for asking a kind: its colours and figures say nothing of any shape. */
const RUNNING: NodeStyle = withFillRun(
  { fill: '#808080', stroke: 'auto', strokeWidth: 1, textColor: 'auto', fontSize: 12, bold: false, italic: false, opacity: 1 },
  { from: '#404040', to: '#c0c0c0', direction: FILL_DIRECTION_USUAL },
)

const kindsAsked = new Map<ShapeKind, boolean>()

/** Whether a shape of this kind draws a gradient: a matter of the kind alone, asked once a kind. */
function drawsGradient(kind: ShapeKind): boolean {
  let draws = kindsAsked.get(kind)
  if (draws === undefined) {
    draws = shapeFillRun({ kind, style: RUNNING }) !== undefined
    kindsAsked.set(kind, draws)
  }
  return draws
}

const runs = (node: NodeItem): boolean => shapeFillRun(node) !== undefined

/** Whether a press takes the gradient off: every selected shape that draws one runs. The asking ends at the first that does not. */
function pressRemoves(nodes: readonly NodeItem[]): boolean {
  let any = false
  for (const node of nodes) {
    if (!drawsGradient(node.kind)) continue
    if (!runs(node)) return false
    any = true
  }
  return any
}

/** What the command is called right now: what a press does to the selected shapes. */
export function gradientTitle(): string {
  return pressRemoves(selectedNodes()) ? REMOVE_GRADIENT : ADD_GRADIENT
}

/** What another press does, as the second line of the row says it; nothing while the command waits: its reason stands there alone. */
export function gradientAgain(): string | undefined {
  if (whyNoGradient() !== undefined) return undefined
  return pressRemoves(selectedNodes()) ? REMOVE_GRADIENT_AGAIN : ADD_GRADIENT_AGAIN
}

/** The look that the drawing is in, where it is one that this build turns shapes by; nothing where the drawing is as drawn. */
function lookOf(settings: DocSettings): Look | undefined {
  return LOOKS.find((look) => look === settings.palette)
}

/** Whether the look of the drawing coloured the fill of this shape: taken out of the look, the shape has another. */
function fillOfTheLook(node: NodeItem, settings: DocSettings): boolean {
  return shapeOutOfLook(node, settings).style.fill !== node.style.fill
}

/**
 * Why no gradient is laid on these shapes or taken off them: none of them is of a kind that draws a gradient, or
 * the look of the drawing coloured the fill of one that does. One such shape answers for them all: no shape is
 * passed by without a word. The command asks it of the selected shapes, the row "Fill" of the shapes that it shows.
 */
export function whyNoGradientOn(nodes: readonly NodeItem[]): string | undefined {
  if (!nodes.some((node) => drawsGradient(node.kind))) return NO_GRADIENT_HERE
  const { settings } = useDoc.getState().doc
  const look = lookOf(settings)
  return look && nodes.some((node) => drawsGradient(node.kind) && fillOfTheLook(node, settings)) ? fillIsOfTheLook(LOOK_NAMES[look], lookTitle('none')) : undefined
}

/** Why the command is greyed: no shape is selected, or no gradient is laid on the selected shapes (`whyNoGradientOn`). */
export function whyNoGradient(): string | undefined {
  const nodes = selectedNodes()
  return nodes.length === 0 ? NO_SHAPE : whyNoGradientOn(nodes)
}

/** The fill of a shape running downward from its colour into a shade of that colour. The usual direction is said, so a direction that stood goes off. */
function withGradient(node: NodeItem): NodeStyle {
  const { fill } = node.style
  return withFillRun(node.style, { from: fill, to: fillRunShade(fill), direction: FILL_DIRECTION_USUAL })
}

const idsOf = (nodes: readonly NodeItem[]) => nodes.map((node) => node.id)

/** Each of these shapes without its gradient, in one step of the store: its first colour again, as it was written. */
function withoutGradients(nodes: readonly NodeItem[]): void {
  restyle(idsOf(nodes), withoutFillRun)
}

/**
 * The gradient taken off these shapes, as the command takes it off the selected ones: for the row "Fill", which
 * shows the shapes that it was drawn for. Nothing is written where no gradient is laid on them (`whyNoGradientOn`).
 */
export function takeGradientOff(nodes: readonly NodeItem[]): void {
  if (whyNoGradientOn(nodes) === undefined) withoutGradients(nodes.filter((node) => drawsGradient(node.kind)))
}

/**
 * The press. Where every selected shape that draws a gradient has one, each loses it; else those that have
 * none gain one and those that have one stay as they are. A shape that draws none is passed by. Each shape takes
 * its whole new style in one step of the store: one Undo, and a word that goes off leaves no key behind. Where
 * the command is greyed a press writes nothing, whoever presses.
 */
export function turnGradient(): void {
  if (whyNoGradient() !== undefined) return
  const nodes = selectedNodes().filter((node) => drawsGradient(node.kind))
  if (pressRemoves(nodes)) withoutGradients(nodes)
  else restyle(idsOf(nodes), (node) => (runs(node) ? null : withGradient(node)))
}

/**
 * A command's title is a fixed text in the registry, and what this one does follows the selection. So it is
 * registered again, in its place and with everything else as it was, where its title turns (as `retitleWrite`
 * of ../../ui/explain/commands.ts does).
 */
function retitle(): void {
  const registered = getCommand(GRADIENT_COMMAND)
  const title = gradientTitle()
  if (registered && registered.title !== title) registerCommands([{ ...registered, title }])
}

/* The title is asked again where the selection changed and where the shapes of the drawing did, and nowhere else. */
useUI.subscribe((state, prev) => {
  if (state.selection !== prev.selection) retitle()
})
useDoc.subscribe((state, prev) => {
  if (state.doc.nodes !== prev.doc.nodes) retitle()
})
