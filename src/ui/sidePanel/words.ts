import { BUILD_ONLY_WHILE_PRESENTING } from '../modes/words'

/**
 * The side panel hidden and shown:
 * every word a person reads of it, once. The command (src/commands/defs/view.ts) and the two buttons
 * (./SideButtons.tsx) read their words here and write none of their own.
 */
export const SIDE_PANEL = {
  /** The one command: ticked while the panel is on the screen; run, it hides the panel or brings it back. */
  command: 'view.panel.side',
  /** The command's title, and the name of the button at the window's right edge while the panel is away. */
  title: 'Show side panel',
  /** The name of the button at the end of the panel's tabs. */
  hide: 'Hide side panel',
  hint: 'Design, Agent and the view’s own panel, at the right of the window',
  /** What the list of commands finds it by, beside its title. "bars": a person may call the panels "the side bars". */
  keywords: 'hide collapse sidebar side bar design agent layers properties right close panel bars toggle',
  /** Why it is greyed while presenting: the sentence the distraction-free build says there, true of this too. */
  whilePresenting: BUILD_ONLY_WHILE_PRESENTING,
  /** What a person calls the panel in one word: typed whole, it is as good as the title. */
  names: ['Sidebar', 'Sidebars'],
} as const
