import {
  type CursorPage,
  type CursorQuery,
  cursorQuerySchema,
  type MessageDto,
  type SendMessageInput,
  sendMessageSchema,
} from '@chat/shared';
import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../../common/auth-user.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { MessagesService } from './messages.service.js';

@Controller('conversations/:conversationId/messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Param('conversationId', { schema: z.uuid() }) conversationId: string,
    @Query({ schema: cursorQuerySchema }) query: CursorQuery,
  ): Promise<CursorPage<MessageDto>> {
    return this.messages.list(user.id, conversationId, query);
  }

  /** REST fallback; the web client sends over the socket (`message:send`). */
  @Post()
  send(
    @CurrentUser() user: AuthUser,
    @Param('conversationId', { schema: z.uuid() }) conversationId: string,
    @Body({ schema: sendMessageSchema }) body: SendMessageInput,
  ): Promise<MessageDto> {
    return this.messages.send(user.id, conversationId, body);
  }
}
