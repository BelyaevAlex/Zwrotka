import type { VoucherScanRequest, VoucherStatus, VoucherUpdate } from "@bottlemap/contracts";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { requireUser } from "../../http/auth";
import { ApiError, notFound, unauthorized } from "../../http/errors";
import {
  listVouchers,
  scanVoucher,
  updateVoucher,
  voucherBarcodeSvg,
  voucherDto,
  type VoucherServiceDeps,
} from "./service";

const userId = (request: FastifyRequest): string => {
  if (!request.user) throw unauthorized();
  return request.user.id;
};

const voucherParams = {
  type: "object",
  required: ["voucherId"],
  properties: { voucherId: { type: "string", format: "uuid" } },
};

/** Default view: what the user can still use, plus recently redeemed bons for reference. */
const DEFAULT_STATUSES: VoucherStatus[] = ["active", "used"];

interface ListQuery {
  status?: string;
  limit?: number;
}

export async function voucherReadRoutes(app: FastifyInstance, deps: () => VoucherServiceDeps): Promise<void> {
  app.get<{ Querystring: ListQuery }>(
    "/v1/vouchers",
    {
      onRequest: requireUser,
      schema: {
        querystring: {
          type: "object",
          properties: {
            status: { type: "string", pattern: "^(active|used|expired)(,(active|used|expired))*$" },
            limit: { type: "integer", minimum: 1, maximum: 200, default: 200 },
          },
        },
      },
    },
    async (request, reply) => {
      const statuses = request.query.status
        ? (request.query.status.split(",") as VoucherStatus[])
        : DEFAULT_STATUSES;
      // A wallet of bons is personal and changes with every scan: never cache it.
      reply.header("Cache-Control", "no-store");
      return listVouchers(deps(), userId(request), { statuses, limit: request.query.limit });
    },
  );

  app.get<{ Params: { voucherId: string } }>(
    "/v1/vouchers/:voucherId",
    { onRequest: requireUser, schema: { params: voucherParams } },
    async (request, reply) => {
      const service = deps();
      const row = await service.repo.get(userId(request), request.params.voucherId);
      if (!row) throw notFound("Voucher");
      reply.header("Cache-Control", "no-store");
      return voucherDto(row, service, true);
    },
  );

  app.get<{ Params: { voucherId: string } }>(
    "/v1/vouchers/:voucherId/barcode.svg",
    { onRequest: requireUser, schema: { params: voucherParams } },
    async (request, reply) => {
      const service = deps();
      const row = await service.repo.get(userId(request), request.params.voucherId);
      if (!row) throw notFound("Voucher");
      const svg = voucherBarcodeSvg(row);
      if (!svg) {
        throw new ApiError(
          409,
          "CODE_NOT_RENDERABLE",
          "This code cannot be drawn as a barcode",
          "Use the printed bon; a 2D code cannot be re-encoded as a 1D barcode",
        );
      }
      return reply.type("image/svg+xml").header("Cache-Control", "private, no-store").send(svg);
    },
  );
}

export async function voucherWriteRoutes(
  app: FastifyInstance,
  deps: () => VoucherServiceDeps,
): Promise<void> {
  app.post<{ Body: VoucherScanRequest }>(
    "/v1/vouchers",
    {
      // onRequest, not preHandler: body validation runs before preHandler, and an anonymous
      // request must be answered with 401 rather than with a validation error.
      onRequest: requireUser,
      schema: { body: { $ref: "openapi#/components/schemas/VoucherScanRequest" } },
    },
    async (request, reply) => {
      const { voucher, created } = await scanVoucher(deps(), userId(request), request.body);
      return reply.status(created ? 201 : 200).send(voucher);
    },
  );

  app.patch<{ Params: { voucherId: string }; Body: VoucherUpdate }>(
    "/v1/vouchers/:voucherId",
    {
      onRequest: requireUser,
      schema: {
        params: voucherParams,
        body: { $ref: "openapi#/components/schemas/VoucherUpdate" },
      },
    },
    async (request) => updateVoucher(deps(), userId(request), request.params.voucherId, request.body),
  );

  app.delete<{ Params: { voucherId: string } }>(
    "/v1/vouchers/:voucherId",
    { onRequest: requireUser, schema: { params: voucherParams } },
    async (request, reply) => {
      if (!(await deps().repo.remove(userId(request), request.params.voucherId))) {
        throw notFound("Voucher");
      }
      return reply.status(204).send();
    },
  );
}
