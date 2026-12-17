import {
  GlobalShortcutBackend,
  GlobalShortcutManager,
} from "../main/GlobalShortcutManager";
import { DEFAULT_CONFIG } from "../core/constants/DefaultConfig";

class FakeShortcutBackend implements GlobalShortcutBackend {
  public readonly callbacks = new Map<string, () => void>();
  public registerCalls = 0;
  public unregisterCalls = 0;

  public register(accelerator: string, callback: () => void): boolean {
    this.registerCalls += 1;
    if (this.callbacks.has(accelerator)) {
      return false;
    }
    this.callbacks.set(accelerator, callback);
    return true;
  }

  public isRegistered(accelerator: string): boolean {
    return this.callbacks.has(accelerator);
  }

  public unregisterAll(): void {
    this.unregisterCalls += 1;
    this.callbacks.clear();
  }
}

describe("GlobalShortcutManager", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("does not re-register an unchanged shortcut set", () => {
    const backend = new FakeShortcutBackend();
    const manager = new GlobalShortcutManager(backend, {
      triggerTranslation: jest.fn(),
      toggleMonitoring: jest.fn(),
      toggleWindow: jest.fn(),
    });

    expect(manager.update(DEFAULT_CONFIG.shortcuts)).toEqual([]);
    expect(manager.update({ ...DEFAULT_CONFIG.shortcuts })).toEqual([]);
    expect(backend.unregisterCalls).toBe(1);
    expect(backend.registerCalls).toBe(3);
  });

  it("coalesces key-repeat events into one action", () => {
    const backend = new FakeShortcutBackend();
    const toggleMonitoring = jest.fn();
    const manager = new GlobalShortcutManager(backend, {
      triggerTranslation: jest.fn(),
      toggleMonitoring,
      toggleWindow: jest.fn(),
    });
    manager.update(DEFAULT_CONFIG.shortcuts);

    const callback = backend.callbacks.get(
      DEFAULT_CONFIG.shortcuts.toggleMonitoring
    );
    expect(callback).toBeDefined();
    for (let count = 0; count < 20; count += 1) {
      callback?.();
    }
    jest.advanceTimersByTime(99);
    expect(toggleMonitoring).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(toggleMonitoring).toHaveBeenCalledTimes(1);
  });

  it("reports collisions and re-registers only after a shortcut changes", () => {
    const backend = new FakeShortcutBackend();
    const manager = new GlobalShortcutManager(backend, {
      triggerTranslation: jest.fn(),
      toggleMonitoring: jest.fn(),
      toggleWindow: jest.fn(),
    });
    const duplicate = {
      ...DEFAULT_CONFIG.shortcuts,
      toggleMonitoring: DEFAULT_CONFIG.shortcuts.triggerTranslation,
    };

    expect(manager.update(duplicate)).toEqual(["Toggle monitoring"]);
    expect(manager.update(duplicate)).toEqual(["Toggle monitoring"]);
    expect(backend.unregisterCalls).toBe(1);

    expect(manager.update(DEFAULT_CONFIG.shortcuts)).toEqual([]);
    expect(backend.unregisterCalls).toBe(2);
    expect(backend.registerCalls).toBe(6);
  });
});

describe("shortcut status and testing", () => {
  const shortcuts = DEFAULT_CONFIG.shortcuts;
  const callbacks = { triggerTranslation: jest.fn(), toggleMonitoring: jest.fn(), toggleWindow: jest.fn() };
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });
  afterEach(() => jest.useRealTimers());

  it("detects a lost registration and retries the exact same combination on repair", async () => {
    const backend = new FakeShortcutBackend();
    const manager = new GlobalShortcutManager(backend, callbacks);
    manager.update(shortcuts);
    const stale = backend.callbacks.get(shortcuts.triggerTranslation);
    backend.callbacks.delete(shortcuts.triggerTranslation);
    expect((await manager.report()).states.triggerTranslation).toBe("unavailable");
    expect(backend.registerCalls).toBe(3);
    expect((await manager.report(true)).states.triggerTranslation).toBe("registered");
    expect(backend.registerCalls).toBe(6);
    stale?.();
    jest.runAllTimers();
    expect(callbacks.triggerTranslation).not.toHaveBeenCalled();
  });

  it("never reports approval just because Electron accepted the request", async () => {
    const backend = new FakeShortcutBackend();
    let allowed = false;
    const manager = new GlobalShortcutManager(backend, callbacks, 100, {
      gnome: true,
      check: async () => () => allowed ? "approved" : "not-approved",
    });
    manager.update(shortcuts);
    expect((await manager.report()).states.triggerTranslation).toBe("not-approved");
    expect((await manager.report(true)).states.triggerTranslation).toBe("not-approved");
    allowed = true;
    expect((await manager.report()).states.triggerTranslation).toBe("approved");
    allowed = false;
    expect((await manager.report()).states.triggerTranslation).toBe("not-approved");
  });

  it("reports presses without running actions and automatically resumes normal handling", () => {
    const backend = new FakeShortcutBackend();
    const manager = new GlobalShortcutManager(backend, callbacks);
    manager.update(shortcuts);
    const received = jest.fn();
    manager.startTest(received);
    for (const invoke of backend.callbacks.values()) invoke();
    expect(received.mock.calls.flat()).toEqual(Object.keys(shortcuts));
    jest.advanceTimersByTime(15000);
    for (const action of Object.values(callbacks)) expect(action).not.toHaveBeenCalled();
    backend.callbacks.get(shortcuts.triggerTranslation)?.();
    jest.advanceTimersByTime(120);
    expect(callbacks.triggerTranslation).toHaveBeenCalledTimes(1);
  });
});
