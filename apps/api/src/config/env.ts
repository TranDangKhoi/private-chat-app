import { z } from "zod";

type Duration = `${number}${"ms" | "s" | "m" | "h" | "d"}`;

const durationSchema = z
  .string()
  .regex(/^\d+(ms|s|m|h|d)$/, "Use a duration like 15m, 1h, 7d")
  .transform((duration) => duration as Duration);

/** Environment variables, validated once at startup. The app refuses to boot if invalid. */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  /** Comma-separated list of browser origins allowed by CORS. */
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:5173")
    .transform((commaSeparatedOrigins) =>
      commaSeparatedOrigins
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    ),
  JWT_ACCESS_SECRET: z.string().min(32, "JWT_ACCESS_SECRET must be at least 32 chars"),
  /** How long an access token stays valid ("time to live"). */
  JWT_ACCESS_TTL: durationSchema.default("15m"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  UPLOAD_DIR: z.string().default("uploads"),
  MAX_UPLOAD_BYTES: z.coerce
    .number()
    .int()
    .positive()
    .default(10 * 1024 * 1024),
});

export type Env = z.infer<typeof envSchema>;
