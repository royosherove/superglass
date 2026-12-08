import { Command, Hand, Keyboard, MousePointer2, MoveUpRight } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { useUI } from '../store/uiStore'
import { IconButton, Toolbar, ToolbarGroup } from './kit'
import { armedConcept } from './rail/arm'
import { AWS_SECTION } from './rail/aws'
import { AwsDoor } from './rail/AwsDoor'
import { BasicShapesButton } from './rail/BasicShapesButton'
import { ConceptLibrary } from './rail/ConceptLibrary'
import { BASIC_SHAPES, factoryFamilies, familyLayout } from './rail/families'
import { FamilyButton } from './rail/FamilyButton'
import { FamilyStrip } from './rail/FamilyStrip'
import { useLastUsed } from './rail/lastUsed'
import { RailFrame } from './rail/railFrame'
import { chooseTool, openPalette, openShortcuts } from './rail/railOps'
import { chordOf, useRegistryVersion } from './rail/run'
import { useShapeTheme } from './rail/themes'
import './rail/rail.css'

/**
 * The tool rail: the tools, then the software factory, family by family, then the basic shapes and the
 * library of everything, with help at the foot. It is the same in the AI factory interface, in each of its
 * views, and in Basic.
 *
 * A family's button shows one of its concepts in the diagram's shape theme. Clicking it arms that concept;
 * the rest of the family is in the flyout beside it (the mark in its corner, a held press, a right-click,
 * or the Right arrow). Whatever is armed can also be dragged straight off the rail and dropped where the
 * pointer is released over the stage. Every button runs a command, so the rail does nothing the keyboard
 * cannot.
 */
export function ToolRail() {
  // Shortcuts in the tooltips come from the registry: follow it when commands are registered late.
  useRegistryVersion()
  const tool = useUI((s) => s.tool)
  const placing = useUI((s) => s.placing)
  const panHeld = useUI((s) => s.panHeld)
  // The pictures are the diagram's: a theme switch (from the library, a hotkey, undo) redraws the rail.
  const themeId = useShapeTheme()
  const used = useLastUsed()
  const families = useMemo(() => factoryFamilies(), [])
  // Tiles in a theme that has pictures, lines of basic shapes in one that has none: every family alike.
  const layout = useMemo(() => familyLayout(themeId), [themeId])
  /** The rail itself: its flyouts ask it where the stage starts (see RailFrame). */
  const rail = useRef<HTMLDivElement>(null)

  const concept = armedConcept(tool, placing)
  const placingImage = tool === 'place' && !!placing?.imageSrc
  const armedKind = tool === 'place' && placing?.kind && !placing.concept && !placing.imageSrc ? placing.kind : null

  return (
    <RailFrame value={rail}>
      <Toolbar ref={rail} orientation="vertical" flat className="rail" aria-label="Tools and shapes">
        <ToolbarGroup aria-label="Tools">
          <IconButton
            size="lg"
            icon={<MousePointer2 />}
            label="Select. Pick, move and resize things"
            shortcut={chordOf('tool.select')}
            // While Space is held the hand is in charge, whatever tool is chosen.
            active={tool === 'select' && !panHeld}
            tooltipSide="right"
            data-rail="select"
            onClick={() => chooseTool('select')}
          />
          <IconButton
            size="lg"
            icon={<Hand />}
            label="Hand. Drag to move around the diagram"
            shortcut={chordOf('tool.hand')}
            active={tool === 'hand' || panHeld}
            tooltipSide="right"
            data-rail="hand"
            onClick={() => chooseTool('hand')}
          />
          <IconButton
            size="lg"
            icon={<MoveUpRight />}
            label="Connect. Drag from one shape to another"
            shortcut={chordOf('tool.connect')}
            active={tool === 'connect' && !panHeld}
            tooltipSide="right"
            data-rail="connect"
            onClick={() => chooseTool('connect')}
          />
        </ToolbarGroup>

        <FamilyStrip>
          {families.map((family) => (
            <FamilyButton
              key={family.group}
              family={family}
              themeId={themeId}
              layout={layout}
              lastUsedId={used[family.group]}
              armedId={concept}
            />
          ))}
        </FamilyStrip>

        <ToolbarGroup className="rail__shapes" aria-label="Basic shapes and the library">
          <BasicShapesButton lastUsedKind={used[BASIC_SHAPES]} armedKind={armedKind} placingImage={placingImage} />
          <ConceptLibrary armed={concept} />
          <AwsDoor armed={concept} lastUsedId={used[AWS_SECTION]} />
        </ToolbarGroup>

        <ToolbarGroup className="rail__help" aria-label="Help">
          <IconButton
            size="lg"
            icon={<Command />}
            label="Find a command"
            shortcut={chordOf('help.palette')}
            tooltipSide="right"
            data-rail="palette"
            onClick={openPalette}
          />
          <IconButton
            size="lg"
            icon={<Keyboard />}
            label="Keyboard shortcuts"
            shortcut={chordOf('help.shortcuts')}
            tooltipSide="right"
            data-rail="shortcuts"
            onClick={openShortcuts}
          />
        </ToolbarGroup>
      </Toolbar>
    </RailFrame>
  )
}
