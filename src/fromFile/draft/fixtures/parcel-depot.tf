# A made-up Terraform file of Superglass's own writing, from memory of the form: no company's file.

variable "depot_name" {
  type    = string
  default = "depot"
}

variable "log_groups" {
  type    = number
  default = 1
}

data "aws_iam_policy_document" "assume" {
  statement {
    actions = ["sts:AssumeRole"]

    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_vpc" "depot" {
  cidr_block = "10.0.0.0/16"
}

resource "aws_subnet" "north" {
  vpc_id     = aws_vpc.depot.id
  cidr_block = "10.0.1.0/24"
}

resource "aws_subnet" "south" {
  vpc_id     = aws_vpc.depot.id
  cidr_block = "10.0.2.0/24"
}

resource "random_id" "suffix" {
  byte_length = 4
}

resource "aws_s3_bucket" "labels" {
  bucket = "${var.depot_name}-labels-${random_id.suffix.hex}"
}

resource "aws_sqs_queue" "parcels" {
  name                       = "${var.depot_name}-parcels"
  visibility_timeout_seconds = 60
}

resource "aws_dynamodb_table" "routes" {
  name         = "${var.depot_name}-routes"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "route"

  attribute {
    name = "route"
    type = "S"
  }
}

resource "aws_iam_role" "sorter" {
  name               = "${var.depot_name}-sorter"
  assume_role_policy = data.aws_iam_policy_document.assume.json
}

resource "aws_iam_role_policy" "sorter_queue" {
  role = aws_iam_role.sorter.id

  policy = jsonencode({
    Statement = [{
      Effect   = "Allow"
      Action   = "sqs:ReceiveMessage"
      Resource = aws_sqs_queue.parcels.arn
    }]
  })
}

resource "aws_iam_role_policy_attachment" "sorter_network" {
  role       = aws_iam_role.sorter.name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSLambdaVPCAccessExecutionRole"
}

resource "aws_cloudwatch_log_group" "sorter" {
  count             = var.log_groups
  name              = "/depot/sorter-${count.index}"
  retention_in_days = 14
}

resource "aws_lambda_function" "sorter" {
  function_name = "${var.depot_name}-sorter"
  role          = aws_iam_role.sorter.arn
  runtime       = "nodejs20.x"
  handler       = "sorter.handler"
  filename      = "build/sorter.zip"

  vpc_config {
    subnet_ids         = [aws_subnet.north.id]
    security_group_ids = []
  }

  environment {
    variables = {
      PARCELS_QUEUE = aws_sqs_queue.parcels.url
      ROUTES_TABLE  = aws_dynamodb_table.routes.name
      LABELS_BUCKET = aws_s3_bucket.labels.bucket
      ALARMS_TOPIC  = module.alarms.topic_name
    }
  }

  depends_on = [aws_cloudwatch_log_group.sorter]
}

resource "aws_lambda_permission" "from_labels" {
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.sorter.function_name
  principal     = "s3.amazonaws.com"
  source_arn    = aws_s3_bucket.labels.arn
}

resource "aws_lb" "front" {
  name     = "${var.depot_name}-front"
  internal = true
  subnets  = [aws_subnet.north.id, aws_subnet.south.id]
}

module "alarms" {
  source = "./modules/alarms"
  depot  = var.depot_name
}

output "parcels_queue" {
  value = aws_sqs_queue.parcels.url
}

output "labels_bucket" {
  value = aws_s3_bucket.labels.bucket
}
