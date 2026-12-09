import { Injectable } from '@nestjs/common';
import { GraphQLError } from 'graphql';
import { Prisma } from './generated/prisma/client.js';
import { PrismaService } from './prisma/prisma.service.js';

type Account = {
  id: number;
  currency: string;
  balance: string;
  available: string;
};
type Entry = {
  accountId: number;
  id: number;
  amount: string;
  createdAt: string;
  status: string;
};
type Stat = {
  month: string;
  currency: string;
  income: string;
  expense: string;
  count: number;
};
function reject(message: string, code = 'BAD_USER_INPUT'): never {
  throw new GraphQLError(message, { extensions: { code } });
}

@Injectable()
export class WalletService {
  constructor(private readonly db: PrismaService) {}

  async user(name: string, fields: ReadonlySet<string>) {
    return this.db.$transaction(
      async (tx) => {
        const user = await tx.user.findUnique({
          where: { name },
          select: { id: true, name: true },
        });
        if (!user) return null;
        const accounts = fields.has('accounts')
          ? await tx.$queryRaw<Account[]>`
        SELECT a.id, a.currency, coalesce(b.balance,0.00)::text AS balance,
               coalesce(b.available,0.00)::text AS available
        FROM accounts a LEFT JOIN account_balances b ON b.account_id=a.id
        WHERE a.user_id=${user.id} ORDER BY a.id`
          : [];
        const entries = fields.has('transactions')
          ? await tx.$queryRaw<Entry[]>`
        SELECT e.account_id AS "accountId", e.id, e.amount::text,
               to_char(e.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS "createdAt", e.status::text
        FROM accounts a JOIN account_entries e ON e.account_id=a.id
        WHERE a.user_id=${user.id} ORDER BY e.created_at,e.id`
          : [];
        const monthlyStats = fields.has('monthlyStats')
          ? await tx.$queryRaw<Stat[]>`
        SELECT to_char(e.created_at AT TIME ZONE 'UTC','YYYY-MM') AS month, a.currency,
               coalesce(sum(e.amount) FILTER (WHERE e.amount>0),0.00)::text AS income,
               coalesce(sum(-e.amount) FILTER (WHERE e.amount<0),0.00)::text AS expense,
               count(*)::int AS count
        FROM accounts a JOIN account_entries e ON e.account_id=a.id
        LEFT JOIN accounts peer ON peer.id=e.counterparty
        WHERE a.user_id=${user.id} AND peer.user_id IS DISTINCT FROM a.user_id AND e.status='COMPLETED'
        GROUP BY month,a.currency ORDER BY month,a.currency`
          : [];
        const result = accounts.map((a) => ({
          ...a,
          transactions: [] as Entry[],
        }));
        const byId = new Map(result.map((a) => [a.id, a]));
        for (const entry of entries)
          byId.get(entry.accountId)?.transactions.push(entry);
        return { name: user.name, accounts: result, monthlyStats };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async post(
    from: number | null,
    to: number | null,
    amount: string,
    requestId: string,
  ) {
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        requestId,
      )
    )
      reject('Expected a UUID requestId');
    if (!/^(0|[1-9]\d{0,15})(\.\d{1,2})?$/.test(amount))
      reject('Invalid decimal amount');
    const value = new Prisma.Decimal(amount);
    if (!value.isPositive() || value.isZero())
      reject('Amount must be positive');
    if (from === to) reject('Accounts must differ');
    const ids = [from, to].filter((id): id is number => id !== null);
    if (ids.some((id) => id <= 0)) reject('Invalid account ID');
    return this.db.$transaction(
      async (tx) => {
        // Serialize retries even when conflicting payloads name disjoint accounts.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(lower(${requestId}),0))`;
        const prior = await tx.transaction.findUnique({ where: { requestId } });
        if (prior) {
          if (
            prior.accountFromId !== from ||
            prior.accountToId !== to ||
            !prior.amount.equals(value)
          )
            reject('Request ID already used for another operation', 'CONFLICT');
          return { id: prior.id, amount: prior.amount.toFixed(2) };
        }
        const accounts = await tx.$queryRaw<{ id: number; currency: string }[]>`
        SELECT id,currency FROM accounts WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
        if (accounts.length !== ids.length)
          reject('Account not found', 'NOT_FOUND');
        if (
          accounts.length === 2 &&
          accounts[0].currency !== accounts[1].currency
        )
          reject('Currencies must match');
        if (from !== null) {
          const [balance] = await tx.$queryRaw<{ available: Prisma.Decimal }[]>`
          SELECT available FROM account_balances WHERE account_id=${from}`;
          if (!balance || balance.available.lt(value))
            reject('Insufficient available funds', 'INSUFFICIENT_FUNDS');
        }
        const row = await tx.transaction.create({
          data: {
            accountFromId: from,
            accountToId: to,
            amount: value,
            status: 'COMPLETED',
            requestId,
          },
          select: { id: true },
        });
        return { id: row.id, amount: value.toFixed(2) };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
}
