variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "name_prefix" {
  type = string
}

variable "network_id" {
  type = string
}

variable "tier" {
  description = "BASIC (single node) or STANDARD_HA (replica + automatic failover)."
  type        = string
  default     = "BASIC"
}

variable "memory_size_gb" {
  type    = number
  default = 1
}

variable "persistence" {
  description = "RDB snapshots. Enable in prod: Redis Streams carry the event bus."
  type        = bool
  default     = false
}

variable "transit_encryption_mode" {
  description = "DISABLED or SERVER_AUTHENTICATION. TLS requires the API's Redis client to trust the instance CA (server_ca_certs output)."
  type        = string
  default     = "DISABLED"
}
