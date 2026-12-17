import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  Copy,
  Ellipsis,
  Layers,
  Lock,
  LockOpen,
  Shapes,
  Trash2,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { getCommand, isEnabled, liveChord, runCommand } from '../../../commands/registry'
import { canEnter } from '../../../model/diagrams'
import { OPEN_LINKED, opensItsLink } from '../../../model/linkedDiagram'
import { drawnFill } from '../../../model/shapeColours'
import type { ID, NodeItem } from '../../../model/types'
import { useDoc } from '../../../store/docStore'
import { useUI } from '../../../store/uiStore'
import { saidReasons } from '../../chrome/menuItems'
import { registryLookup } from '../../chrome/menuModel'
import { Button, IconButton, MenuButton, Swatch, ToolbarGroup, Tooltip } from '../../kit'
import type { MenuItem, Side } from '../../kit'
import { ColoursChip } from '../../shapeColours/ColoursChip'
import { changeShapeDoor } from '../../turnInto/door'
import type { ArrangeMode } from '../arrange'
import { diagramInside, linkableDiagrams } from '../diagramLinks'
import { PART_TITLE } from '../partNames'
import { moveToLayer, shareDiagram } from '../edits'
import { chordOf } from '../bind'
import { DiagramGlyph, LayerGlyph } from '../glyphs'
import { common } from '../mixed'
import { ARTWORK_FILL, QUICK_FILLS } from '../options'
import { canArrange, commandAllows, quick } from '../quickActions'

/** The building blocks the floating toolbar is assembled from. */

export interface ShapeToolProps {
  nodes: NodeItem[]
  ids: ID[]
  /** The side of the bar that faces away from the selection: tooltips and palettes open there, off the shapes. */
  away: Side
}

/**
 * Eight everyday fills one click away, and after them the chip of the shapes' two colours (ui/shapeColours),
 * which shows the pair as the shapes wear it and opens the full palette for each.
 * Shapes made of artwork keep the colours they were drawn in: their fill is the colour of the body alone, and
 * when the selection is nothing but artwork every chip says so.
 */
export function FillGroup({ nodes, away }: Pick<ShapeToolProps, 'nodes' | 'away'>) {
  const fill = common(nodes, (n) => drawnFill(n).toLowerCase())
  const artwork = nodes.every((n) => n.kind === 'art')
  return (
    <ToolbarGroup aria-label={artwork ? ARTWORK_FILL : 'Fill'} className="seltool__swatches">
      {QUICK_FILLS.map((swatch) => (
        <Swatch
          key={swatch.id}
          className="seltool__quick"
          color={swatch.color}
          label={artwork ? `${swatch.name} body` : swatch.name}
          selected={fill === swatch.color.toLowerCase()}
          tooltipSide={away}
          // With Shift the colour goes to what is written or drawn on the shapes: Orange, then Shift and White.
          onClick={(e) => (e.shiftKey ? quick.text(swatch.id) : quick.fill(swatch.id, swatch.color))}
        />
      ))}
      <ColoursChip nodes={nodes} away={away} amongFills />
    </ToolbarGroup>
  )
}

/**
 * "Change shape…": the way to the list of every shape (ui/turnInto), which opens on what the selection is. It
 * stands on every bar that is over shapes, one or several, of whatever sorts, with or without their connectors:
 * the button is that command and nothing else (ui/turnInto/door.ts), live where the command is and greyed with
 * its sentence where it cannot run. Nothing while the command is not registered.
 */
export function ChangeShapeButton({ away }: Pick<ShapeToolProps, 'away'>) {
  const door = changeShapeDoor()
  if (!door) return null
  return <IconButton icon={<Shapes />} label={door.label} shortcut={door.chord} disabled={door.greyed} tooltipSide={away} onClick={door.open} />
}

/** The bar's group of one button for a selection that has no other thing to say of what its shapes are. */
export function ShapeGroup({ away }: Pick<ShapeToolProps, 'away'>) {
  return (
    <ToolbarGroup aria-label="Shape">
      <ChangeShapeButton away={away} />
    </ToolbarGroup>
  )
}

