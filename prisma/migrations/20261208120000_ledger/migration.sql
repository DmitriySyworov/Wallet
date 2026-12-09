BEGIN;
ALTER TABLE transactions
  ALTER COLUMN amount TYPE numeric(18,2) USING round(amount::numeric, 2),
  ALTER COLUMN created_at SET DEFAULT now(),
  ADD COLUMN request_id uuid,
  ADD CONSTRAINT positive_amount CHECK (amount > 0 AND amount <> 'NaN'),
  ADD CONSTRAINT distinct_accounts CHECK (account_from IS DISTINCT FROM account_to);
CREATE UNIQUE INDEX transactions_request_id_key ON transactions(request_id);
CREATE UNIQUE INDEX users_name_key ON users(name);
CREATE INDEX accounts_user_id_idx ON accounts(user_id);
CREATE INDEX transactions_account_from_idx ON transactions(account_from);
CREATE INDEX transactions_account_to_idx ON transactions(account_to);
CREATE INDEX transactions_parent_id_idx ON transactions(parent_id);
SELECT setval(pg_get_serial_sequence('users','id'), max(id)) FROM users;
SELECT setval(pg_get_serial_sequence('accounts','id'), max(id)) FROM accounts;
SELECT setval(pg_get_serial_sequence('transactions','id'), max(id)) FROM transactions;

-- An account has one leg per event. A terminal child closes the entire hold,
-- including the unused portion of a partial capture.
CREATE VIEW account_entries AS
SELECT account_to AS account_id, account_from AS counterparty, id, created_at,
       amount AS amount, status, 0::numeric AS reserved
FROM transactions WHERE account_to IS NOT NULL
UNION ALL
SELECT account_from, account_to, id, created_at, -amount, status,
       CASE WHEN status = 'HELD' AND NOT EXISTS (
         SELECT 1 FROM transactions child
         WHERE child.parent_id = t.id AND child.status IN ('COMPLETED', 'FAILED')
       ) THEN amount ELSE 0 END
FROM transactions t WHERE account_from IS NOT NULL;

CREATE VIEW account_balances AS
SELECT a.id AS account_id, totals.balance, totals.balance - totals.reserved AS available
FROM accounts a
CROSS JOIN LATERAL (
  SELECT coalesce(sum(amount) FILTER (WHERE status='COMPLETED'), 0.00) AS balance,
         coalesce(sum(reserved), 0.00) AS reserved
  FROM account_entries e WHERE e.account_id=a.id
) totals;
COMMIT;
