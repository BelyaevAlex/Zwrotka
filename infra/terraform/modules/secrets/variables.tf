variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "name_prefix" {
  type = string
}

variable "names" {
  description = "Environment variable names to create secrets for (e.g. DATABASE_URL)."
  type        = set(string)
}

variable "values" {
  description = "Values managed by Terraform, keyed by name. Every key must also be in `names`."
  type        = map(string)
  sensitive   = true
  default     = {}
}

variable "labels" {
  type    = map(string)
  default = {}
}
