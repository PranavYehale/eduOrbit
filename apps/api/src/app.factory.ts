import { Logger, VersioningType } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { config } from './config';

/** Builds the configured Nest app (shared by main.ts and e2e tests). */
export async function createApp(opts: { logger?: boolean } = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: opts.logger === false ? false : ['error', 'warn', 'log'] });
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use(cookieParser());
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableCors({ origin: [config.appUrl], credentials: true });
  app.enableShutdownHooks();

  const doc = new DocumentBuilder()
    .setTitle(`${config.brandName} API`)
    .setDescription('REST API for the EduOrbit learning management system. Authenticate via POST /api/v1/auth/login (session cookie); send the X-CSRF-Token header on state-changing requests.')
    .setVersion('1.0')
    .addCookieAuth('eo_session')
    .build();
  SwaggerModule.setup('api/docs', app, SwaggerModule.createDocument(app, doc));
  if (opts.logger !== false) Logger.log(`OpenAPI docs at /api/docs`, 'Bootstrap');
  return app;
}
