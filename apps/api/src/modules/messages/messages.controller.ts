import {
  type CursorPage,
  type CursorQuery,
  cursorQuerySchema,
  type MessageDto,
  type SendMessageData,
  sendMessageSchema,
} from "@chat/shared";
import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { z } from "zod";
import type { AuthenticatedUser } from "../../common/authenticated-user.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { MessagesService } from "./messages.service.js";

@Controller("conversations/:conversationId/messages")
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get()
  listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conversationId", { schema: z.uuid() }) conversationId: string,
    @Query({ schema: cursorQuerySchema }) query: CursorQuery,
  ): Promise<CursorPage<MessageDto>> {
    return this.messagesService.listPage(user.id, conversationId, query);
  }

  /** REST fallback; the web client sends over the socket (`message:send`). */
  @Post()
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conversationId", { schema: z.uuid() }) conversationId: string,
    @Body({ schema: sendMessageSchema }) body: SendMessageData,
  ): Promise<MessageDto> {
    return this.messagesService.send(user.id, conversationId, body);
  }
}
