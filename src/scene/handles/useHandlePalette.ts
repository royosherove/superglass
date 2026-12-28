import { useMemo } from 'react'
import { backgroundOf } from '../../model/backgroundOf'
import { useDoc } from '../../store/docStore'
import { handlePalette } from './palette'
import type { HandlePalette } from './palette'

/** Handle colours for the current scene background. */
export function useHandlePalette(): HandlePalette {
  const background = useDoc((s) => backgroundOf(s.doc))
  return useMemo(() => handlePalette(background), [background])
}
