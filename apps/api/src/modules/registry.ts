import type { BottleMapModule } from "../context";
import { accountModule } from "./account";
import { catalogModule } from "./catalog";
import { geocodingModule } from "./geocoding";
import { ingestModule } from "./ingest";
import { notificationsModule } from "./notifications";
import { predictionModule } from "./prediction";
import { publicApiModule } from "./public-api";
import { reportsModule } from "./reports";
import { rewardsModule } from "./rewards";
import { statusModule } from "./status";
import { vouchersModule } from "./vouchers";

/**
 * All modules in init order. `public-api` comes first so its HTTP plugins (API-key auth,
 * rate limits) run before any routes; `ingest` publishes capabilities before others init.
 */
export const modules: BottleMapModule[] = [
  publicApiModule,
  ingestModule,
  catalogModule,
  geocodingModule,
  statusModule,
  reportsModule,
  rewardsModule,
  predictionModule,
  notificationsModule,
  vouchersModule,
  accountModule,
];
