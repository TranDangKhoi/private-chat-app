import { z } from "zod";

/** What any user can see about another user. */
export const publicUserSchema = z.object({
  id: z.string(),
  username: z.string(),
  displayName: z.string(),
  avatarUrl: z.string().nullable(),
});
export type PublicUserDto = z.infer<typeof publicUserSchema>;

/** The signed-in user's own profile (includes private fields like email). */
export const currentUserSchema = publicUserSchema.extend({
  email: z.email(),
  createdAt: z.iso.datetime(),
});
export type CurrentUserDto = z.infer<typeof currentUserSchema>;

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(64).optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const searchUsersQuerySchema = z.object({
  search: z.string().trim().min(1).max(64),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type SearchUsersQuery = z.infer<typeof searchUsersQuerySchema>;

export interface AuthResponse {
  accessToken: string;
  user: CurrentUserDto;
}
