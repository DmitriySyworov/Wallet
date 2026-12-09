import { UseGuards } from '@nestjs/common';
import { WalletGuard } from './wallet.guard.js';
import { Args, Info, Mutation, Query, Resolver } from '@nestjs/graphql';
import { visit, type GraphQLResolveInfo } from 'graphql';
import { WalletService } from './wallet.service.js';

@Resolver()
@UseGuards(WalletGuard)
export class AppResolver {
  constructor(private readonly wallet: WalletService) {}

  @Query()
  ping() {
    return 'pong';
  }

  @Query()
  user(@Args('name') name: string, @Info() info: GraphQLResolveInfo) {
    const fields = new Set<string>();
    const fragments = new Set<string>();
    const collect = (
      node: (typeof info.fieldNodes)[number] | (typeof info.fragments)[string],
    ) =>
      visit(node, {
        Field(field) {
          fields.add(field.name.value);
        },
        FragmentSpread(spread) {
          const key = spread.name.value;
          if (!fragments.has(key)) {
            fragments.add(key);
            collect(info.fragments[key]);
          }
        },
      });
    info.fieldNodes.forEach(collect);
    return this.wallet.user(name, fields);
  }

  @Mutation()
  deposit(
    @Args('accountId') id: number,
    @Args('amount') amount: string,
    @Args('requestId') key: string,
  ) {
    return this.wallet.post(null, id, amount, key);
  }

  @Mutation()
  withdraw(
    @Args('accountId') id: number,
    @Args('amount') amount: string,
    @Args('requestId') key: string,
  ) {
    return this.wallet.post(id, null, amount, key);
  }

  @Mutation()
  transfer(
    @Args('fromId') from: number,
    @Args('toId') to: number,
    @Args('amount') amount: string,
    @Args('requestId') key: string,
  ) {
    return this.wallet.post(from, to, amount, key);
  }
}
