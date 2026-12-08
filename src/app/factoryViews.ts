import { FACTORY_VIEWS } from '../store/uiStore'
import { viewLoadEnded } from '../ui/factory/lifecycle'

/**
 * Loads the views of the AI factory interface (docs/design/ai-factory-core.md, 8.1). Each view registers itself
 * when its module is evaluated: `src/ui/factory/<view>/index.ts` calls `registerFactoryView` and
 * `registerViewCommands`. Nothing else imports the view folders, so this is what puts a view on the screen.
 *
 * Each is loaded on its own and after the app has started: a view that fails to load is reported and left out,
 * and the rest of the app, the other views included, works without it. The shell is told when a view's folder
 * has ended loading, well or not (`viewLoadEnded`): a view that is offered only once it has a card is then not
 * kept open for a card that will not come.
 */
export function loadFactoryViews(): void {
  const views = import.meta.glob('../ui/factory/{build,story,simulate,observe,bottleneck,movie,phases}/index.ts')
  for (const [path, load] of Object.entries(views)) {
    const view = FACTORY_VIEWS.find((one) => path.endsWith(`/${one}/index.ts`))
    load()
      .catch((error: unknown) => {
        console.error(`The AI factory view in ${path} could not be loaded.`, error)
      })
      .then(() => {
        if (view) viewLoadEnded(view)
      })
  }
}
