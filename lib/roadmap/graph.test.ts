import { describe, expect, it } from "vitest";

import { findCycle } from "./graph";

describe("findCycle", () => {
  it("mengembalikan null bila tidak ada siklus", () => {
    const edges = [
      { nodeId: "b", prerequisiteId: "a" },
      { nodeId: "c", prerequisiteId: "b" },
      { nodeId: "c", prerequisiteId: "a" },
    ];
    expect(findCycle(["a", "b", "c"], edges)).toBeNull();
  });

  it("mendeteksi siklus dua node", () => {
    const cycle = findCycle(["a", "b"], [
      { nodeId: "a", prerequisiteId: "b" },
      { nodeId: "b", prerequisiteId: "a" },
    ]);
    expect(cycle).not.toBeNull();
    expect(cycle![0]).toBe(cycle!.at(-1));
    expect(new Set(cycle)).toEqual(new Set(["a", "b"]));
  });

  it("mendeteksi siklus panjang dan hanya melaporkan node di siklus", () => {
    const cycle = findCycle(["x", "a", "b", "c"], [
      { nodeId: "x", prerequisiteId: "a" },
      { nodeId: "a", prerequisiteId: "b" },
      { nodeId: "b", prerequisiteId: "c" },
      { nodeId: "c", prerequisiteId: "a" },
    ]);
    expect(cycle).toEqual(["a", "b", "c", "a"]);
  });
});
