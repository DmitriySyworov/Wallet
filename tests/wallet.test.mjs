import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';

const urls = (process.env.TEST_URLS ?? 'http://127.0.0.1:3000/graphql').split(
  ',',
);
const token = process.env.WALLET_API_TOKEN ?? 'wallet-local-demo';
async function graphql(query, variables = {}, url = urls[0], auth = token) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: 'Bearer ' + auth,
    },
    body: JSON.stringify({ query, variables }),
  });
  assert.equal(response.status, 200);
  return response.json();
}
const query =
  'query($name:String!){ user(name:$name){ name accounts { id currency balance available transactions { id amount createdAt status } } monthlyStats { month currency income expense count } } }';
test('seed balances, holds, UTC buckets, case and missing users', async () => {
  const { data, errors } = await graphql(query, { name: 'Alice' });
  assert.equal(errors, undefined);
  const usd = data.user.accounts.find((a) => a.id === 101);
  assert.equal(usd.transactions[0].createdAt, '2025-12-15T09:00:00.000Z');
  assert.equal(Number(usd.balance) - Number(usd.available), 300);
  assert.equal(data.user.accounts.find((a) => a.id === 104).balance, '0.00');
  assert.deepEqual(
    data.user.monthlyStats.find(
      (s) => s.month === '2026-01' && s.currency === 'USD',
    ),
    {
      month: '2026-01',
      currency: 'USD',
      income: '2550.40',
      expense: '265.66',
      count: 7,
    },
  );
  assert.equal(
    (await graphql(query, { name: 'alice' })).data.user.accounts[0].id,
    401,
  );
  assert.equal((await graphql(query, { name: 'Missing' })).data.user, null);
  assert.equal(
    (await graphql(query, { name: 'Alice' }, urls[0], 'invalid')).errors[0]
      .extensions.code,
    'UNAUTHENTICATED',
  );
});

test('atomic writes across replicas on a dedicated empty test account', async () => {
  assert.ok(process.env.DATABASE_URL, 'Set DATABASE_URL to the test database');
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  let account, peer;
  try {
    const result = await client.query(
      `
      WITH owner AS (INSERT INTO users(name) VALUES ($1) RETURNING id)
      INSERT INTO accounts(user_id,currency)
      SELECT owner.id,'USD' FROM owner CROSS JOIN generate_series(1,2) RETURNING id`,
      ['Test ' + randomUUID()],
    );
    [account, peer] = result.rows.map((row) => row.id);
  } finally {
    await client.end();
  }
  const post = (field, args, key = randomUUID(), url = urls[0]) =>
    graphql(
      'mutation($key:ID!){' +
        field +
        '(' +
        args +
        ',requestId:$key){id amount}}',
      { key },
      url,
    );
  const key = randomUUID();
  const deposit = 'accountId:' + account + ',amount:"10.00"';
  const copies = await Promise.all([
    post('deposit', deposit, key),
    post('deposit', deposit, key, urls.at(-1)),
  ]);
  assert.ok(copies[0].data?.deposit.id);
  assert.deepEqual(copies[0].data, copies[1].data);
  assert.equal(
    (await post('deposit', deposit.replace('10.00', '11'), key)).errors[0]
      .extensions.code,
    'CONFLICT',
  );
  const results = await Promise.all([
    post('withdraw', 'accountId:' + account + ',amount:"7.00"'),
    post(
      'transfer',
      'fromId:' + account + ',toId:' + peer + ',amount:"7.00"',
      randomUUID(),
      urls.at(-1),
    ),
  ]);
  assert.equal(results.filter((r) => r.data).length, 1);
  assert.equal(
    results.find((r) => r.errors)?.errors[0].extensions.code,
    'INSUFFICIENT_FUNDS',
  );
  assert.ok(
    (
      await post(
        'transfer',
        'fromId:' + account + ',toId:' + peer + ',amount:"2.00"',
      )
    ).data?.transfer.id,
  );
  assert.ok(
    (await post('withdraw', 'accountId:' + account + ',amount:"1.00"')).data
      ?.withdraw.id,
  );
  assert.equal(
    (await post('withdraw', 'accountId:' + account + ',amount:"0.01"'))
      .errors[0].extensions.code,
    'INSUFFICIENT_FUNDS',
  );
  for (const amount of ['0', '-1', '0.001', '1e3']) {
    assert.equal(
      (
        await post(
          'deposit',
          'accountId:' + account + ',amount:' + JSON.stringify(amount),
        )
      ).errors[0].extensions.code,
      'BAD_USER_INPUT',
    );
  }
  assert.equal(
    (await post('transfer', 'fromId:' + account + ',toId:103,amount:"1"'))
      .errors[0].extensions.code,
    'BAD_USER_INPUT',
  );
});
