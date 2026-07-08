import { describe, expect, it, vi } from "vitest";
import { chunkArray, runWithConcurrency, withRetry } from "../src/utils/batch";

describe("chunkArray", () => {
  it("splits items into chunks of the given size", () => {
    expect(chunkArray([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it("returns an empty array for empty input", () => {
    expect(chunkArray([], 3)).toEqual([]);
  });
});

describe("runWithConcurrency", () => {
  it("preserves result order regardless of completion order", async () => {
    const delays = [30, 10, 20];
    const results = await runWithConcurrency(delays, 3, async (delay, i) => {
      await new Promise((resolve) => setTimeout(resolve, delay));
      return i;
    });
    expect(results).toEqual([0, 1, 2]);
  });
});

describe("withRetry", () => {
  it("retries until success within the retry budget", async () => {
    let attempts = 0;
    const result = await withRetry(async () => {
      attempts += 1;
      if (attempts < 3) throw new Error("transient failure");
      return "ok";
    }, 3);
    expect(result).toBe("ok");
    expect(attempts).toBe(3);
  });

  it("throws after exhausting retries", async () => {
    const onRetry = vi.fn();
    await expect(
      withRetry(
        async () => {
          throw new Error("permanent failure");
        },
        2,
        onRetry
      )
    ).rejects.toThrow("permanent failure");
    expect(onRetry).toHaveBeenCalledTimes(2);
  });
});
