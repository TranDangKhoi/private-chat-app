import { extname, resolve } from "node:path";
import { StandardSchemaValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { Logger } from "nestjs-pino";
import { AppModule } from "./app.module.js";
import { SocketIoAdapter } from "./common/adapters/socket-io.adapter.js";
import type { Env } from "./config/env.js";

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const corsOrigins = config.get("CORS_ORIGINS", { infer: true });

  app.set("trust proxy", "loopback");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
  app.use(cookieParser());
  app.enableCors({ origin: corsOrigins, credentials: true });

  app.setGlobalPrefix("api");
  // Only validates parameters that declare `{ schema }`, so binding globally is safe.
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useWebSocketAdapter(new SocketIoAdapter(app, corsOrigins));

  app.useStaticAssets(resolve(config.get("UPLOAD_DIR", { infer: true })), {
    prefix: "/uploads",
    // Every stored file gets a new random name, so its content never changes.
    maxAge: "365d",
    immutable: true,
    index: false,
    setHeaders: (response, filePath) => {
      // Non-image attachments are stored without an extension. Always download them,
      // never display them, so an uploaded HTML/SVG file can't run scripts on our origin.
      if (extname(filePath) === "") response.setHeader("Content-Disposition", "attachment");
    },
  });

  app.enableShutdownHooks();
  await app.listen(config.get("PORT", { infer: true }));
}

await bootstrap();
