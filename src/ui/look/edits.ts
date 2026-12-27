import { currentDoc, selectedEdges, selectedNodes } from '../../commands/context'
import { connectorsTakingFont, takesIconMode } from '../../look/fields'
import { INKS_DRAWN, SHELL_INKS } from '../../look/labelInks'
import { createNode } from '../../model/defaults'
import { promptSwapped } from '../../model/prompt'
import type { ArchDocument, EdgeItem, IconMode, LabelMode, NodeItem, ShapeFont } from '../../model/types'
import { wordsAreAll } from '../../model/wordsAreAll'
import { TAB, titleOnTab, withTitleAs } from '../../model/zoneWords'
import { useDoc } from '../../store/docStore'
import { withinLabelLimit } from '../inspector/limits'

/** The selected shapes whose words are the shape: text shapes and notes. A prompt and the inks of a kind are laid on these alone. */
function selectedWords(): NodeItem[] {
  return selectedNodes().filter(wordsAreAll)
}

/** The selected connectors whose label can be set in a font. */
function selectedLabelledLines(): EdgeItem[] {
  return connectorsTakingFont(currentDoc(), selectedEdges())
}

/** Everything selected that can be set in a font: the name or the words of every shape, and the labels of connectors. */
export function selectedFontTakers(): Array<NodeItem | EdgeItem> {
  return [...selectedNodes(), ...selectedLabelledLines()]
}

/**
 * Sets the name or the words of every selected shape and the labels of the selected connectors in a font, or
 * in the usual one, which leaves no key, as ONE undo step; none where every one of them is set so already.
 */
export function layFont(font: ShapeFont | undefined): void {
  const differs = (item: NodeItem | EdgeItem): boolean => item.style.font !== font
  const nodeIds = selectedNodes().filter(differs).map((node) => node.id)
  const edgeIds = selectedLabelledLines().filter(differs).map((edge) => edge.id)
  if (nodeIds.length + edgeIds.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const { style } of [...nodeIds.map((id) => draft.nodes[id]), ...edgeIds.map((id) => draft.edges[id])]) {
      if (font === undefined) delete style.font
      else style.font = font
    }
  })
}

/** The selected shapes that are drawn as an icon. */
export function selectedIcons(): NodeItem[] {
  return selectedNodes().filter(takesIconMode)
}

/**
 * Every diagram of a drawing, each once, where the document keeps it as it is now: on the stage, under an open
 * one, inside a shape. The entry of the open diagram and of each one under it is left out: it is out of date
 * until that diagram is closed, and its shapes are the ones on the stage or in the trail.
 */
function everyDiagram(doc: ArchDocument): Array<Pick<ArchDocument, 'nodes'>> {
  const trail = doc.trail ?? []
  const outOfDate = new Set([doc.openDiagramId, ...trail.map((frame) => frame.diagramId)])
  const inside = Object.entries(doc.diagrams ?? {}).flatMap(([id, diagram]) => (outOfDate.has(id) ? [] : [diagram]))
  return [doc, ...trail, ...inside]
}

/** True where the drawing has a shape that is drawn as an icon, in any of its diagrams. */
export function drawingHasIcons(): boolean {
  return everyDiagram(useDoc.getState().doc).some((diagram) => Object.values(diagram.nodes).some(takesIconMode))
}

/**
 * Draws icons in one colour, or as they were made, which leaves no key: the selected ones, or with `everywhere`
 * every icon of every diagram of the drawing. ONE undo step; none where each of them is drawn so already.
 */
export function layIconMode(mode: IconMode | undefined, everywhere: boolean): void {
  const selected = new Set(selectedIcons().map((node) => node.id))
  const reach = (doc: ArchDocument): Array<Pick<ArchDocument, 'nodes'>> => (everywhere ? everyDiagram(doc) : [doc])
  const due = (node: NodeItem): boolean => node.style.iconMode !== mode && (everywhere ? takesIconMode(node) : selected.has(node.id))
  const { doc, apply } = useDoc.getState()
  if (!reach(doc).some((diagram) => Object.values(diagram.nodes).some(due))) return
  apply((draft) => {
    for (const diagram of reach(draft)) {
      for (const node of Object.values(diagram.nodes)) {
        if (!due(node)) continue
        if (mode === undefined) delete node.style.iconMode
        else node.style.iconMode = mode
      }
    }
  })
}

/**
 * Shows the name of each selected shape one way, whatever the drawing says for the others: floating and facing
 * the reader, or lying on the shape; or, with no way, as the drawing has it again, which leaves no key. A way
 * equal to the drawing's is written and kept. ONE undo step; none where every one of them is so already.
 */
export function layLabelMode(mode: LabelMode | undefined): void {
  const ids = selectedNodes()
    .filter((node) => node.style.labelMode !== mode)
    .map((node) => node.id)
  if (ids.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const id of ids) {
      const { style } = draft.nodes[id]
      if (mode === undefined) delete style.labelMode
      else style.labelMode = mode
    }
  })
}

/** The selected shapes that are zones. */
export function selectedZones(): NodeItem[] {
  return selectedNodes().filter((node) => node.kind === 'zone')
}

/** True while a zone is selected and every selected zone lays its title on a tab. */
export function zoneTitlesOnTab(): boolean {
  const zones = selectedZones()
  return zones.length > 0 && zones.every((zone) => titleOnTab(zone.kind, zone.style))
}

