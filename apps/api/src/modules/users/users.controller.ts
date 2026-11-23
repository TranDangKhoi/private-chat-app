import {
  type CurrentUserDto,
  type PublicUserDto,
  type SearchUsersQuery,
  searchUsersQuerySchema,
  type UpdateProfileInput,
  updateProfileSchema,
} from "@chat/shared";
import {
  Body,
  Controller,
  FileTypeValidator,
  Get,
  MaxFileSizeValidator,
  ParseFilePipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { AuthenticatedUser } from "../../common/authenticated-user.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { UsersService } from "./users.service.js";

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get("me")
  getCurrentUser(@CurrentUser() user: AuthenticatedUser): Promise<CurrentUserDto> {
    return this.usersService.getCurrentUser(user.id);
  }

  @Patch("me")
  updateProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: updateProfileSchema }) body: UpdateProfileInput,
  ): Promise<CurrentUserDto> {
    return this.usersService.updateProfile(user.id, body);
  }

  @Get("search")
  searchUsers(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: searchUsersQuerySchema }) query: SearchUsersQuery,
  ): Promise<PublicUserDto[]> {
    return this.usersService.searchUsers(user.id, query);
  }

  @Post("me/avatar")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_AVATAR_BYTES, files: 1 } }))
  uploadAvatar(
    @CurrentUser() user: AuthenticatedUser,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_AVATAR_BYTES }),
          // Checks magic bytes, not just the client-supplied mimetype.
          new FileTypeValidator({ fileType: /^image\/(png|jpe?g|webp|gif|avif)$/ }),
        ],
      }),
    )
    uploadedFile: Express.Multer.File,
  ): Promise<CurrentUserDto> {
    return this.usersService.setAvatar(user.id, uploadedFile);
  }
}