function commandItem(id: string): MenuItem | null {
  const command = getCommand(id)
  if (!command) return null
  return {
    id,
    label: command.title,
    shortcut: liveChord(id),
    disabled: !isEnabled(command),
    onSelect: () => runCommand(id),
  }
}

/** Every layer, top of the stack first, with the one the selection is on ticked. */
export function LayerMenu({ nodes, ids, away }: ShapeToolProps) {
  const layers = useDoc((s) => s.doc.layers)
  const current = common(nodes, (n) => n.layerId)
  const items = (): MenuItem[] => {
    // One step up or down has a key; offering it here is how people find it.
    const steps = [commandItem('layer.sendUp'), commandItem('layer.sendDown')].filter((item) => item !== null)
    const list: MenuItem[] = [...layers].reverse().map((layer) => ({
      id: layer.id,
      label: layer.visible ? layer.name : `${layer.name} (hidden)`,
      icon: <LayerGlyph color={layer.color} />,
      checked: layer.id === current,
      onSelect: () => moveToLayer(ids, layer.id),
    }))
    return steps.length > 0 ? [...list, { type: 'separator' }, ...steps] : list
  }
  return <MenuButton label="Move to layer" icon={<Layers />} items={items} tooltipSide={away} />
}

const ARRANGE_ITEMS: Array<Array<{ mode: ArrangeMode; label: string; icon: ReactNode }>> = [
  [
    { mode: 'alignLeft', label: 'Align left', icon: <AlignStartVertical /> },
    { mode: 'alignCenterX', label: 'Align centre', icon: <AlignCenterVertical /> },
    { mode: 'alignRight', label: 'Align right', icon: <AlignEndVertical /> },
  ],
  [
    { mode: 'alignTop', label: 'Align top', icon: <AlignStartHorizontal /> },
    { mode: 'alignCenterZ', label: 'Align middle', icon: <AlignCenterHorizontal /> },
    { mode: 'alignBottom', label: 'Align bottom', icon: <AlignEndHorizontal /> },
  ],
  [
    { mode: 'distributeX', label: 'Space evenly left to right', icon: <AlignHorizontalSpaceAround /> },
    { mode: 'distributeZ', label: 'Space evenly top to bottom', icon: <AlignVerticalSpaceAround /> },
  ],
]

/** The six ways to line shapes up and the two ways to space them out. */
export function AlignMenu({ count, away }: { count: number; away: Side }) {
  const items = (): MenuItem[] => {
    // A greyed row says why as a greyed row of the menu bar does, by the same rule: a line starts a run anew.
    const say = saidReasons()
    return ARRANGE_ITEMS.flatMap((group, index) => [
      ...(index > 0 ? [{ type: 'separator' } as const] : []),
      ...group.map(({ mode, label, icon }, place): MenuItem => {
        if (place === 0) say(undefined)
        const command = getCommand(`arrange.${mode}`)
        const disabled = !canArrange(mode, count)
        return {
          id: mode,
          // The command's own words, so the bar, the Arrange menu and the palette say the same thing; the
          // words above stand in only where the command is not registered.
          label: command?.title ?? label,
          icon,
          shortcut: chordOf(`arrange.${mode}`),
          ...say(disabled && command ? registryLookup.why?.(command) : undefined),
          disabled,
          onSelect: () => quick.arrange(mode),
        }
      }),
    ])
  }
  return <MenuButton label="Align and space" icon={<AlignStartVertical />} items={items} tooltipSide={away} />
}

/**
 * "Open", for a shape that has a diagram inside: the one thing the bar says in words, because it is the way
 * into that diagram. It wears the mark of the badge on the shape. Nothing for a shape without a diagram, but
 * for a Diagram shape: there it is the way to the diagram the shape links to.
 */
