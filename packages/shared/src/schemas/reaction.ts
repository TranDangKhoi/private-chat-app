import { z } from "zod";

/** Shown in the quick-reaction picker, in this order. */
export const QUICK_REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

/**
 * Any emoji (including ones with skin tones or joined sequences like 👨‍👩‍👧), but not plain
 * text. `Extended_Pictographic` matches emoji characters.
 */
export const emojiSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/\p{Extended_Pictographic}/u, "Must be an emoji");

export const toggleReactionSchema = z.object({
  messageId: z.uuid(),
  emoji: emojiSchema,
});
export type ToggleReactionInput = z.infer<typeof toggleReactionSchema>;
