import type { CSSProperties } from 'react'

/**
 * The look of what stands over an embedded diagram for its reader: a plain plate of the browser's own colours,
 * light or dark as the reader has set them, as the sentences are. The bar of the reader and the card of a shape
 * wear it.
 */
export const PLATE: CSSProperties = {
  border: '1px solid GrayText',
  borderRadius: '8px',
  font: '14px/1 system-ui, sans-serif',
  colorScheme: 'light dark',
  color: 'CanvasText',
  background: 'Canvas',
}
