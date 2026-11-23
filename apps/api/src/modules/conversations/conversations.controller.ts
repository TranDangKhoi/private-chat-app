import {
  type ConversationDto,
  type CreateConversationInput,
  createConversationSchema,
} from "@chat/shared";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { z } from "zod";
import type { AuthenticatedUser } from "../../common/authenticated-user.js";
import { CurrentUser } from "../../common/decorators/current-user.decorator.js";
import { ConversationsService } from "./conversations.service.js";

const conversationIdSchema = z.uuid();

@Controller("conversations")
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Get()
  listMyConversations(@CurrentUser() user: AuthenticatedUser): Promise<ConversationDto[]> {
    return this.conversationsService.listForUser(user.id);
  }

  @Post()
  createConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createConversationSchema }) body: CreateConversationInput,
  ): Promise<ConversationDto> {
    return this.conversationsService.create(user.id, body);
  }

  @Get(":conversationId")
  getConversation(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conversationId", { schema: conversationIdSchema }) conversationId: string,
  ): Promise<ConversationDto> {
    return this.conversationsService.getForUser(user.id, conversationId);
  }

  @Post(":conversationId/read")
  @HttpCode(HttpStatus.NO_CONTENT)
  async markAsRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param("conversationId", { schema: conversationIdSchema }) conversationId: string,
  ): Promise<void> {
    await this.conversationsService.assertIsMember(user.id, conversationId);
    await this.conversationsService.markAsRead(user.id, conversationId);
  }
}
