variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "name_prefix" {
  description = "Bucket names are global; the prefix must be unique (e.g. bottlemap-prod)."
  type        = string
}

variable "photo_retention_days" {
  type    = number
  default = 180
}

variable "pending_upload_ttl_days" {
  type    = number
  default = 2
}

variable "tile_build_retention_days" {
  type    = number
  default = 30
}

variable "force_destroy" {
  type    = bool
  default = false
}

variable "labels" {
  type    = map(string)
  default = {}
}