export function DiagramGroup({ node, away }: { node: NodeItem; away: Side }) {
  const has = useDoc((s) => diagramInside(s.doc, node) !== undefined)
  // A shape that sits inside its own diagram cannot open it: one is already in it.
  const enterable = useDoc((s) => canEnter(s.doc, node.id))
  // Nothing opens while the stage is between two diagrams. Subscribed, so the button comes back when that is over.
  const moving = useUI((s) => s.diagramTransition !== null)
  // A Diagram shape has the same button: it opens the diagram the shape links to.
  const linked = opensItsLink(node)
  if (!has && !linked) return null
  return (
    <ToolbarGroup aria-label={linked ? PART_TITLE.linked : PART_TITLE.inside}>
      <Tooltip
        content={linked ? OPEN_LINKED : enterable ? 'Open the diagram inside' : 'This is the diagram you are in'}
        shortcut={chordOf('diagram.open')}
        side={away}
      >
        <Button
          variant="ghost"
          className="seltool__open"
          icon={<DiagramGlyph />}
          disabled={(!linked && !enterable) || moving || !commandAllows('diagram.open')}
          onClick={quick.openDiagram}
        >
          Open
        </Button>
      </Tooltip>
    </ToolbarGroup>
  )
}

/**
 * What is done to one shape less often. Without a diagram inside: creating one, or sharing one that exists.
 * With one: taking it away again (opening it has its own button).
 */
export function MoreMenu({ node, away }: { node: NodeItem; away: Side }) {
  const items = (): MenuItem[] => {
    const { doc } = useDoc.getState()
    if (diagramInside(doc, node)) {
      return [
        ...(getCommand('diagram.unwrap') ? [{ id: 'diagram.unwrap', label: 'Unwrap this shape', shortcut: chordOf('diagram.unwrap'), disabled: !commandAllows('diagram.unwrap'), onSelect: () => void runCommand('diagram.unwrap') }] : []),
        {
          id: 'diagram.remove',
          label: 'Remove the diagram inside',
          shortcut: chordOf('diagram.remove'),
          disabled: !commandAllows('diagram.remove'),
          danger: true,
          onSelect: quick.removeDiagram,
        },
      ]
    }
    const create: MenuItem = {
      id: 'diagram.create',
      label: 'Create a diagram inside',
      icon: <DiagramGlyph />,
      shortcut: chordOf('diagram.create'),
      disabled: !commandAllows('diagram.create'),
      onSelect: quick.createDiagram,
    }
    const existing = linkableDiagrams(doc)
    if (existing.length === 0) return [create]
    return [
      create,
      {
        id: 'diagram.existing',
        label: 'Use an existing diagram',
        submenu: existing.map((diagram) => ({
          id: diagram.id,
          label: diagram.name,
          onSelect: () => shareDiagram([node.id], diagram.id),
        })),
      },
    ]
  }
  // "Put in…" (src/ui/putIn) leads whatever the menu holds, where its command exists: in AI factory.
  return <MenuButton label="More actions" icon={<Ellipsis />} align="end" items={() => [commandItem('shape.putIn') ?? [], items()].flat()} tooltipSide={away} />
}

export function DuplicateButton({ away }: { away: Side }) {
  return (
    <IconButton
      icon={<Copy />}
      label="Duplicate"
      shortcut={chordOf('edit.duplicate')}
      tooltipSide={away}
      onClick={quick.duplicate}
    />
  )
}

export function LockButton({ locked, away }: { locked: boolean; away: Side }) {
  return (
    <IconButton
      icon={locked ? <Lock /> : <LockOpen />}
      label={locked ? 'Unlock' : 'Lock'}
      shortcut={chordOf('edit.lock')}
      active={locked}
      tooltipSide={away}
      onClick={quick.lock}
    />
  )
}

export function DeleteButton({ away }: { away: Side }) {
  return (
    <IconButton
      icon={<Trash2 />}
      label="Delete"
      shortcut={chordOf('edit.delete')}
      tooltipSide={away}
      onClick={quick.remove}
    />
  )
}
