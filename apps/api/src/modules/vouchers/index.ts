import type { VoucherLayout } from "@bottlemap/domain";
import type { BottleMapModule, ModuleContext } from "../../context";
import { parseVoucherLayouts } from "./layouts";
import { createVoucherRepo, type VoucherRepo } from "./repository";
import { voucherReadRoutes, voucherWriteRoutes } from "./routes";
import type { VoucherServiceDeps } from "./service";

export interface VouchersDeps {
  /** Defaults to the SQL repository on `ctx.sql`. */
  repo?: VoucherRepo;
  /** Defaults to the `VOUCHER_LAYOUTS` configuration. */
  layouts?: readonly VoucherLayout[];
}

/**
 * Deposit vouchers (spec: vouchers): the bon a butelkomat prints is scanned with the camera,
 * stored with its amount and expiry date, and shown again as a barcode at the till.
 *
 * No background work: the status of a voucher follows from its dates, so nothing has to be
 * swept and a voucher never becomes stale in the database.
 */
export function createVouchersModule(deps: VouchersDeps = {}): BottleMapModule {
  const services = new WeakMap<ModuleContext, VoucherServiceDeps>();
  const serviceFor = (ctx: ModuleContext): VoucherServiceDeps => {
    let service = services.get(ctx);
    if (!service) {
      service = {
        repo: deps.repo ?? createVoucherRepo(ctx.sql),
        now: ctx.now,
        layouts: deps.layouts ?? parseVoucherLayouts(ctx.config.VOUCHER_LAYOUTS),
        defaultValidityDays: ctx.config.VOUCHER_DEFAULT_VALIDITY_DAYS,
        expiringSoonDays: ctx.config.VOUCHER_EXPIRING_SOON_DAYS,
      };
      services.set(ctx, service);
    }
    return service;
  };

  return {
    name: "vouchers",
    async init(ctx) {
      // Fail at startup rather than on the first scan if a layout is misconfigured.
      const { layouts } = serviceFor(ctx);
      if (layouts.length > 0) {
        ctx.log.info({ layouts: layouts.map((l) => l.id) }, "voucher layouts configured");
      }
    },
    readRoutes: (app, ctx) => voucherReadRoutes(app, () => serviceFor(ctx)),
    writeRoutes: (app, ctx) => voucherWriteRoutes(app, () => serviceFor(ctx)),
  };
}

export const vouchersModule = createVouchersModule();
