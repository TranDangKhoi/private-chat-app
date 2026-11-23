import { z } from 'zod';

export const publicUserSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
});
export type PublicUser = z.infer<typeof publicUserSchema>;

export const meSchema = publicUserSchema.extend({
  email: z.email(),
  createdAt: z.iso.datetime(),
});
export type Me = z.infer<typeof meSchema>;

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(64).optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const searchUsersQuerySchema = z.object({
  q: z.string().trim().min(1).max(64),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SearchUsersQuery = z.infer<typeof searchUsersQuerySchema>;

export interface AuthResponse {
  accessToken: string;
  user: Me;
}
