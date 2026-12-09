import { CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';
import { createHash, timingSafeEqual } from 'node:crypto';
import { GraphQLError } from 'graphql';

@Injectable()
export class WalletGuard implements CanActivate {
  private readonly expected: Buffer;
  constructor() {
    if (!process.env.WALLET_API_TOKEN)
      throw new Error('WALLET_API_TOKEN is required');
    this.expected = this.digest('Bearer ' + process.env.WALLET_API_TOKEN);
  }

  private digest(value: string) {
    return createHash('sha256').update(value).digest();
  }

  canActivate(context: ExecutionContext) {
    const { req } = GqlExecutionContext.create(context).getContext<{
      req: { headers: { authorization?: string } };
    }>();
    if (
      !timingSafeEqual(
        this.expected,
        this.digest(req.headers.authorization ?? ''),
      )
    ) {
      throw new GraphQLError('Authentication required', {
        extensions: { code: 'UNAUTHENTICATED' },
      });
    }
    return true;
  }
}
