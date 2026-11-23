import type { ReactionSummaryDto } from "@chat/shared";

/**
 * Returns new reaction summaries with `userId`'s `emoji` reaction added or removed,
 * mirroring what the server will do. Used for instant (optimistic) feedback.
 */
export function toggleReactionInSummaries(
  reactions: ReactionSummaryDto[],
  emoji: string,
  userId: string,
): ReactionSummaryDto[] {
  const existingSummary = reactions.find((summary) => summary.emoji === emoji);

  if (!existingSummary) {
    return [...reactions, { emoji, count: 1, userIds: [userId] }];
  }

  const hasReacted = existingSummary.userIds.includes(userId);
  const userIds = hasReacted
    ? existingSummary.userIds.filter((reactedUserId) => reactedUserId !== userId)
    : [...existingSummary.userIds, userId];

  return reactions
    .map((summary) =>
      summary.emoji === emoji ? { ...summary, userIds, count: userIds.length } : summary,
    )
    .filter((summary) => summary.count > 0);
}
