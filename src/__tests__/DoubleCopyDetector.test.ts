import { DoubleCopyDetector } from "../services/DoubleCopyDetector";

describe("DoubleCopyDetector", () => {
  let now = 1_000;
  let detector: DoubleCopyDetector;

  beforeEach(() => {
    now = 1_000;
    detector = new DoubleCopyDetector({ now: () => now });
  });

  it("does not trigger for one copy regardless of elapsed time", () => {
    expect(detector.observe("same text")).toBe(false);
    now += 10_000;
    expect(detector.observe("same text")).toBe(false);
  });

  it("triggers for the same normalized text copied twice within the threshold", () => {
    expect(detector.observe("same   text")).toBe(false);
    now += 120;
    expect(detector.observe(" same text ")).toBe(true);
  });

  it("does not trigger when the second copy contains different text", () => {
    expect(detector.observe("first text")).toBe(false);
    now += 120;
    expect(detector.observe("second text")).toBe(false);
  });

  it("does not treat a late copy as the second gesture", () => {
    expect(detector.observe("same text")).toBe(false);
    now += 800;
    expect(detector.observe("same text")).toBe(false);
  });

  it("suppresses repeated triggers during cooldown and permits them afterwards", () => {
    expect(detector.observe("same text")).toBe(false);
    now += 100;
    expect(detector.observe("same text")).toBe(true);

    now += 100;
    expect(detector.observe("same text")).toBe(false);
    now += 100;
    expect(detector.observe("same text")).toBe(false);

    now += 2_000;
    expect(detector.observe("same text")).toBe(false);
    now += 100;
    expect(detector.observe("same text")).toBe(true);
  });

  it("invokes downstream processing exactly once for a double-copy gesture", () => {
    const processText = jest.fn();
    const copy = (text: string) => {
      if (detector.observe(text)) processText(text);
    };

    copy("translate this sentence");
    now += 100;
    copy("translate this sentence");
    now += 100;
    copy("translate this sentence");
    now += 100;
    copy("translate this sentence");

    expect(processText).toHaveBeenCalledTimes(1);
    expect(processText).toHaveBeenCalledWith("translate this sentence");
  });
});
