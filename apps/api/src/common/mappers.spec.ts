import { toReactionSummaries } from "./mappers.js";

const reaction = (emoji: string, userId: string, secondsAfterStart: number) => ({
  emoji,
  userId,
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, secondsAfterStart)),
});

describe("toReactionSummaries", () => {
  it("returns an empty list when there are no reactions", () => {
    expect(toReactionSummaries([])).toEqual([]);
  });

  it("groups by emoji, keeping first-use order and reacting-user order", () => {
    const summaries = toReactionSummaries([
      reaction("👍", "alice", 1),
      reaction("😂", "bob", 2),
      reaction("👍", "carol", 3),
      reaction("👍", "bob", 4),
    ]);

    expect(summaries).toEqual([
      { emoji: "👍", count: 3, userIds: ["alice", "carol", "bob"] },
      { emoji: "😂", count: 1, userIds: ["bob"] },
    ]);
  });
});
