import { addArtworkFromFile } from '../../art/importSvg'
import { ADD_ARTWORK } from '../../drop/words'
import { awsOwnWords } from '../../model/aws'
import { AWS_PACK_NAME } from '../../model/awsPackAwaySays'
import { AWS_CONCEPTS, AWS_RESOURCE_CONCEPTS, awsPackLaysShapes, CONCEPTS, KINDS } from '../../model/defaults'
import type { ConceptSpec } from '../../model/defaults'
import type { ID, NodeItem, ShapeKind, Vec2 } from '../../model/types'
import { connectToItself, takesLoop } from '../../scene/interaction/create'
import { useUI } from '../../store/uiStore'
import { openAwsDoor } from '../../ui/rail/awsDoorOpen'
import { SVG_FILES } from '../artwork'
import { addConnectedShape, canAddConnected, connectSelection, takesShapes } from '../connectedShape'
import type { ConnectedWhere } from '../connectedShape'
import { currentDoc, dropPoint, keyHint, layerForNewShapes, onlySelectedNode, toast } from '../context'
import { releaseSelection } from '../hold'
import { addImageFromFile, pickFiles, pickImageFiles } from '../images'
import { inFactory } from '../interface'
import type { CommandDef } from '../meta'

/** The door of the pack of AWS: the rail's panel of its shapes, under the pack's name. */
const awsDoor = (): CommandDef => ({
  id: 'insert.aws',
  title: AWS_PACK_NAME,
  group: 'Insert',
  // A for AWS, with Alt: A alone is the cloud shape, and no command of either interface or of a view stands here.
  keys: ['Alt+A'],
  keywords: 'amazon cloud bedrock agentcore icons shapes library door open',
  run: openAwsDoor,
  // The door is the rail's, and presenting hides the rail (the specification's 2.8): Esc ends that first.
  enabled: () => !useUI.getState().presenting,
  meta: { hint: "Shapes with AWS's own icons, category by category", unavailable: () => `Stop presenting${keyHint('factory.present.end')} first` },
})

/**
 * The shape hotkeys of ARCHITECTURE.md section 6. `image` and `art` are not armed: a picture and a piece of
 * artwork come from a file, so `insert.image` and `insert.artwork` open a file picker instead.
 */
const KIND_KEYS: Array<[ShapeKind, string]> = [
  ['roundedBox', 'R'],
  ['box', 'B'],
  ['diamond', 'D'],
  ['ellipse', 'O'],
  ['hexagon', 'X'],
  ['parallelogram', 'I'],
  ['cloud', 'A'],
  ['cylinder', 'S'],
  ['pipe', 'Q'],
  ['person', 'U'],
  ['actor', 'Shift+U'],
  ['note', 'N'],
  ['text', 'T'],
  ['zone', 'Z'],
]

/** Words people type for a shape that are not in its name or hint. */
const KIND_WORDS: Partial<Record<ShapeKind, string>> = {
  roundedBox: 'rectangle rounded square card node service step add insert shape',
  box: 'rectangle square block add insert shape',
  diamond: 'decision rhombus branch condition if add insert shape',
  ellipse: 'circle oval round start end add insert shape',
  hexagon: 'gateway add insert shape',
  parallelogram: 'input output io data add insert shape',
  cloud: 'agent external internet saas add insert shape',
  cylinder: 'database db store storage drum add insert shape',
  pipe: 'queue topic stream bus kafka tube add insert shape',
  person: 'user human actor icon people add insert shape',
  actor: 'user person human figure standing people 3d add insert shape',
  note: 'sticky postit comment annotation add insert shape',
  text: 'label caption heading title words add insert',
  zone: 'group boundary region container frame area swimlane add insert',
}

function insertKind(kind: ShapeKind, key: string): CommandDef {
  const spec = KINDS[kind]
  return {
    id: `insert.${kind}`,
    title: spec.name,
    group: 'Insert',
    keys: [key],
    keywords: `${spec.hint} ${KIND_WORDS[kind] ?? ''}`,
    run: () => useUI.getState().startPlacing({ kind }),
    checked: () => {
      const { tool, placing } = useUI.getState()
      return tool === 'place' && !!placing && placing.kind === kind && !placing.concept && !placing.imageSrc
    },
    meta: { hint: spec.hint },
  }
}

/**
 * What AWS itself calls a concept where the app words it otherwise ("Amazon S3", "Amazon Bedrock"): a person who
 * learned that still types it, so each is a word of the search and, typed whole, as good as the title typed whole.
 */
const awsOwn = (concept: ConceptSpec): string[] => Object.values(awsOwnWords(concept.id))

