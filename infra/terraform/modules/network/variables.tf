variable "project_id" {
  type = string
}

variable "region" {
  type = string
}

variable "name_prefix" {
  type = string
}

variable "subnet_cidr" {
  description = "Subnet for Cloud Run Direct VPC egress. Needs roughly 2x the max instance count of addresses."
  type        = string
  default     = "10.10.0.0/22"
}
