import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap() {
  const app = configureApp(
    await NestFactory.create<NestExpressApplication>(AppModule),
  );
  const config = app.get(ConfigService);

  // Behind Nginx: take the caller's address from X-Forwarded-For.
  const hops = config.get<number>('TRUST_PROXY_HOPS', 0);
  if (hops > 0) app.set('trust proxy', hops);

  const origins = config.get<string>('CORS_ORIGINS');
  app.enableCors({
    origin: origins ? origins.split(',').map((o) => o.trim()) : false,
  });

  if (config.get('NODE_ENV') !== 'production') {
    const doc = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('LUAW Savings API')
        .setDescription(
          'API for the web app (admin and saver portals) and the mobile app',
        )
        .setVersion('0.1.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('api/docs', app, doc);
  }

  await app.listen(config.get<number>('PORT', 3000));
}
await bootstrap();
