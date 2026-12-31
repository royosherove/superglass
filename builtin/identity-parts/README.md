# Identity parts

The parts of who may do what as shapes: a role, a token, a permission and a group.

**When to use it.** When a drawing shows who may do what: who takes on a role, what a token allows and who is in a group. For the rules as a whole, see Access
policy.

**How the shapes go together.** A person or a program takes on a Role for a while and gets a Token that holds for a short time. A Group shares what its members
may do. An Access policy says which Permissions a Role or a Group has.

- Pack `identity-parts`: 4 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every
  pack.
- In the simple UI: the button "Shape…", under Identity parts.
- In the advanced UI: the Library, under Identity parts.
- From a terminal: `superglass catalogue --pack identity-parts` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept identity-parts-role`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"identity-parts-role"}]' | superglass apply <diagram> -`.
- With the MCP server: `get_catalogue` with `"pack": "identity-parts"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [C4 model](../c4/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md),
  [Everyday things](../everyday/README.md), [Google Cloud services](../gcp/README.md), [Incident response](../incident/README.md),
  [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md),
  [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here takes no part when a diagram runs.

- **Role** (`identity-parts-role`): What a person or a program takes on for a while to be allowed something.
  - Outline: rounded box. Also found by: assume.
- **Token** (`identity-parts-token`): A pass that holds for a short time and says what its holder may do.
  - Outline: parallelogram. Also found by: temporary credentials session.
- **Permission** (`identity-parts-permission`): One thing that is allowed, such as reading a folder.
  - Outline: hexagon. Also found by: grant.
- **Group** (`identity-parts-group`): People or programs that share what they may do.
  - Outline: ellipse. Also found by: members.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
