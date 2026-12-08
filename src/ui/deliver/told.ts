import type { DocumentTold, SectionId } from '../../api/document'
import { useUI } from '../../store/uiStore'

/**
 * What the page tells the document's one function, wherever it makes one (the file, the print, the copy, the
 * dialog's preview): the moment, the sections wanted (absent: all), that it is made in Basic, where nothing
 * runs and nothing is checked, and the phase that holds the stage: the document is of what the person sees.
 */
export function toldNow(sections?: readonly SectionId[]): DocumentTold {
  const { appMode, phaseHolds } = useUI.getState()
  return { made: new Date().toISOString(), ...(sections === undefined ? {} : { sections }), ...(appMode === 'basic' ? { inBasic: true } : {}), ...(phaseHolds ? { phase: phaseHolds.phase } : {}) }
}