/** What the id of a command that adds a concept begins with; the concept's id follows. */
const ADDS_CONCEPT = 'insert.concept.'

/** The id of the concept a command adds, by the command's id; undefined for a command that adds none. */
export function conceptAdded(commandId: string): string | undefined {
  return commandId.startsWith(ADDS_CONCEPT) ? commandId.slice(ADDS_CONCEPT.length) : undefined
}

export function insertConcept(concept: ConceptSpec): CommandDef {
  // The id spells out what people abbreviate ("e2e tests", "pr event", "kiro cli"), so its words are searched too.
  const idWords = concept.id.replaceAll('-', ' ')
  const own = awsOwn(concept)
  return {
    id: `${ADDS_CONCEPT}${concept.id}`,
    title: concept.name,
    group: 'Insert',
    keywords: [concept.label, ...own, idWords, concept.hint, concept.group, 'concept add insert'].join(' '),
    run: () => useUI.getState().startPlacing({ concept: concept.id }),
    checked: () => {
      const { tool, placing } = useUI.getState()
      return tool === 'place' && placing?.concept === concept.id
    },
    meta: { hint: concept.hint, swatch: concept.style?.fill, ...(own.length > 0 && { names: own }) },
  }
}

/**
 * A service of AWS, or a part of one: found by its whole name (the title), and by its short word ("S3"), its
 * label ("AWS S3") and its name without the vendor's word typed whole, which is as good as the title typed
 * whole. So is what AWS itself calls it (`awsOwn`). The category it is shelved in and the family it runs as are
 * words too.
 */
function insertAwsConcept(concept: ConceptSpec): CommandDef {
  const short = concept.aws?.short ?? ''
  const category = concept.aws?.category ?? ''
  const plain = (text: string) => text.replace(/^AWS /, '')
  const own = awsOwn(concept)
  const base = insertConcept(concept)
  return {
    ...base,
    keywords: [short, concept.label, ...own, concept.id.replaceAll('-', ' '), concept.hint, concept.group, category, 'aws concept add insert'].join(' '),
    // Where nobody has written what it is for, the row says where AWS shelves it.
    meta: { hint: concept.hint === '' ? category : concept.hint, swatch: concept.style?.fill, names: [...new Set([short, concept.label, plain(concept.label), plain(concept.name), ...own])] },
  }
}

/**
 * Asks for files and adds each one as a shape, the second and later ones stepping down and to the right of
 * the first so that none hides another. All of them end up selected.
 */
async function insertFiles(pick: () => Promise<File[]>, add: (file: File, at: Vec2) => Promise<ID | null>): Promise<void> {
  // Say so before the file picker opens, not after a file has been chosen.
  const layer = layerForNewShapes()
  if (!layer) return
  const files = await pick()
  if (files.length === 0) return
  const start = dropPoint(layer.id)
  const step = Math.max(20, currentDoc().settings.gridSize) * 2
  const added: ID[] = []
  for (const file of files) {
    const id = await add(file, { x: start.x + added.length * step, z: start.z + added.length * step })
    if (id) added.push(id)
  }
  if (added.length > 1) useUI.getState().select({ nodeIds: added })
}

function insertImages(): Promise<void> {
  return insertFiles(pickImageFiles, addImageFromFile)
}

function insertArtwork(): Promise<void> {
  return insertFiles(() => pickFiles(SVG_FILES), addArtworkFromFile)
}

const CONNECTED: Array<{ id: string; where: ConnectedWhere; title: string; key: string; words: string }> = [
  { id: 'east', where: 'right', title: 'Add connected shape to the right', key: 'Mod+ArrowRight', words: 'east next' },
  { id: 'west', where: 'left', title: 'Add connected shape to the left', key: 'Mod+ArrowLeft', words: 'west previous' },
  { id: 'north', where: 'up', title: 'Add connected shape above', key: 'Mod+ArrowUp', words: 'north up' },
  { id: 'south', where: 'down', title: 'Add connected shape below', key: 'Mod+ArrowDown', words: 'south down' },
  {
    id: 'above',
    where: 'above',
    title: 'Add connected shape on the layer above',
    key: 'Alt+Mod+ArrowUp',
    words: 'upper upstairs higher level',
  },
  {
    id: 'below',
    where: 'below',
    title: 'Add connected shape on the layer below',
    key: 'Alt+Mod+ArrowDown',
    words: 'lower downstairs level underneath',
  },
]

/**
 * Why a command that draws from the one selected shape rests. Greyed with one shape selected means that its layer
 * cannot be drawn on (`takesShapes`).
 */
