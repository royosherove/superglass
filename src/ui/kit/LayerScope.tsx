import type { ReactNode } from 'react'
import { FieldContext } from './fieldContext'
import { LayerContext } from './layer'
import type { LayerInfo } from './layer'
import { MenuBarContext } from './menuContext'
import { ToolbarContext } from './toolbarContext'

/**
 * Wraps the content of a floating layer (popover, dialog). It tells the content which layer it is in, and
 * cuts off what would otherwise be inherited through the React tree from wherever the layer was opened:
 * a Segmented inside a popover is not "in the toolbar" its trigger sits in, and a field inside it is not
 * named by the form row around the trigger.
 */
export function LayerScope({ layer, children }: { layer: LayerInfo; children: ReactNode }) {
  return (
    <LayerContext value={layer}>
      <ToolbarContext value={null}>
        <FieldContext value={null}>
          <MenuBarContext value={null}>{children}</MenuBarContext>
        </FieldContext>
      </ToolbarContext>
    </LayerContext>
  )
}
