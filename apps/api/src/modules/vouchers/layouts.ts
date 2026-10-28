/**
 * Validation of the `VOUCHER_LAYOUTS` configuration (design V2). Operators do not publish how
 * their voucher codes are laid out, so layouts are configured once a real bon has been read
 * instead of being guessed in code. A bad entry must fail at startup, not silently mis-read a
 * bon, so this is strict about shape and about slices fitting inside the code.
 */
import { DATE_FORMATS, SYMBOLOGIES, type VoucherLayout } from "@bottlemap/domain";
import { z } from "zod";

const Slice = z.object({ at: z.number().int().min(0), len: z.number().int().min(1) }).strict();

const DatedSlice = Slice.extend({ format: z.enum(DATE_FORMATS) }).strict();

const Layout = z
  .object({
    id: z.string().min(1).max(64),
    issuer: z.string().min(1).max(64).optional(),
    symbology: z.enum(SYMBOLOGIES).optional(),
    length: z.number().int().min(4).max(128),
    prefix: z.string().max(32).optional(),
    amount: Slice.extend({ decimals: z.number().int().min(0).max(4).optional() })
      .strict()
      .optional(),
    issuedOn: DatedSlice.optional(),
    expiresOn: DatedSlice.optional(),
    serial: Slice.optional(),
    validityDays: z.number().int().min(1).max(730).optional(),
    checksum: z.enum(["none", "mod10"]).optional(),
  })
  .strict()
  .superRefine((layout, ctx) => {
    for (const name of ["amount", "issuedOn", "expiresOn", "serial"] as const) {
      const field = layout[name];
      if (field && field.at + field.len > layout.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: [name],
          message: `reaches past the ${layout.length} characters of the code`,
        });
      }
    }
    if ((layout.issuedOn?.format ?? layout.expiresOn?.format) === undefined && layout.validityDays) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["validityDays"],
        message: "needs issuedOn: it is counted from the issue date",
      });
    }
  });

/** Parses and validates the configured layouts, throwing a readable startup error. */
export function parseVoucherLayouts(json: string): VoucherLayout[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("VOUCHER_LAYOUTS is not valid JSON");
  }
  const parsed = z.array(Layout).max(32).safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new Error(`VOUCHER_LAYOUTS is invalid — ${issues.join("; ")}`);
  }
  const ids = new Set<string>();
  for (const layout of parsed.data) {
    if (ids.has(layout.id)) throw new Error(`VOUCHER_LAYOUTS has two layouts with id "${layout.id}"`);
    ids.add(layout.id);
  }
  return parsed.data;
}
