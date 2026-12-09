import { ApolloDriver, type ApolloDriverConfig } from '@nestjs/apollo';
import { Module } from '@nestjs/common';
import { GraphQLModule } from '@nestjs/graphql';
import { readFileSync } from 'node:fs';
import { AppResolver } from './app.resolver.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { PrismaService } from './prisma/prisma.service.js';
import { Controller, Get } from '@nestjs/common';
import { WalletService } from './wallet.service.js';

@Controller()
class HealthController {
  constructor(private readonly db: PrismaService) {}
  @Get('/ready')
  async ready() {
    await this.db.$queryRaw`SELECT 1 FROM accounts LIMIT 1`;
    return { ready: true };
  }
}

@Module({
  imports: [
    GraphQLModule.forRoot<ApolloDriverConfig>({
      driver: ApolloDriver,
      typeDefs: readFileSync(
        new URL('../schema.graphql', import.meta.url),
        'utf8',
      ),
      includeStacktraceInErrorResponses: false,
      formatError(error) {
        if (error.extensions?.code === 'INTERNAL_SERVER_ERROR')
          return {
            message: 'Internal server error',
            extensions: { code: 'INTERNAL_SERVER_ERROR' },
          };
        return error;
      },
    }),
    PrismaModule,
  ],
  controllers: [HealthController],
  providers: [AppResolver, WalletService],
})
export class AppModule {}
