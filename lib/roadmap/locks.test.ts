import { describe, expect, it } from "vitest";

import type { NodeStatus } from "./constants";
import { computeAccess } from "./locks";

const nodes = (s: Record<string, NodeStatus>) => Object.entries(s).map(([id, status]) => ({ id, status }));
// c butuh a dan b; d tidak punya prasyarat
const edges = [
  { nodeId: "c", prerequisiteId: "a" },
  { nodeId: "c", prerequisiteId: "b" },
];

describe("computeAccess", () => {
  it("mode berurutan: terkunci bila ada prasyarat yang belum dikuasai", () => {
    const access = computeAccess("berurutan", nodes({ a: "dikuasai", b: "sedang_dipelajari", c: "belum_mulai", d: "belum_mulai" }), edges);
    expect(access.get("c")).toEqual({ locked: true, unmetPrereqs: ["b"], reviewPrereqs: [] });
    expect(access.get("d")?.locked).toBe(false);
    expect(access.get("a")?.locked).toBe(false);
  });

  it("mode berurutan: terbuka bila semua prasyarat dikuasai", () => {
    const access = computeAccess("berurutan", nodes({ a: "dikuasai", b: "dikuasai", c: "belum_mulai" }), edges);
    expect(access.get("c")?.locked).toBe(false);
  });

  it("prasyarat yang perlu diulang tidak mengunci, tetapi dilaporkan", () => {
    const access = computeAccess("berurutan", nodes({ a: "perlu_diulang", b: "dikuasai", c: "belum_mulai" }), edges);
    expect(access.get("c")).toEqual({ locked: false, unmetPrereqs: [], reviewPrereqs: ["a"] });
  });

  it("mode bebas: tidak ada yang terkunci, prasyarat belum tetap dilaporkan", () => {
    const access = computeAccess("bebas", nodes({ a: "belum_mulai", b: "dikuasai", c: "belum_mulai" }), edges);
    expect(access.get("c")).toEqual({ locked: false, unmetPrereqs: ["a"], reviewPrereqs: [] });
  });

  it("node yang sudah dipelajari tetap terkunci bila prasyaratnya turun status", () => {
    const access = computeAccess("berurutan", nodes({ a: "belum_mulai", b: "dikuasai", c: "sedang_dipelajari" }), edges);
    expect(access.get("c")?.locked).toBe(true);
  });
});
