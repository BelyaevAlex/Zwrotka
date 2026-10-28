variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "name" {
  description = "Cloud Run service name, e.g. bm-prod-read-api."
  type        = string
}

variable "service_account_id" {
  description = "6-30 chars, lowercase letters, digits and hyphens."
  type        = string
}

variable "image" {
  type = string
}

variable "args" {
  description = "Container args (CMD), e.g. [\"read-api\"]."
  type        = list(string)
  default     = []
}

variable "env" {
  type    = map(string)
  default = {}
}

variable "secret_env" {
  description = "Env var name -> Secret Manager secret_id (latest version)."
  type        = map(string)
  default     = {}
}

variable "min_instances" {
  type    = number
  default = 0
}

variable "max_instances" {
  type    = number
  default = 10
}

variable "concurrency" {
  type    = number
  default = 80
}

variable "cpu" {
  type    = string
  default = "1"
}

variable "memory" {
  type    = string
  default = "512Mi"
}

variable "cpu_idle" {
  description = "true = CPU only during requests. Must be false for the worker (background consumers)."
  type        = bool
  default     = true
}

variable "request_timeout" {
  description = "Max request duration; SSE streams on read-api need a long one."
  type        = string
  default     = "300s"
}

variable "health_path" {
  type    = string
  default = "/healthz"
}

variable "ingress" {
  type    = string
  default = "INGRESS_TRAFFIC_ALL"
}

variable "public" {
  description = "Grant roles/run.invoker to allUsers."
  type        = bool
  default     = false
}

variable "network_id" {
  type = string
}

variable "subnetwork_id" {
  type = string
}

variable "vpc_egress" {
  type    = string
  default = "ALL_TRAFFIC"
}

variable "deletion_protection" {
  type    = bool
  default = true
}

variable "labels" {
  type    = map(string)
  default = {}
}
