import { layerById } from '../../model/layers'
import type { ID } from '../../model/types'
import { isLayerInert, isNodeShown } from '../../store/selectors'
import { useUI } from '../../store/uiStore'
import { currentDoc, keyHint, reachableEdges, reachableNodes, selectFromKeyboard, selectWhereTheyStand, toast } from '../context'
import { holdSelection, isHoldingSelection } from '../hold'
import { inFactory } from '../interface'
import type { CommandDef } from '../meta'
import { cycleOrder, edgeReadingOrder, flowOrder, pickInDirection, stepIn } from '../navigate'
import { keyWord, shortcutLabel } from '../registry'
import { directionVector } from '../screenAxes'
import type { ScreenDirection } from '../screenAxes'
import { crossingCommands } from './crosses'

function hasShapes(): boolean {
  // Cheap on purpose: this is asked on every UI change. Whether any shape is reachable is checked when it runs.
  for (const _ in currentDoc().nodes) return true
  return false
}

/**
 * True when Tab has somewhere to go: a shape it can stop at, or another connector while only connectors are
 * selected. It has to be exact: a Tab that no command takes is handed back to the browser, which moves on into
 * the interface, and with every layer hidden or locked that is the keyboard's only way off the stage
 * (first-diagram-13). It is asked when Tab is pressed and when a menu or the palette is drawn, not on every
 * change, so it may look at the shapes.
 */
function canCycle(): boolean {
  if (!hasShapes()) return false
  const { nodeIds, edgeIds } = useUI.getState().selection
  if (nodeIds.length === 0 && edgeIds.length > 0) return true
  return reachableNodes().some((node) => !node.locked)
}

/** Why Tab is greyed, in the order `canCycle` fails. */
function whyNotCycle(): string {
  return hasShapes() ? 'Every shape is hidden, locked or dimmed' : 'The diagram has no shapes yet'
}

function lastSelected(): ID | undefined {
  const ids = useUI.getState().selection.nodeIds
  return ids[ids.length - 1]
}

/**
 * Whether Tab walks along the connectors, from where work starts (AI factory), or by places, the layer in hand
 * first (Basic).
 */
function walksAlongConnectors(): boolean {
  return inFactory()
}

/** The shapes Tab stops at: reachable ones that are not locked, in the order of the walk. */
function tabStops() {
  const stops = reachableNodes().filter((node) => !node.locked)
  return walksAlongConnectors() ? flowOrder(currentDoc(), stops) : cycleOrder(currentDoc(), useUI.getState().activeLayerId, stops)
}

/**
 * Tab / Shift+Tab. Walks through the shapes; while only connectors are selected it walks through the
 * connectors instead, so a connector's neighbours are one key away too.
 */
function cycle(direction: 1 | -1): void {
  const ui = useUI.getState()
  const { nodeIds, edgeIds } = ui.selection
  if (nodeIds.length === 0 && edgeIds.length > 0) {
    const edges = edgeReadingOrder(currentDoc(), reachableEdges())
    const next = stepIn(edges, edgeIds[edgeIds.length - 1], direction)
    if (next) selectWhereTheyStand([], [next.id])
    return
  }
  const stops = tabStops()
  const from = lastSelected()
  let next = stepIn(stops, from, direction)
  // By places, walking backwards from nowhere starts at the end of the layer the walk forwards would start on,
  // not on the layer before it in the cycle. Along the connectors the walk mixes the layers: it starts at its end.
  if (next && direction < 0 && !walksAlongConnectors() && !stops.some((stop) => stop.id === from)) {
    next = stops.findLast((stop) => stop.layerId === stops[0].layerId) ?? next
  }
  if (next) selectFromKeyboard([next.id])
  else toast('There is no shape to select here. Hidden, locked and dimmed layers are skipped.')
}

/** Alt+arrow: the nearest shape that way. With nothing selected it starts at the first shape, like Tab. */
function selectToward(direction: ScreenDirection): void {
  const stops = tabStops()
  const from = currentDoc().nodes[lastSelected() ?? '']
  if (!from) {
    if (stops[0]) selectFromKeyboard([stops[0].id])
    return
  }
  const next = pickInDirection(from, directionVector(direction), stops)
  if (next) selectFromKeyboard([next.id])
}

/** Everything the pointer could sweep up with a box round the whole diagram: locked shapes stay out, as they do there. */
function selectAll(): void {
  const nodes = reachableNodes().filter((node) => !node.locked)
  useUI.getState().select({ nodeIds: nodes.map((n) => n.id), edgeIds: reachableEdges().map((e) => e.id) })
}

/** True when what is on the active layer can be worked on: it is shown, not locked, and not dimmed or a ghost. */
function activeLayerIsOpen(): boolean {
  const layer = layerById(currentDoc(), useUI.getState().activeLayerId)
  return !!layer && layer.visible && !layer.locked && !isLayerInert(layer.id)
}

function selectLayer(): void {
  const doc = currentDoc()
  const { activeLayerId } = useUI.getState()
  const nodeIds = Object.values(doc.nodes)
    .filter((n) => n.layerId === activeLayerId && isNodeShown(n.id))
    .map((n) => n.id)
  const onLayer = new Set(nodeIds)
  const edgeIds = Object.values(doc.edges)
    .filter((e) => onLayer.has(e.source.nodeId) && onLayer.has(e.target.nodeId))
    .map((e) => e.id)
  useUI.getState().select({ nodeIds, edgeIds })
}

/**
 * K: keeps what is selected while Tab and Alt+arrows walk on, so the shape they arrive at joins the selection
 * instead of replacing it. Pressed again it keeps that shape too. This is the keyboard's Shift-click: with it
 * any two shapes can be connected, and any set aligned or spaced, without the mouse (see ../hold.ts).
 */
