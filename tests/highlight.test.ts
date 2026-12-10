import { describe, expect, it } from "vitest";
import { segments } from "@/lib/highlight";

describe("segments", () => {
  const text = "Build a modern website quickly";

  it("covers the whole text exactly once", () => {
    const segs = segments(text, [{ start: 0, end: 22, tone: "confirmed" }, { start: 8, end: 14, tone: "unclear" }]);
    expect(segs.map((s) => s.text).join("")).toBe(text);
  });

  it("shows amber over green where a vague word sits inside a confirmed quote", () => {
    const segs = segments(text, [{ start: 0, end: 22, tone: "confirmed" }, { start: 8, end: 14, tone: "unclear" }]);
    expect(segs.map((s) => [s.text, s.tone])).toEqual([
      ["Build a ", "confirmed"],
      ["modern", "unclear"],
      [" website", "confirmed"],
      [" quickly", null],
    ]);
  });

  it("marks the active span and ignores out-of-range marks", () => {
    const segs = segments(text, [{ start: 20, end: 999, tone: "confirmed" }], { start: 23, end: 30 });
    expect(segs.filter((s) => s.active).map((s) => s.text)).toEqual(["quickly"]);
    expect(segs.every((s) => s.tone === null)).toBe(true);
  });
});
