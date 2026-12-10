import { describe, expect, it } from "vitest";

import { messagesToCompact, type CompactionMessage } from "./chat-compaction";

const conv = (n: number, chars: number): CompactionMessage[] =>
  Array.from({ length: n }, (_, i) => ({ role: i % 2 === 0 ? "user" : "assistant", chars }));

describe("messagesToCompact", () => {
  it("tidak meringkas bila masih di bawah ambang", () => {
    expect(messagesToCompact(conv(10, 100), { compactAt: 2000, keep: 500 })).toBe(0);
  });

  it("meringkas pesan lama dan menyisakan pesan terbaru yang diawali pesan pelajar", () => {
    const msgs = conv(20, 100); // 2000 karakter
    const n = messagesToCompact(msgs, { compactAt: 1000, keep: 500, keepMin: 2 });
    expect(n).toBeGreaterThan(0);
    expect(msgs[n].role).toBe("user");
    const keptChars = msgs.slice(n).reduce((s, m) => s + m.chars, 0);
    expect(keptChars).toBeLessThanOrEqual(500);
  });

  it("selalu menyisakan minimal keepMin pesan walau pesannya panjang", () => {
    const msgs = conv(8, 1000);
    const n = messagesToCompact(msgs, { compactAt: 2000, keep: 100, keepMin: 4 });
    expect(msgs.length - n).toBeGreaterThanOrEqual(4);
    expect(msgs[n].role).toBe("user");
  });

  it("tidak meringkas bila pesannya terlalu sedikit", () => {
    expect(messagesToCompact(conv(3, 100_000), { keepMin: 4 })).toBe(0);
  });
});
