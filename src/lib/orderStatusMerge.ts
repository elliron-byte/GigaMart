import { OrderRecord } from '../types';

const ADMIN_OVERRIDE_PREFIX = 'AO:';

/**
 * Extracts the baseline DataMart status recorded when an admin manually overrode
 * an order's status in the Admin Panel (encoded inside `source` as `AO:<Status>`
 * so it works within existing Firestore rules without changing the schema).
 */
export function getAdminOverrideBaseline(source?: string): string | null {
  if (typeof source !== 'string' || !source.startsWith(ADMIN_OVERRIDE_PREFIX)) {
    return null;
  }
  const baseline = source.slice(ADMIN_OVERRIDE_PREFIX.length).trim();
  return baseline || null;
}

/**
 * Returns the clean non-override source label (`Single`, `Bulk`, `Checker`, `Flagged`).
 */
export function getCleanOrderSource(source?: string): OrderRecord['source'] {
  if (source === 'Bulk' || source === 'Checker' || source === 'Flagged') {
    return source;
  }
  return 'Single';
}

export interface MergedStatusDecision {
  status: OrderRecord['status'];
  source: OrderRecord['source'];
  /** True when DataMart genuinely moved to a new status after an admin manual override. */
  clearedAdminOverride: boolean;
  /** True when we kept the local/admin status instead of letting stale DataMart overwrite it. */
  keptExistingStatus: boolean;
  updatedAt?: string;
}

/**
 * Decides whether a live DataMart status should replace an existing (Firestore/local)
 * order status or preserve a manual status set by the admin.
 *
 * Rules:
 * 1. Flagged/Paused orders always stay Paused until the admin unpauses or refunds them.
 * 2. If the order has an admin override (`source = "AO:<baselineStatus>"`):
 *    - Keep the admin's manual status while DataMart still reports `<baselineStatus>`.
 *    - Once DataMart changes to a different status (e.g. Pending -> Processing, or
 *      Processing -> Delivered), adopt DataMart's new status and clear the override.
 * 3. Even without the `AO:` tag (e.g. orders edited before this update), if DataMart's
 *    timestamp is NOT newer than the Firestore `updatedAt` timestamp when the statuses
 *    differ, keep the Firestore status so the admin's edit never flashes and gets reverted.
 */
export function resolveMergedOrderStatus(
  existing: Pick<OrderRecord, 'status' | 'source' | 'flagged' | 'updatedAt'>,
  incomingStatus: OrderRecord['status'],
  incomingUpdatedAt?: string
): MergedStatusDecision {
  const isPausedExisting =
    existing.status === 'Paused' ||
    ((existing.source === 'Flagged' || existing.flagged) && existing.status === 'Waiting');

  if (isPausedExisting) {
    return {
      status: 'Paused',
      source: 'Flagged',
      clearedAdminOverride: false,
      keptExistingStatus: true,
      updatedAt: existing.updatedAt,
    };
  }

  const baseline = getAdminOverrideBaseline(existing.source);
  const existingMs = Date.parse(existing.updatedAt || '');
  const incomingMs = Date.parse(incomingUpdatedAt || '');
  const hasBothTimes = Number.isFinite(existingMs) && existingMs > 0 && Number.isFinite(incomingMs) && incomingMs > 0;

  if (baseline) {
    const baselineLower = baseline.toLowerCase();
    const incomingLower = incomingStatus.toLowerCase();

    // DataMart hasn't moved past the status it had when the admin manually changed it.
    if (incomingLower === baselineLower) {
      return {
        status: existing.status,
        source: existing.source,
        clearedAdminOverride: false,
        keptExistingStatus: true,
        updatedAt: existing.updatedAt,
      };
    }

    // DataMart's timestamp is older than or equal to the admin's manual override — don't revert
    // to a stale DataMart state unless DataMart actually updated after the admin's change.
    if (hasBothTimes && incomingMs <= existingMs) {
      return {
        status: existing.status,
        source: existing.source,
        clearedAdminOverride: false,
        keptExistingStatus: true,
        updatedAt: existing.updatedAt,
      };
    }

    // DataMart genuinely moved to the next status — accept it and clear the override.
    return {
      status: incomingStatus,
      source: getCleanOrderSource(existing.source),
      clearedAdminOverride: true,
      keptExistingStatus: false,
      updatedAt: incomingUpdatedAt || new Date().toISOString(),
    };
  }

  // Fallback for orders without an `AO:` marker (e.g. edited before this update):
  // If statuses differ and DataMart's timestamp is not newer than Firestore's updatedAt,
  // preserve the Firestore (admin-edited) status instead of reverting on page load.
  if (existing.status !== incomingStatus && hasBothTimes && incomingMs <= existingMs) {
    return {
      status: existing.status,
      source: existing.source,
      clearedAdminOverride: false,
      keptExistingStatus: true,
      updatedAt: existing.updatedAt,
    };
  }

  return {
    status: incomingStatus,
    source: existing.source,
    clearedAdminOverride: false,
    keptExistingStatus: false,
    updatedAt: incomingUpdatedAt || existing.updatedAt,
  };
}