/**
 * Lays the title of every selected zone on a tab or, where each of them has it there already, takes the tab off
 * them all, which leaves no key: by the hand of the model. A selected shape that is no zone is not written.
 * ONE undo step; none with no zone selected.
 */
export function toggleZoneTitleTab(): void {
  const word = zoneTitlesOnTab() ? undefined : TAB
  const ids = selectedZones()
    .filter((zone) => withTitleAs(zone.style, word) !== zone.style)
    .map((zone) => zone.id)
  if (ids.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const id of ids) draft.nodes[id].style = withTitleAs(draft.nodes[id].style, word)
  })
}

const keepsOwnLabel = (node: NodeItem): boolean => node.style.labelMode !== undefined

/** How many shapes of each diagram keep a way of their own, by its table of shapes: a diagram that did not change is not walked again. */
const OWN_LABELS_COUNTED = new WeakMap<object, number>()

function ownLabelsIn({ nodes }: Pick<ArchDocument, 'nodes'>): number {
  const counted = OWN_LABELS_COUNTED.get(nodes)
  if (counted !== undefined) return counted
  const count = Object.values(nodes).filter(keepsOwnLabel).length
  OWN_LABELS_COUNTED.set(nodes, count)
  return count
}

/** How many shapes of a drawing keep a way of their own for their name, in every diagram of it: the shapes that `clearLabelModes` gives back to the drawing. */
export function shapesWithOwnLabel(doc: ArchDocument): number {
  return everyDiagram(doc).reduce((sum, diagram) => sum + ownLabelsIn(diagram), 0)
}

/** Gives every shape of every diagram of the drawing back to the way the drawing has: no shape keeps a key. ONE undo step; none where no shape keeps one. */
export function clearLabelModes(): void {
  const { doc, apply } = useDoc.getState()
  if (shapesWithOwnLabel(doc) === 0) return
  apply((draft) => {
    for (const diagram of everyDiagram(draft)) {
      for (const node of Object.values(diagram.nodes)) {
        if (keepsOwnLabel(node)) delete node.style.labelMode
      }
    }
  })
}

/** The sign of a new Terminal, as the file of that shape says it: the one that the row of the prompt lays. */
export function terminalPrompt(): string {
  return createNode({ concept: 'text-blocks-terminal', layerId: '' }).style.prompt ?? '$'
}

/** The selected texts and notes that are set in the monospace font: the shapes that a prompt is laid on. */
export function selectedMonoWords(): NodeItem[] {
  return selectedWords().filter((node) => node.style.font === 'mono')
}

/** The selected shapes that a word of a label can be taken off: those, and every shape whose style says that word, whatever its font. */
function selectedHoldersOf(word: 'prompt' | 'inks'): NodeItem[] {
  return selectedNodes().filter((node) => node.style[word] !== undefined || (wordsAreAll(node) && node.style.font === 'mono'))
}

/** The selected shapes that a prompt can be taken off. */
export const selectedPromptHolders = (): NodeItem[] => selectedHoldersOf('prompt')

/** The selected shapes that the inks of a label can be taken off. */
export const selectedInksHolders = (): NodeItem[] => selectedHoldersOf('inks')

/**
 * Lays a prompt on the selected texts and notes in the monospace font, or with none takes the prompt off every
 * selected shape that says one. The label follows in the same step: the old sign goes from the head of its
 * first line and the new one comes; a label at its longest gives way at its end. ONE undo step; none where
 * every one of them is so already.
 */
export function layPrompt(prompt: string | undefined): void {
  const ids = (prompt === undefined ? selectedNodes() : selectedMonoWords()).filter((node) => node.style.prompt !== prompt).map((node) => node.id)
  if (ids.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const id of ids) {
      const node = draft.nodes[id]
      const was = node.style.prompt
      if (prompt === undefined) delete node.style.prompt
      else node.style.prompt = prompt
      node.label = withinLabelLimit(promptSwapped(node.label, was, prompt))
    }
  })
}

/**
 * The word that the row of the colours by kind lays on this shape: the one that the file of its own ready-made
 * shape says for a new one, where this build draws that word (code on a Code block, shell on a Terminal); on
 * every other shape the word of a shell.
 */
export function inksByKind(node: NodeItem): string {
  const said = node.concept === undefined ? undefined : createNode({ concept: node.concept, layerId: node.layerId }).style.inks
  return said !== undefined && INKS_DRAWN.includes(said) ? said : SHELL_INKS
}

/** Writes on each of these shapes the inks that `word` says for it, or takes them off where it says none. No label changes. ONE undo step; none where every one of them is so already. */
function writeInks(nodes: readonly NodeItem[], word: (node: NodeItem) => string | undefined): void {
  const turned = nodes.map((node) => [node, word(node)] as const).filter(([node, inks]) => node.style.inks !== inks)
  if (turned.length === 0) return
  useDoc.getState().apply((draft) => {
    for (const [{ id }, inks] of turned) {
      if (inks === undefined) delete draft.nodes[id].style.inks
      else draft.nodes[id].style.inks = inks
    }
  })
}

/** Lays on the label of each selected text or note in the monospace font the inks of its kind. */
export const layInksByKind = (): void => writeInks(selectedMonoWords(), inksByKind)

/** Takes the inks off every selected shape that says them. */
export const layOneInk = (): void => writeInks(selectedNodes(), () => undefined)
