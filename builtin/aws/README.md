# AWS services

AWS's services and the parts of those services as shapes, each drawn with AWS's own icon.

**When to use it.** When a system runs on AWS. For the frames round it, see Cloud; for the general shapes, see Architecture.

**How the shapes go together.** A request comes through Route 53, CloudFront and API Gateway to Lambda, ECS, EKS or EC2. The code uses S3, DynamoDB, RDS and
SQS. A part of a service, such as a bucket of S3, stands for one thing that the service holds.

- Pack `aws`: 343 services and 419 parts of services, in 24 categories.
- Each service and each part is one row of `service-rows.json` in this folder, and a new one is a new row there. The id of a row is never changed.
- To add a shape by its id: `superglass add-shape <diagram> --concept aws-bedrock-agents`. `<diagram>` is a diagram's id or name, or a file;
  `superglass new <name>` makes one.

The names of AWS's services and of their parts are AWS's, and these shapes are drawn with AWS's own icons: AWS Architecture Icons, © Amazon Web Services, Inc.
or its affiliates. All rights reserved. Superglass is not AWS's and is not endorsed by AWS.

<!-- Made from superglass-pack.json and service-rows.json: change those, then `npx vitest run src/api/packPages.test.ts -u` writes this page. -->
