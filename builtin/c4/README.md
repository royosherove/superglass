# C4 model

The C4 model as shapes, from a person and a software system down to a component, with a boundary and deployment nodes.

**When to use it.** When people who did not build a system must read its picture: who uses it, what it talks to and what it is made of. For a freer drawing, see
Architecture.

**How the shapes go together.** A person uses a software system. A system has the diagram of its containers inside it, and a container has the diagram of its
components inside it. An external system stands outside the system you describe.

- Pack `c4`: 10 shapes, all in the category Architecture (`superglass catalogue --group Architecture`). `--group` lists a whole category, from every pack.
- In the simple UI: the button "Shape…", under C4 model.
- In the advanced UI: the Library, under C4 model.
- From a terminal: `superglass catalogue --pack c4` prints this page.
- To add a shape by its id: `superglass add-shape <diagram> --concept c4-person`. `<diagram>` is a diagram's id or name, or a file; `superglass new <name>`
  makes one.
- As an [operation](../../docs/api.md#operations) from a terminal: `echo '[{"op":"addShape","concept":"c4-person"}]' | superglass apply <diagram> -`.
- To turn a drawing that exists into these shapes: `{ "op": "setNotation", "to": "c4" }`; `"to": "none"` turns it back
  ([setNotation](../../docs/api.md#setnotation)).
- With the MCP server: `get_catalogue` with `"pack": "c4"` answers this pack and `add_shapes` adds its shapes ([mcp.md](../../docs/mcp.md)).
- What can be set on one: `--kind`, `--label`, `--layer`, `--at`, `--zone`, `--size`, `--fill`, `--id`, `--in` (`superglass add-shape --help` says each).
- To join two shapes or put one inside a zone, a shape that holds other shapes: [Drawing](../../docs/cli.md#drawing) for the command line,
  [connect](../../docs/api.md#connect) and [addShape](../../docs/api.md#addshape) for an operation.
- To run a diagram, which sends simulated work through its shapes: `superglass run <diagram>`
  ([Factories and scenarios](../../docs/cli.md#factories-and-scenarios)).
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [Business apps](../business-apps/README.md), [Cloud](../cloud/README.md),
  [Cloudflare services](../cloudflare/README.md), [Data parts](../data-parts/README.md), [Data platforms](../data-platforms/README.md),
  [Everyday things](../everyday/README.md), [Google Cloud services](../gcp/README.md), [Identity parts](../identity-parts/README.md),
  [Incident response](../incident/README.md), [Network](../network/README.md), [Open Factory Spec](../open-factory/README.md),
  [Files and programs](../programs/README.md), [Text blocks](../text-blocks/README.md), [Threat modelling](../threat/README.md).
- These 10 look the same in every [icon set](../README.md#an-icon-set): 8 are plain outlines with their names, and no set has a picture of the 2 zones.
- A pack of your own: [Packs](../../docs/api.md#packs).
- All packs: [The packs](../README.md#the-packs).

## Shapes

- **C4 person** (`c4-person`): Someone using the system you describe.
  - Outline: person. Label: Person. Starts work when a diagram runs. Also found by: user actor role persona customer.
- **C4 software system** (`c4-software-system`): The system you describe, with its container diagram inside it.
  - Outline: rounded box. Label: Software system. Also found by: application product service.
- **C4 external system** (`c4-external-system`): A system that others build; the one you describe depends on it.
  - Outline: rounded box. Label: External system. Also found by: third party saas vendor partner.
- **C4 container** (`c4-container`): An app or a database that runs on its own, with its component diagram inside it.
  - Outline: rounded box. Label: Container. Also found by: service microservice api backend frontend web spa browser mobile function.
- **C4 database** (`c4-database`): A container that keeps data: a database or files.
  - Outline: cylinder. Label: Database.
- **C4 message queue** (`c4-queue`): A queue or a topic: a container that others write to and read from.
  - Outline: pipe. Label: Queue.
- **C4 component** (`c4-component`): A unit of a container that does one job.
  - Outline: box. Label: Component. Also found by: controller.
- **C4 boundary** (`c4-boundary`): One system, one container or one organisation, with its parts inside.
  - Outline: zone, which holds other shapes. Label: System boundary.
- **C4 deployment node** (`c4-deployment-node`): A machine or a cloud region that runs a container or holds another node.
  - Outline: zone, which holds other shapes. Label: Deployment node. Also found by: host docker kubernetes environment cluster.
- **C4 infrastructure node** (`c4-infrastructure-node`): A part of a deployment that runs no container.
  - Outline: box. Label: Infrastructure node. Also found by: network.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npm run packs:make` writes this page. -->
