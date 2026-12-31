# Incident response

The shapes of an incident response playbook: what went wrong, the parts of the response, the actions and the evidence.

**When to use it.** To draw how a team answers a security incident and to walk it in an exercise. The steps, forks, signals and people are shapes of the other
packs.

**How the shapes go together.** An Incident stands before the first Response phase, and the phases follow in a row. A Response action is a step that changes the
system. Evidence is what is kept. A STRIDE mark of Threat modelling, grouped with an Incident, says its kind.

- Pack `incident`: 4 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under Incident response.
- In the advanced UI: the Library, under Incident response.
- From a terminal: `superglass catalogue --pack incident` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept incident-case`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"incident-case"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "incident"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)). No shape of this pack starts work: add one that does, such as Trigger (`trigger`) of
  the pack [Triggers](../triggers/README.md), and connect it to the shape that works first.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md),
  [Everyday things](../everyday/README.md), [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md),
  [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- These 4 look the same in every [icon set](../README.md#an-icon-set): 3 are the pack's own pictures, and no set has a picture of the zone.
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here but Response phase has the same outline: its own picture.

- **Incident** (`incident-case`): What went wrong, as the team names it.
  - Takes no part when a diagram runs.
- **Response phase** (`incident-phase`): One part of a response, such as containment: its steps stand inside.
  - Outline: zone, which holds other shapes.
- **Response action** (`incident-action`): A step that changes the system, such as switching a key off.
  - Label: Action.
- **Evidence** (`incident-evidence`): Something kept as proof of what happened.
  - Takes no part when a diagram runs.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
