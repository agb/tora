export interface DoubleCopyDetectorOptions {
  copyThresholdMs?: number;
  cooldownMs?: number;
  now?: () => number;
}

export class DoubleCopyDetector {
  private readonly copyThresholdMs: number;
  private readonly cooldownMs: number;
  private readonly now: () => number;
  private previousText = "";
  private previousCopyAt: number | null = null;
  private lastTriggeredText = "";
  private lastTriggeredAt: number | null = null;

  public constructor(options: DoubleCopyDetectorOptions = {}) {
    this.copyThresholdMs = options.copyThresholdMs ?? 800;
    this.cooldownMs = options.cooldownMs ?? 2_000;
    this.now = options.now ?? Date.now;
  }

  public observe(text: string): boolean {
    const normalized = this.normalize(text);
    if (!normalized) return false;

    const observedAt = this.now();
    const isSecondCopy =
      this.previousCopyAt !== null &&
      observedAt - this.previousCopyAt < this.copyThresholdMs &&
      normalized === this.previousText;

    if (!isSecondCopy) {
      this.previousText = normalized;
      this.previousCopyAt = observedAt;
      return false;
    }

    const isCoolingDown =
      normalized === this.lastTriggeredText &&
      this.lastTriggeredAt !== null &&
      observedAt - this.lastTriggeredAt < this.cooldownMs;
    if (isCoolingDown) {
      this.previousText = normalized;
      this.previousCopyAt = observedAt;
      return false;
    }

    this.previousText = "";
    this.previousCopyAt = null;
    this.lastTriggeredText = normalized;
    this.lastTriggeredAt = observedAt;
    return true;
  }

  public reset(): void {
    this.previousText = "";
    this.previousCopyAt = null;
    this.lastTriggeredText = "";
    this.lastTriggeredAt = null;
  }

  private normalize(text: string): string {
    return text.trim().replace(/\s+/g, " ");
  }
}
