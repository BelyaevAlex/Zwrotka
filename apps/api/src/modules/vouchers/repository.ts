import type { Sql } from "../../db";

export interface VoucherRow {
  id: string;
  userId: string;
  code: string;
  symbology: string;
  parsedBy: string | null;
  issuer: string | null;
  serial: string | null;
  amountGrosze: number | null;
  amountSource: string | null;
  containerCount: number | null;
  issuedAt: Date | null;
  expiresAt: Date | null;
  expiresAtSource: string | null;
  storeId: string | null;
  machineId: string | null;
  note: string | null;
  scannedAt: Date;
  usedAt: Date | null;
}

export type NewVoucher = Omit<VoucherRow, "id">;

/** Fields the user can correct afterwards; `undefined` means "leave as it is". */
export interface VoucherPatch {
  amountGrosze?: number | null;
  amountSource?: string | null;
  expiresAt?: Date | null;
  expiresAtSource?: string | null;
  containerCount?: number | null;
  issuer?: string | null;
  note?: string | null;
  usedAt?: Date | null;
}

/**
 * All SQL of the vouchers module. Every query is scoped to the owner, so one user's voucher id
 * can never reach another's bon. Tests use an in-memory implementation.
 */
export interface VoucherRepo {
  /** The voucher with this exact code, used to make a repeated scan a no-op. */
  findByCode(userId: string, code: string): Promise<VoucherRow | null>;
  insert(voucher: NewVoucher): Promise<VoucherRow>;
  get(userId: string, id: string): Promise<VoucherRow | null>;
  /** Most recently scanned first, capped; the status order is applied by the caller. */
  list(userId: string, limit: number): Promise<VoucherRow[]>;
  update(userId: string, id: string, patch: VoucherPatch, at: Date): Promise<VoucherRow | null>;
  remove(userId: string, id: string): Promise<boolean>;
}

export function createVoucherRepo(sql: Sql): VoucherRepo {
  const columns = sql`
    id, user_id, code, symbology, parsed_by, issuer, serial, amount_grosze, amount_source,
    container_count, issued_at, expires_at, expires_at_source, store_id, machine_id, note,
    scanned_at, used_at`;

  return {
    async findByCode(userId, code) {
      const [row] = await sql<VoucherRow[]>`
        select ${columns} from vouchers where user_id = ${userId} and code = ${code}`;
      return row ?? null;
    },

    async insert(voucher) {
      const [row] = await sql<VoucherRow[]>`
        insert into vouchers ${sql({
          userId: voucher.userId,
          code: voucher.code,
          symbology: voucher.symbology,
          parsedBy: voucher.parsedBy,
          issuer: voucher.issuer,
          serial: voucher.serial,
          amountGrosze: voucher.amountGrosze,
          amountSource: voucher.amountSource,
          containerCount: voucher.containerCount,
          issuedAt: voucher.issuedAt,
          expiresAt: voucher.expiresAt,
          expiresAtSource: voucher.expiresAtSource,
          storeId: voucher.storeId,
          machineId: voucher.machineId,
          note: voucher.note,
          scannedAt: voucher.scannedAt,
          usedAt: voucher.usedAt,
        })}
        returning ${columns}`;
      return row!;
    },

    async get(userId, id) {
      const [row] = await sql<VoucherRow[]>`
        select ${columns} from vouchers where user_id = ${userId} and id = ${id}`;
      return row ?? null;
    },

    async list(userId, limit) {
      const rows = await sql<VoucherRow[]>`
        select ${columns} from vouchers where user_id = ${userId}
        order by scanned_at desc, id desc limit ${limit}`;
      return [...rows];
    },

    async update(userId, id, patch, at) {
      const fields: Record<string, unknown> = { updatedAt: at };
      for (const [key, value] of Object.entries(patch)) if (value !== undefined) fields[key] = value;
      const [row] = await sql<VoucherRow[]>`
        update vouchers set ${sql(fields)} where user_id = ${userId} and id = ${id}
        returning ${columns}`;
      return row ?? null;
    },

    async remove(userId, id) {
      const rows = await sql`delete from vouchers where user_id = ${userId} and id = ${id} returning id`;
      return rows.length > 0;
    },
  };
}
