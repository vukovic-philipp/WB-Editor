import type { Store } from '../data/store';
import type { Patch } from '../data/types';
import { isEmptyPatch, mergePatches } from './patch';

export type SaveStatus = 'saved' | 'saving' | 'error';

/**
 * Changes appear in the UI instantly; writes are batched and sent after editing pauses.
 * On failure the batch is kept and retried.
 */
export class SaveQueue {
  private pending: Patch | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<void> = Promise.resolve();

  constructor(
    private readonly getStore: () => Store,
    private readonly onStatus: (s: SaveStatus) => void,
    private readonly delayMs = 1000,
    private readonly retryMs = 3000,
  ) {}

  get hasPending(): boolean {
    return this.pending !== null;
  }

  enqueue(patch: Patch): void {
    if (isEmptyPatch(patch)) return;
    this.pending = this.pending ? mergePatches(this.pending, patch) : patch;
    this.onStatus('saving');
    this.schedule(this.delayMs);
  }

  flush(): Promise<void> {
    this.clearTimer();
    this.chain = this.chain.then(() => this.drain());
    return this.chain;
  }

  private async drain(): Promise<void> {
    const batch = this.pending;
    if (!batch) return;
    this.pending = null;
    try {
      await this.getStore().write(batch);
      if (!this.pending) this.onStatus('saved');
    } catch {
      this.pending = this.pending ? mergePatches(batch, this.pending) : batch;
      this.onStatus('error');
      this.schedule(this.retryMs);
    }
  }

  private schedule(ms: number): void {
    this.clearTimer();
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
