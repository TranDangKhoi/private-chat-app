import {
  type ConversationDto,
  type CreateConversationInput,
  createConversationSchema,
} from '@chat/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { ConversationsService } from './conversations.service.js';

const idSchema = z.uuid();

@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser): Promise<ConversationDto[]> {
    return this.conversations.list(user.id);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createConversationSchema }) body: CreateConversationInput,
  ): Promise<ConversationDto> {
    return this.conversations.create(user.id, body);
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<ConversationDto> {
    return this.conversations.get(user.id, id);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async markRead(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: idSchema }) id: string,
  ): Promise<void> {
    await this.conversations.assertMember(user.id, id);
    await this.conversations.markRead(user.id, id);
  }
}