const whyNotFromOne = (): string => (onlySelectedNode() ? 'The layer of the selected shape is hidden or locked' : 'Select one shape first')

/** The one selected shape, where it can be connected to itself now: no zone, and on a layer that can be drawn on. */
function shapeToLoop(): NodeItem | null {
  const shape = onlySelectedNode()
  return shape && takesLoop(shape) && takesShapes(shape.layerId) ? shape : null
}

/** Why "Connect this shape to itself" rests: the one selected shape is a zone, or what keeps any shape from being drawn from. */
function whyNoLoop(): string {
  const shape = onlySelectedNode()
  return shape && !takesLoop(shape) ? 'A zone cannot be connected to itself' : whyNotFromOne()
}

function insertConnected(entry: (typeof CONNECTED)[number]): CommandDef {
  const onOtherLayer = entry.where === 'above' || entry.where === 'below'
  return {
    id: `insert.connected.${entry.id}`,
    title: entry.title,
    group: 'Insert',
    keys: [entry.key],
    keywords: `${entry.words} linked attach chain flow new node arrow connector quick`,
    run: () => {
      addConnectedShape(entry.where)
    },
    enabled: canAddConnected,
    meta: {
      unavailable: whyNotFromOne,
      family: onOtherLayer
        ? { id: 'insert.connected.layer', title: 'Add a connected shape on the layer above or below' }
        : { id: 'insert.connected', title: 'Add a connected shape next to the selected one' },
      // The rows of the two on another layer have the longer titles: the same sentence in fewer words there.
      hint: onOtherLayer ? 'A copy, joined by a connector; type its name' : 'A copy of this shape, joined by a connector; type its name',
    },
  }
}

export function insertCommands(): CommandDef[] {
  return [
    ...KIND_KEYS.map(([kind, key]) => insertKind(kind, key)),
    {
      id: 'insert.image',
      title: KINDS.image.name,
      group: 'Insert',
      keys: ['Shift+I'],
      keywords: `${KINDS.image.hint} picture photo logo screenshot png jpeg svg file upload add insert`,
      run: insertImages,
      meta: { hint: 'Choose pictures from your computer' },
    },
    {
      id: 'insert.artwork',
      title: ADD_ARTWORK,
      group: 'Insert',
      keys: ['M'],
      keywords: `${KINDS.art.hint} svg vector icon logo pictogram symbol token picture drawing own custom import upload file shape insert`,
      run: insertArtwork,
      meta: { hint: 'A picture that becomes a shape, in relief in 3D' },
    },
    ...CONNECTED.map(insertConnected),
    {
      id: 'insert.connector',
      title: 'Connect the selected shapes',
      group: 'Insert',
      // Shift and the key of the Connector tool. (J, which this had, is the way into the agent chat now.)
      keys: ['Shift+C'],
      keywords: 'join link arrow line edge connector between chain two existing',
      run: () => {
        const added = connectSelection()
        if (added === 0) toast('Those shapes are already connected in that order.')
        // AI factory: the shapes that were kept while the walk went on are joined now, so the keeping ends
        // here and the status bar stops saying it: both stay selected, and the next Tab walks on from the last.
        if (inFactory()) releaseSelection()
      },
      enabled: () => useUI.getState().selection.nodeIds.length >= 2,
      meta: {
        hint: () =>
          useUI.getState().selection.nodeIds.length >= 2
            ? 'In the order they were selected'
            : `Select two shapes or more first. From the keyboard, Add to the selection${keyHint('select.add')} keeps one while you walk to the next`,
      },
    },
    {
      // The loop a pull out of the shape's right dot makes (`connectToItself`), for a hand that is on the keys.
      id: 'insert.loop',
      title: 'Connect this shape to itself',
      group: 'Insert',
      keywords: 'loop recursive recursion again',
      run: () => {
        const shape = shapeToLoop()
        if (!shape) return
        connectToItself(shape.id)
        // The loop is selected to be worked on: its bar and its handles come with the Select tool.
        const ui = useUI.getState()
        if (ui.tool !== 'select') ui.setTool('select')
      },
      enabled: () => shapeToLoop() !== null,
      meta: { hint: 'For work that repeats or calls itself', unavailable: whyNoLoop },
    },
    ...CONCEPTS.map(insertConcept),
    // The door is the pack's: where the pack of AWS brought no shape there is no command of it, and its chord runs nothing.
    ...(awsPackLaysShapes() ? [awsDoor()] : []),
    ...AWS_CONCEPTS.map(insertAwsConcept),
    ...AWS_RESOURCE_CONCEPTS.map(insertAwsConcept),
  ]
}
