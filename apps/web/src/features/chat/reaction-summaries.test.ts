import { describe, expect, it } from "vitest";
import { toggleReactionInSummaries } from "./reaction-summaries";

describe("toggleReactionInSummaries", () => {
  it("adds a new emoji at the end", () => {
    const result = toggleReactionInSummaries(
      [{ emoji: "👍", count: 1, userIds: ["bob"] }],
      "😂",
      "alice",
    );
    expect(result).toEqual([
      { emoji: "👍", count: 1, userIds: ["bob"] },
      { emoji: "😂", count: 1, userIds: ["alice"] },
    ]);
  });

  it("adds the user to an existing emoji", () => {
    const result = toggleReactionInSummaries(
      [{ emoji: "👍", count: 1, userIds: ["bob"] }],
      "👍",
      "alice",
    );
    expect(result).toEqual([{ emoji: "👍", count: 2, userIds: ["bob", "alice"] }]);
  });

  it("removes the user's reaction, and drops the emoji when nobody is left", () => {
    const reactions = [
      { emoji: "👍", count: 2, userIds: ["bob", "alice"] },
      { emoji: "😂", count: 1, userIds: ["alice"] },
    ];
    expect(toggleReactionInSummaries(reactions, "👍", "alice")).toEqual([
      { emoji: "👍", count: 1, userIds: ["bob"] },
      { emoji: "😂", count: 1, userIds: ["alice"] },
    ]);
    expect(toggleReactionInSummaries(reactions, "😂", "alice")).toEqual([
      { emoji: "👍", count: 2, userIds: ["bob", "alice"] },
    ]);
  });

  it("does not mutate the input", () => {
    const reactions = [{ emoji: "👍", count: 1, userIds: ["bob"] }];
    toggleReactionInSummaries(reactions, "👍", "alice");
    expect(reactions).toEqual([{ emoji: "👍", count: 1, userIds: ["bob"] }]);
  });
});
