# Text blocks

Words that stand on a drawing by themselves: a title, a block of code, the lines of a terminal.

**When to use it.** When a drawing needs a name that reads from far, or lines of code or of a shell as they were typed. For free words in the usual font, take
Text.

**How the shapes go together.** A Title is one large line. A Code block and a Terminal hold several lines and keep every space. Type over the words that each
comes with: size, colour and font are changed as those of any text or note.

- Pack `text-blocks`: 3 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Text blocks.
- In the advanced UI: the Library, under Text blocks.
- From a terminal: `superglass catalogue --pack text-blocks` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept text-blocks-title`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"text-blocks-title"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "text-blocks"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md),
  [Everyday things](../everyday/README.md), [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md),
  [Incident response](../incident/README.md), [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md),
  [Files and programs](../programs/README.md), [Threat modelling](../threat/README.md).
- In every [icon set](../README.md#an-icon-set) these 3 look the same: no set draws a picture of them.
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here takes no part when a diagram runs.

- **Title** (`text-blocks-title`): One large line in the monospace font: the name of a drawing or of a part of it.
  - Outline: text. Also found by: heading headline.
- **Code block** (`text-blocks-code-block`): Lines of code in the monospace font on a pale ground of their own, every space kept.
  - Outline: sticky note. Also found by: snippet.
- **Terminal** (`text-blocks-terminal`): The lines of a shell, in the monospace font on a dark ground: the first begins with a prompt.
  - Outline: sticky note. Label: $. Also found by: console.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
