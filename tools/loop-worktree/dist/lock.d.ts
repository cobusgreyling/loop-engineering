export declare const LOCKS_DIR: string;
export interface LockEntry {
    owner: string;
    paths: string[];
    lockedAt: string;
    /** Absent means the lock never expires automatically; must be explicitly unlocked. */
    expiresAt?: string;
}
export interface WaitEntry {
    owner: string;
    paths: string[];
    waitingOn: string[];
    requestedAt: string;
    expiresAt?: string;
}
export declare function listWaits(root: string): Promise<WaitEntry[]>;
export declare function isWaitExpired(wait: WaitEntry, now?: number): boolean;
export declare function isExpired(lock: LockEntry, now?: number): boolean;
/**
 * Reduce a lock path to one spelling, the shape git prints for the same file.
 *
 * `lock --paths ./src/x.ts` and `lock --paths src/x.ts` name one file, but the
 * overlap check compares segments textually, so the two spellings read as
 * unrelated and two owners could hold the same file at once. Windows
 * separators, a trailing slash and `..` folders are the same kind of noise;
 * leading `..` segments stay (a path that leaves the repository must not
 * collapse onto an in-repo name). Wildcards are left untouched.
 */
export declare function normalizeLockPath(raw: string): string;
/**
 * Two path globs "overlap" if some path could match both. Segment by segment, a
 * position where both sides have a literal (non-wildcard) segment has to agree,
 * and a wildcard segment (`*` or `**`) is compatible with anything at that
 * position. `**` matches zero or more segments, so a glob with `**` in the middle
 * also covers the same path with those segments absent. A pattern that runs out
 * while the other still has segments left only covers them when its own last
 * segment is a wildcard (`src/**` covers `src/nested/foo.ts`); otherwise a shorter
 * path is a distinct, shallower file and does not overlap. Deliberately simple --
 * an advisory lock, not a full glob engine.
 *
 * Both sides are normalized first: the check is textual, so `./src/x.ts` and
 * `src/x.ts` would otherwise be two different files to it.
 */
export declare function pathsOverlap(a: string, b: string): boolean;
export declare function listLocks(root: string): Promise<LockEntry[]>;
export interface LockPathsInput {
    root: string;
    owner: string;
    paths: string[];
    /** e.g. "6h" -- if omitted, the lock never expires automatically. */
    ttl?: string;
    /** e.g. "15m" -- wait duration if paths are locked. */
    wait?: string;
}
/**
 * Acquire an advisory lock on `paths` for `owner`. Fails if any *other*,
 * non-expired owner already holds an overlapping path. Re-locking as the
 * same owner replaces that owner's own previous lock (paths and TTL both).
 */
export declare function lockPaths(input: LockPathsInput): Promise<LockEntry>;
/** Release `owner`'s lock. Returns false (no-op) if it didn't hold one. */
export declare function unlockOwner(root: string, owner: string): Promise<boolean>;
export interface SweepExpiredLocksResult {
    expired: LockEntry[];
    removed: string[];
    expiredWaits?: WaitEntry[];
    removedWaits?: string[];
}
/** Report (and, with force, delete) locks past their own TTL. Never touches an active lock. */
export declare function sweepExpiredLocks(root: string, opts?: {
    force?: boolean;
}): Promise<SweepExpiredLocksResult>;
