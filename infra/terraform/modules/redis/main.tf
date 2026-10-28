# Memorystore for Redis: status read model, GEO set, rankings, token buckets, pub/sub and
# Redis Streams (event bus). Streams are not a cache, so eviction is disabled and prod uses RDB persistence.

resource "google_redis_instance" "this" {
  project                 = var.project_id
  name                    = "${var.name_prefix}-redis"
  region                  = var.region
  tier                    = var.tier
  memory_size_gb          = var.memory_size_gb
  redis_version           = "REDIS_7_2"
  authorized_network      = var.network_id
  connect_mode            = "DIRECT_PEERING"
  auth_enabled            = true
  transit_encryption_mode = var.transit_encryption_mode

  redis_configs = {
    "maxmemory-policy" = "noeviction"
  }

  dynamic "persistence_config" {
    for_each = var.persistence ? [1] : []
    content {
      persistence_mode    = "RDB"
      rdb_snapshot_period = "ONE_HOUR"
    }
  }

  maintenance_policy {
    weekly_maintenance_window {
      day = "TUESDAY"
      start_time {
        hours   = 2
        minutes = 0
      }
    }
  }
}

locals {
  scheme = var.transit_encryption_mode == "DISABLED" ? "redis" : "rediss"
}
