import { AArrowDown, AArrowUp, Bold, Italic } from 'lucide-react'
import { backgroundOf } from '../../../model/backgroundOf'
import { resolveStroke } from '../../../model/colors'
import { PALETTE } from '../../../model/defaults'
import { useDoc } from '../../../store/docStore'
import { ColorField, IconButton, ToolbarGroup } from '../../kit'
import { patchNodes } from '../edits'
import { chordOf, oneUndoStep } from '../bind'
import { quick } from '../quickActions'
import { ColoursChip } from '../../shapeColours/ColoursChip'
import { PutInButton } from '../../putIn/PutInButton'
import { WrapButton } from '../../wrap/WrapButton'
import {
  AlignMenu,
  ChangeShapeButton,
  DeleteButton,
  DiagramGroup,
  DuplicateButton,
  FillGroup,
  LayerMenu,
  LockButton,
  MoreMenu,
  ShapeGroup,
} from './parts'
import type { ShapeToolProps } from './parts'

/**
 * What the floating toolbar offers for shapes. One shape gets the things people change most (colour, text,
 * kind, layer), the way into the diagram inside it when it has one, and a menu for the rest; several shapes
 * get what makes sense for a group (colour, what they are, lining them up). A locked selection gets only the way out, as
 * in Miro: the lock is the one thing you can do to it from here. (Opening a locked shape's diagram changes
 * nothing about the shape, so that stays.)
 */
export function ShapeTools(props: ShapeToolProps) {
  const { nodes, away } = props
  if (nodes.every((n) => n.locked)) {
    return (
      <>
        {nodes.length === 1 && <DiagramGroup node={nodes[0]} away={away} />}
        <ToolbarGroup aria-label="Lock">
          <LockButton locked away={away} />
        </ToolbarGroup>
      </>
    )
  }
  return nodes.length === 1 ? <OneShape {...props} /> : <SeveralShapes {...props} />
}

function OneShape({ nodes, ids, away }: ShapeToolProps) {
  const background = useDoc((s) => backgroundOf(s.doc))
  const node = nodes[0]
  // Free text has no body to fill or outline.
  const hasBody = node.kind !== 'text'
  const fillable = hasBody && node.kind !== 'image'
  // Artwork is drawn in its own lines: it has a body to recolour, but no border.
  const bordered = hasBody && node.kind !== 'art'

  return (
    <>
      <DiagramGroup node={node} away={away} />
      {fillable && <FillGroup nodes={nodes} away={away} />}
      {/* What is written or drawn on the shape is coloured from the chip (ui/shapeColours): it stands after the quick fills, and here where a shape has none. */}
      {(bordered || !fillable) && (
        <ToolbarGroup aria-label="Colours">
          {bordered && (
            <ColorField
              className="seltool__stroke"
              label="Border colour"
              value={node.style.stroke}
              swatches={PALETTE}
              allowAuto
              autoPreview={resolveStroke(node, background)}
              side={away}
              tooltipSide={away}
              onChange={(color) => patchNodes(ids, { style: { stroke: color } })}
              {...oneUndoStep}
            />
          )}
          {!fillable && <ColoursChip nodes={nodes} away={away} />}
        </ToolbarGroup>
      )}
      <ToolbarGroup aria-label="Text">
        <IconButton
          icon={<AArrowDown />}
          label="Smaller text"
          shortcut={chordOf('style.fontSmaller')}
          tooltipSide={away}
          onClick={quick.fontSmaller}
        />
        <IconButton
          icon={<AArrowUp />}
          label="Larger text"
          shortcut={chordOf('style.fontLarger')}
          tooltipSide={away}
          onClick={quick.fontLarger}
        />
        <IconButton
          icon={<Bold />}
          label="Bold"
          shortcut={chordOf('style.bold')}
          active={node.style.bold}
          tooltipSide={away}
          onClick={quick.bold}
        />
        <IconButton
          icon={<Italic />}
          label="Italic"
          shortcut={chordOf('style.italic')}
          active={node.style.italic}
          tooltipSide={away}
          onClick={quick.italic}
        />
      </ToolbarGroup>
      <ToolbarGroup aria-label="Shape and layer">
        <ChangeShapeButton away={away} />
        <LayerMenu nodes={nodes} ids={ids} away={away} />
        <PutInButton away={away} givesWay />
      </ToolbarGroup>
      <ToolbarGroup aria-label="Actions">
        <DuplicateButton away={away} />
        <LockButton locked={false} away={away} />
        <DeleteButton away={away} />
        <MoreMenu node={node} away={away} />
      </ToolbarGroup>
    </>
  )
}

function SeveralShapes({ nodes, away }: ShapeToolProps) {
  const fillable = nodes.some((n) => n.kind !== 'text' && n.kind !== 'image')
  return (
    <>
      {fillable ? (
        <FillGroup nodes={nodes} away={away} />
      ) : (
        <ToolbarGroup aria-label="Colours">
          <ColoursChip nodes={nodes} away={away} />
        </ToolbarGroup>
      )}
      <ShapeGroup away={away} />
      <ToolbarGroup aria-label="Arrange">
        <AlignMenu count={nodes.length} away={away} />
      </ToolbarGroup>
      <ToolbarGroup aria-label="Actions">
        <PutInButton away={away} />
        <WrapButton away={away} />
        <DuplicateButton away={away} />
        <DeleteButton away={away} />
      </ToolbarGroup>
    </>
  )
}
