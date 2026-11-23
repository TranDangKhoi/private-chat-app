import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard.js";
import { type Env, envSchema } from "./config/env.js";
import { AttachmentsModule } from "./modules/attachments/attachments.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { ChatModule } from "./modules/chat/chat.module.js";
import { ConversationsModule } from "./modules/conversations/conversations.module.js";
import { HealthController } from "./modules/health/health.controller.js";
import { MessagesModule } from "./modules/messages/messages.module.js";
import { RealtimeModule } from "./modules/realtime/realtime.module.js";
import { UsersModule } from "./modules/users/users.module.js";
import { PrismaModule } from "./prisma/prisma.module.js";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validationSchema: envSchema }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const isDevelopment = config.get("NODE_ENV", { infer: true }) !== "production";
        return {
          pinoHttp: {
            level: isDevelopment ? "debug" : "info",
            transport: isDevelopment
              ? { target: "pino-pretty", options: { singleLine: true } }
              : undefined,
            redact: [
              "req.headers.authorization",
              "req.headers.cookie",
              'res.headers["set-cookie"]',
            ],
            autoLogging: { ignore: (request) => request.url === "/api/health" },
          },
        };
      },
    }),
    ThrottlerModule.forRoot([{ name: "default", ttl: 60_000, limit: 120 }]),
    PrismaModule,
    RealtimeModule,
    AuthModule,
    UsersModule,
    ConversationsModule,
    MessagesModule,
    AttachmentsModule,
    ChatModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
  ],
})
export class AppModule {}
