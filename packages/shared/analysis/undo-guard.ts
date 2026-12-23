/**
 * ScanSafe Guardian AI 2.3.5 — Shared Undo Interaction Guard
 *
 * Framework-agnostic synchronous lock + short protection window (default 650ms)
 * preventing rapid double-clicks, triple-clicks, mobile rapid taps, repeated
 * keyboard activation, and simultaneous clicks across multiple connected Undo
 * entry points from executing more than one Undo operation.
 *
 * Deliberate consecutive Undo operations remain fully allowed once the
 * protection window expires. Call `dispose()` on unmount to clear active timers.
 */

export const UNDO_LOCK_WINDOW_MS = 650

export interface UndoLockBinding {
  sessionId: string
  revision: number
  targetReplacementOpId: string
  /** Deterministic logical operation ID reused across retries of the same replacement record. */
  opId: string
}

export interface UndoAcquireResult {
  allowed: boolean
  opId: string | null
  reason?: 'LOCKED_IN_FLIGHT' | 'COOLDOWN_ACTIVE'
  remainingMs: number
}

export class UndoInteractionGuard {
  private readonly windowMs: number
  private readonly onUnlock?: () => void
  private locked = false
  private unlockAtMs = 0
  private activeOpId: string | null = null
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(windowMs: number = UNDO_LOCK_WINDOW_MS, onUnlock?: () => void) {
    this.windowMs = Math.max(500, Math.min(2000, windowMs))
    this.onUnlock = onUnlock
  }

  public isLocked(nowMs: number = Date.now()): boolean {
    if (this.locked) return true
    return nowMs < this.unlockAtMs
  }

  public remainingMs(nowMs: number = Date.now()): number {
    return Math.max(0, this.unlockAtMs - nowMs)
  }

  public getActiveOpId(): string | null {
    return this.activeOpId
  }

  /**
   * Synchronously attempts to acquire the Undo lock before processing an action.
   * Keeps the lock active for the full protection window so rapid duplicate
   * mouse/touch/keyboard events across ANY connected Undo control are rejected.
   */
  public tryAcquire(binding: UndoLockBinding, nowMs: number = Date.now()): UndoAcquireResult {
    if (this.locked) {
      return {
        allowed: false,
        opId: null,
        reason: 'LOCKED_IN_FLIGHT',
        remainingMs: this.remainingMs(nowMs),
      }
    }
    if (nowMs < this.unlockAtMs) {
      return {
        allowed: false,
        opId: null,
        reason: 'COOLDOWN_ACTIVE',
        remainingMs: this.remainingMs(nowMs),
      }
    }

    this.locked = true
    this.activeOpId = binding.opId
    this.unlockAtMs = nowMs + this.windowMs

    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.timer = setTimeout(() => {
      this.locked = false
      this.activeOpId = null
      this.unlockAtMs = 0
      this.timer = null
      this.onUnlock?.()
    }, this.windowMs)

    return {
      allowed: true,
      opId: binding.opId,
      remainingMs: this.windowMs,
    }
  }

  public dispose(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    this.locked = false
    this.activeOpId = null
    this.unlockAtMs = 0
  }
}