function addToSelection(): void {
  const { selection } = useUI.getState()
  if (selection.nodeIds.length === 0) {
    toast(`Select a shape first${keyHint('select.next')}, then press this to keep it while you walk to another.`)
    return
  }
  const already = isHoldingSelection()
  holdSelection()
  const count = selection.nodeIds.length
  const kept = count === 1 ? 'this shape' : `these ${count} shapes`
  const again = shortcutLabel('select.add') ?? 'this'
  toast(
    already
      ? `Keeping ${kept} selected. Walk on to add another, or press Esc to stop adding.`
      : `Keeping ${kept} selected. Walk to another with Tab or ${keyWord('Alt')} and an arrow, and it joins the selection. Press ${again} again to keep that one too, Esc to stop adding.`,
  )
}

/** The connectors attached to the selected shapes: the way from a shape to its connectors without the mouse. */
function selectConnectors(): void {
  const selected = new Set(useUI.getState().selection.nodeIds)
  const attached = (e: { source: { nodeId: ID }; target: { nodeId: ID } }) => selected.has(e.source.nodeId) || selected.has(e.target.nodeId)
  const edgeIds = reachableEdges()
    .filter(attached)
    .map((e) => e.id)
  if (edgeIds.length === 0) {
    const some = Object.values(currentDoc().edges).some(attached)
    toast(
      some
        ? 'The connectors of the selected shapes cannot be reached: they run to shapes that are hidden, dimmed or locked.'
        : 'Nothing is connected to the selected shapes yet.',
    )
    return
  }
  useUI.getState().select({ edgeIds })
}

/** Every reachable shape of the same kind as the selected ones: for restyling "all the databases" at once. */
function selectSameKind(): void {
  const doc = currentDoc()
  const kinds = new Set(
    useUI
      .getState()
      .selection.nodeIds.map((id) => doc.nodes[id]?.kind)
      .filter(Boolean),
  )
  useUI.getState().select({
    nodeIds: reachableNodes()
      .filter((n) => kinds.has(n.kind))
      .map((n) => n.id),
  })
}

const TOWARD: Array<{ id: ScreenDirection; key: string; title: string }> = [
  { id: 'left', key: 'Alt+ArrowLeft', title: 'Select the shape to the left' },
  { id: 'right', key: 'Alt+ArrowRight', title: 'Select the shape to the right' },
  { id: 'up', key: 'Alt+ArrowUp', title: 'Select the shape above' },
  { id: 'down', key: 'Alt+ArrowDown', title: 'Select the shape below' },
]

export function selectCommands(): CommandDef[] {
  return [
    {
      id: 'select.all',
      title: 'Select all',
      group: 'Select',
      keys: ['Mod+A'],
      keywords: 'everything whole',
      run: selectAll,
      enabled: hasShapes,
    },
    {
      id: 'select.none',
      title: 'Select none',
      group: 'Select',
      keys: ['Shift+Mod+A'],
      keywords: 'deselect clear nothing',
      run: () => useUI.getState().clearSelection(),
      enabled: () => {
        const { selection } = useUI.getState()
        return selection.nodeIds.length > 0 || selection.edgeIds.length > 0
      },
    },
    {
      id: 'select.next',
      title: 'Select the next shape',
      group: 'Select',
      keys: ['Tab'],
      keywords: 'cycle tab forward following',
      run: () => cycle(1),
      enabled: canCycle,
      meta: {
        // AI factory's is short enough to be read whole on the row.
        hint: () => (walksAlongConnectors() ? 'Along the connectors, from where work starts' : 'Or the next connector, while a connector is selected'),
        unavailable: whyNotCycle,
      },
    },
    {
      id: 'select.previous',
      title: 'Select the previous shape',
      group: 'Select',
      keys: ['Shift+Tab'],
      keywords: 'cycle tab back backward',
      run: () => cycle(-1),
      enabled: canCycle,
      meta: { unavailable: whyNotCycle },
    },
    ...TOWARD.map(
      ({ id, key, title }): CommandDef => ({
        id: `select.${id}`,
        title,
        group: 'Select',
        keys: [key],
        keywords: 'nearest neighbour neighbor move focus jump walk',
        run: () => selectToward(id),
        enabled: hasShapes,
        meta: { family: { id: 'select.toward', title: 'Select the nearest shape in a direction' } },
      }),
    ),
    {
      id: 'select.add',
      title: 'Add to the selection',
      group: 'Select',
      keys: ['K'],
      keywords: 'extend multiple several more another keep hold pin shift click keyboard connect two align pick multi',
      run: addToSelection,
      enabled: hasShapes,
      checked: isHoldingSelection,
      meta: { hint: `Keeps what is selected while Tab and ${keyWord('Alt')}+arrows walk to another shape` },
    },
    {
      id: 'select.layer',
      title: 'Select everything on this layer',
      group: 'Select',
      keywords: 'all active layer contents',
      run: selectLayer,
      enabled: activeLayerIsOpen,
    },
    {
      id: 'select.connectors',
      title: 'Select the connectors of the selected shapes',
      group: 'Select',
      keywords: 'edges arrows lines attached links',
      run: selectConnectors,
      enabled: () => useUI.getState().selection.nodeIds.length > 0,
    },
    // With one zone selected: the flows that cross it, and one sentence that counts them.
    ...crossingCommands(),
    {
      id: 'select.sameKind',
      title: 'Select all shapes of the same kind',
      group: 'Select',
      keywords: 'similar alike type matching',
      run: selectSameKind,
      enabled: () => useUI.getState().selection.nodeIds.length > 0,
    },
  ]
}
