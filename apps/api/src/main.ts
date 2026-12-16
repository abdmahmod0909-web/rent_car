import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ConfigService } from '@nestjs/config';
import helmet from 'helmet';
import { AppModule } from './app.module';
import type { Env } from './common/config/env';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  const config = app.get(ConfigService<Env, true>);
  app.setGlobalPrefix('api');
  app.use(helmet());
  app.enableCors({
    origin: [config.get('CLIENT_URL', { infer: true }), 'capacitor://localhost', 'http://localhost', 'https://localhost'],
    credentials: true,
  });
  app.set('trust proxy', 1);
  await app.listen(Number(process.env.PORT) || config.get('API_PORT', { infer: true }));
}
bootstrap();
