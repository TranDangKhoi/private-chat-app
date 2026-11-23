import {
  type Me,
  type PublicUser,
  type SearchUsersQuery,
  searchUsersQuerySchema,
  type UpdateProfileInput,
  updateProfileSchema,
} from '@chat/shared';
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
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { AuthUser } from '../../common/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { UsersService } from './users.service.js';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser): Promise<Me> {
    return this.users.me(user.id);
  }

  @Patch('me')
  update(
    @CurrentUser() user: AuthUser,
    @Body({ schema: updateProfileSchema }) body: UpdateProfileInput,
  ): Promise<Me> {
    return this.users.update(user.id, body);
  }

  @Get('search')
  search(
    @CurrentUser() user: AuthUser,
    @Query({ schema: searchUsersQuerySchema }) query: SearchUsersQuery,
  ): Promise<PublicUser[]> {
    return this.users.search(user.id, query);
  }

  @Post('me/avatar')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_BYTES, files: 1 } }))
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: MAX_AVATAR_BYTES }),
          // Checks magic bytes, not just the client-supplied mimetype.
          new FileTypeValidator({ fileType: /^image\/(png|jpe?g|webp|gif|avif)$/ }),
        ],
      }),
    )
    file: Express.Multer.File,
  ): Promise<Me> {
    return this.users.setAvatar(user.id, file);
  }
}
