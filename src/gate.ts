import type { CompositionStatus, CompositionUpdate } from "./rpc.js";

const LEASE_MS = 30_000;
const MAX_LEASES = 64;
const MAX_WAITERS = 128;

interface Lease extends CompositionUpdate {
  expires: number;
}

interface Request {
  sessionID: string;
  rootID: string;
}

interface Waiter extends Request {
  resolve: () => void;
  reject: (error: Error) => void;
}

/** This gate delays publication; resolving a wait is never an approval. */
export class CompositionGate {
  private readonly leases = new Map<string, Lease>();
  private readonly waiters = new Set<Waiter>();
  private readonly timer = setInterval(() => this.tick(), 250);
  private closed = false;

  constructor(private readonly held: (sessionID: string) => void) {}

  update(input: CompositionUpdate): CompositionStatus {
    if (this.closed) throw new Error("Approval idle is unloaded");
    this.tick();
    const key = `${input.clientID}\0${input.sessionID}`;
    const previous = this.leases.get(key);
    // Ignore delayed state updates, including heartbeats arriving after release.
    if (!previous || input.sequence > previous.sequence) {
      if (!previous && this.leases.size >= MAX_LEASES) {
        throw new Error("Approval idle composition limit reached");
      }
      this.leases.set(key, {
        ...input,
        expires: performance.now() + LEASE_MS,
      });
      this.tick();
    }
    return {
      holding: this.leases.get(key)?.active === true,
      waiting: [...this.waiters].filter(
        (waiter) => waiter.rootID === input.sessionID,
      ).length,
    };
  }

  get active(): boolean {
    this.tick();
    return [...this.leases.values()].some((lease) => lease.active);
  }

  async wait(request: Request): Promise<void> {
    if (this.closed) throw new Error("Approval idle is unloaded");
    this.tick();
    if (!this.blocked(request)) return;
    if (this.waiters.size >= MAX_WAITERS) {
      throw new Error("Approval idle waiting-evaluation limit reached");
    }
    await new Promise<void>((resolve, reject) => {
      this.waiters.add({ ...request, resolve, reject });
      this.held(request.rootID);
    });
  }

  dispose(): void {
    this.closed = true;
    clearInterval(this.timer);
    for (const waiter of this.waiters) {
      waiter.reject(
        new Error("Approval idle unloaded while holding evaluation"),
      );
    }
    this.waiters.clear();
    this.leases.clear();
  }

  private blocked({ sessionID, rootID }: Request): boolean {
    for (const lease of this.leases.values()) {
      if (!lease.active || lease.sessionID !== rootID) continue;
      // Only the exact requesting child can be excluded, never its subtree.
      if (sessionID === rootID || sessionID !== lease.exceptChildID) {
        return true;
      }
    }
    return false;
  }

  private tick(): void {
    const now = performance.now();
    for (const [key, lease] of this.leases) {
      if (lease.expires <= now) this.leases.delete(key);
    }
    for (const waiter of this.waiters) {
      if (this.blocked(waiter)) continue;
      this.waiters.delete(waiter);
      waiter.resolve();
    }
  }
}
