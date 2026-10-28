variable "environment" {
  type = string
}

variable "account_id" {
  type = string
}

variable "zone_id" {
  type = string
}

variable "api_hostname" {
  description = "First-level subdomain so Universal SSL covers it (api.bottlemap.pl, api-staging.bottlemap.pl)."
  type        = string
}

variable "tiles_hostname" {
  type = string
}

variable "worker_name" {
  type = string
}

variable "read_api_origin" {
  description = "read-api Cloud Run URL (https://...run.app)."
  type        = string
}

variable "write_api_origin" {
  description = "write-api Cloud Run URL (https://...run.app)."
  type        = string
}

variable "tiles_bucket" {
  type = string
}

variable "edge_secret" {
  description = "Shared secret sent to the origin in x-bottlemap-edge."
  type        = string
  sensitive   = true
}

variable "tiles_edge_ttl" {
  description = "Edge cache TTL for tiles, seconds. Tile builds use new object names, so long TTLs are safe."
  type        = number
  default     = 604800
}

variable "tiles_browser_ttl" {
  type    = number
  default = 86400
}

variable "reports_per_minute_per_ip" {
  type    = number
  default = 20
}

variable "api_requests_per_minute_per_ip" {
  type    = number
  default = 600
}
