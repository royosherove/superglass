import { useMemo } from 'react'
import { useDoc } from '../../store/docStore'
import { handlePalette } from './palette'
import type { HandlePalette } from './palette'

/** Handle colours for the current scene background. */
export function useHandlePalette(): HandlePalette {
  const background = useDoc((s) => s.doc.settings.background)
  return useMemo(() => handlePalette(background), [background])
}
