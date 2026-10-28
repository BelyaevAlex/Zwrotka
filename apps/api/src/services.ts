/**
 * Cross-module service interfaces. Modules talk to each other only through these interfaces
 * (registered in `init`) or through events. Implementations live inside the owning module.
 */
import type { MachineStatus, Prediction, StoreDetail } from "@bottlemap/contracts";
import type { ContainerType, LatLng, OpeningHours } from "@bottlemap/domain";

export interface MachineRef {
  machineId: string;
  storeId: string;
  storeLocation: LatLng;
  district: string | null;
  accepts: ContainerType[];
  openingHours: OpeningHours;
}

/** Owned by `catalog`. */
export interface CatalogService {
  getMachine(machineId: string): Promise<MachineRef | null>;
  getStoreDetail(storeId: string, audience: "app" | "public"): Promise<StoreDetail | null>;
  machineIdsForStores(storeIds: string[]): Promise<Map<string, string[]>>;
}

/** Owned by `status`. Returned DTOs match the contract's MachineStatus (before redistribution filtering). */
export interface StatusService {
  get(machineId: string): Promise<MachineStatus | null>;
  getMany(machineIds: string[]): Promise<Map<string, MachineStatus>>;
}

/** Owned by `prediction`. */
export interface PredictionService {
  predict(machineId: string, horizonMin: number): Promise<Prediction>;
}

/** Owned by `reports`. */
export interface TrustService {
  /** Mean trust of a user (0–1). */
  trustOf(userId: string): Promise<number>;
}

/** Owned by `ingest` (assumption A5); absent when the adapter has no Żappka support. */
export interface ZappkaService {
  link(userId: string, authorizationCode: string): Promise<void>;
  /** Idempotent on `idempotencyKey`. */
  fulfilReward(userId: string, rewardId: string, idempotencyKey: string): Promise<{ reference: string }>;
}

/** Owned by `ingest` (assumption A7); absent unless the adapter can receive reports. */
export interface PartnerFeedbackService {
  reportBreakdown(event: {
    storeId: string;
    machineId: string;
    status: string;
    confidence: number;
    at: string;
  }): Promise<void>;
}

/** Owned by `public-api` (assumption A6). */
export interface RedistributionPolicy {
  /** Removes fields the audience may not receive. */
  filterStatus(status: MachineStatus, audience: "app" | "public"): MachineStatus;
}

export interface Services {
  catalog: CatalogService;
  status: StatusService;
  prediction: PredictionService;
  trust: TrustService;
  zappka?: ZappkaService;
  partnerFeedback?: PartnerFeedbackService;
  redistribution: RedistributionPolicy;
}
