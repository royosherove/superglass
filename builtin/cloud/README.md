# Cloud

The frames of a cloud drawing as zones, from an account and a region down to a subnet and a security group.

**When to use it.** When a drawing must show where each part of a system runs on a cloud and what the internet can reach. For the shapes that go inside, see
Architecture.

**How the shapes go together.** Nest them as your cloud does. Often a cloud account holds a region, a region holds a virtual network, and the network holds
availability zones with public and private subnets. A security group stands round the shapes that share its rules.

- Pack `cloud`: 7 shapes, all in the category Architecture (`superglass catalogue --group Architecture`).
- In the app: the Library, under Cloud.
- From a terminal: `superglass catalogue --pack cloud` prints this page.
- By id: `superglass add-shape <diagram> --concept cloud-account`, or [the operation](../../docs/api.md#operations)
  `{ "op": "addShape", "concept": "cloud-account" }`.
- What can be set on one: `superglass add-shape --help` (label, layer, place, zone, size, colour).
- To join two shapes or put one inside a zone: [Drawing](../../docs/cli.md#drawing) for the command line, [connect](../../docs/api.md#connect) and
  [addShape](../../docs/api.md#addshape) for an operation.
- Packs with shapes of the same category: [Abstract bindings](../abstract/README.md), [Architecture](../architecture/README.md),
  [Azure services](../azure/README.md), [C4 model](../c4/README.md), [Cloudflare services](../cloudflare/README.md),
  [Data platforms](../data-platforms/README.md), [Google Cloud services](../gcp/README.md), [Network](../network/README.md),
  [Open Factory Spec](../open-factory/README.md), [Files and programs](../programs/README.md), [Threat modelling](../threat/README.md).
- All packs: [The packs](../README.md#the-packs).

## Shapes

Every shape here has the same outline: zone, which holds other shapes.

- **Cloud account** (`cloud-account`): Everything one team or one project runs in a cloud and pays for on one bill.
  - Also found in the app by: subscription.
- **Region** (`cloud-region`): One part of the world where a cloud runs, and everything that runs there.
- **Virtual network** (`cloud-virtual-network`): A private network in a cloud, with its subnets and everything that runs in them.
  - Also found in the app by: vpc vnet.
- **Availability zone** (`cloud-availability-zone`): One group of data centres in a region: it keeps running when another zone fails.
  - Also found in the app by: az.
- **Public subnet** (`cloud-public-subnet`): A part of a virtual network that the internet can reach.
- **Private subnet** (`cloud-private-subnet`): A part of a virtual network that the internet cannot reach.
- **Security group** (`cloud-security-group`): The machines and services that share one set of rules for what may connect to them.

<!-- Made from this pack's files (superglass-pack.json, shapes/): change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
