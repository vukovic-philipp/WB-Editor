import type { Store } from '../data/store';
import type { Patch, WriteResult } from '../data/types';
import { isEmptyPatch, mergePatches } from './patch';
import type { QueuePersist } from './queuePersist';

export type SaveStatus = 'saved' | 'saving' | 'error';

export interface SaveQueueOptions {
  delayMs?: number;
  /** Longest an edit may wait, however busy the user is. Without it, nonstop editing never saves. */
  maxWaitMs?: number;
  retryMs?: number;
  onResult?: (result: WriteResult) => void;
  persist?: QueuePersist;
}

/**
 * Changes appear in the UI instantly; writes are batched and sent after editing pauses.
 * On failure the batch is kept and retried. With `persist`, unsent changes survive a reload.
 */
export class SaveQueue {
  private pending: Patch | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private chain: Promise<void> = Promise.resolve();
  private persistChain: Promise<void> = Promise.resolve();
  private readonly delayMs: number;
  private readonly retryMs: number;
  private readonly maxWaitMs: number;
  /** When the oldest unsent edit was made. */
  private dirtySince = 0;
  /** Resolves once changes left by an earlier session are back in the queue. */
  private readonly loaded: Promise<void>;

  constructor(
    private readonly getStore: () => Store,
    private readonly onStatus: (s: SaveStatus, error?: string) => void,
    private readonly options: SaveQueueOptions = {},
  ) {
    this.delayMs = options.delayMs ?? 1000;
    this.retryMs = options.retryMs ?? 3000;
    this.maxWaitMs = options.maxWaitMs ?? 5000;
    this.loaded = this.loadSaved();
  }

  get hasPending(): boolean {
    return this.pending !== null;
  }

  enqueue(patch: Patch): void {
    if (isEmptyPatch(patch)) return;
    if (!this.pending) this.dirtySince = Date.now();
    this.pending = this.pending ? mergePatches(this.pending, patch) : patch;
    this.persist();
    this.onStatus('saving');
    // Wait for a pause, but never longer than maxWaitMs since the first unsent edit.
    const left = this.maxWaitMs - (Date.now() - this.dirtySince);
    this.schedule(Math.max(0, Math.min(this.delayMs, left)));
  }

  /** Brings back changes left by an earlier session (a closed tab, a crash). Nothing is sent yet. */
  private async loadSaved(): Promise<void> {
    const saved = await this.options.persist?.load().catch(() => null);
    if (!saved || isEmptyPatch(saved)) return;
    // Anything enqueued since this session started is newer than what was saved.
    this.pending = this.pending ? mergePatches(saved, this.pending) : saved;
    this.dirtySince ||= Date.now();
    this.onStatus('saving');
  }

  /** Sends changes left over from an earlier session. Call once signed in. */
  async restore(): Promise<void> {
    await this.loaded;
    if (this.pending) await this.flush();
  }

  flush(): Promise<void> {
    this.clearTimer();
    // Always after the saved changes are back, so a load never reads data older than them.
    this.chain = this.chain.then(async () => {
      await this.loaded;
      await this.drain();
    });
    return this.chain;
  }

  private async drain(): Promise<void> {
    const batch = this.pending;
    if (!batch) return;
    this.pending = null;
    this.dirtySince = 0;
    try {
      const result = await this.getStore().write(batch);
      // Edits made while this write was in flight were built on the old versions.
      this.rebasePending(result.versions);
      this.options.onResult?.(result);
      this.persist();
      if (!this.pending) this.onStatus('saved');
    } catch (e) {
      this.pending = this.pending ? mergePatches(batch, this.pending) : batch;
      this.dirtySince = this.dirtySince || Date.now();
      this.persist();
      this.onStatus('error', e instanceof Error ? e.message : String(e));
      this.schedule(this.retryMs);
    }
  }

  private rebasePending(versions: Record<string, number>): void {
    const p = this.pending;
    if (!p) return;
    for (const [id, v] of Object.entries(p.entries)) {
      const nv = versions[id];
      if (v && nv !== undefined) p.entries[id] = { ...v, version: nv };
    }
    for (const [id, v] of Object.entries(p.placements)) {
      const nv = versions[id];
      if (v && nv !== undefined) p.placements[id] = { ...v, version: nv };
    }
  }

  private persist(): void {
    const persist = this.options.persist;
    if (!persist) return;
    const snapshot = this.pending;
    this.persistChain = this.persistChain.then(() => persist.save(snapshot)).catch(() => undefined);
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
