# Wallet

<details>
<summary><strong>Русский</strong></summary>

GraphQL API кошелька на NestJS, Prisma и PostgreSQL. nginx распределяет запросы между двумя репликами приложения. Исходный проект — [template-319](https://github.com/hopeinframeworks/template-319).

### Запуск

```sh
make up                       # или docker compose up --build
docker compose ps             # обе реплики app должны быть healthy
curl http://127.0.0.1:3000/ready
make test                     # интеграционные тесты на запущенном стенде
make down                     # остановка с сохранением базы
```

Понадобится Docker с Compose v2. При первом запуске Compose соберёт образы, применит миграции и загрузит демонстрационные данные. Адрес API по умолчанию — `http://127.0.0.1:3000/graphql`. Порт задаётся через `WALLET_PORT`. Для собственного окружения скопируйте `.env.example` в `.env` и задайте токен оператора и пароль PostgreSQL. Пароль входит в строку подключения, поэтому используйте URL-безопасные символы.

### Получение баланса

```sh
curl -fsS http://127.0.0.1:3000/graphql \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer ${WALLET_API_TOKEN:-wallet-local-demo}" \
  --data '{"query":"query { user(name: \"Alice\") { name accounts { currency balance available transactions { amount createdAt } } monthlyStats { month income expense count } } }"}'
```

Имя чувствительно к регистру. Для неизвестного пользователя API вернёт `null`. Денежные суммы передаются десятичными строками. Поле `balance` учитывает завершённые операции, а `available` дополнительно вычитает открытые исходящие резервы. В истории расходы имеют знак минус. Добавьте в выборку `accounts.id` для операций со счётом, `transactions.status` для статуса проводки и `monthlyStats.currency` для валюты итогов. Статистика группируется по месяцу UTC и валюте.

### Пополнение, списание и перевод

Отправляйте каждую мутацию отдельно с теми же HTTP-заголовками, что и запрос баланса. Для новой операции создайте UUID. При повторе запроса передайте прежний UUID и те же параметры, чтобы получить исходную квитанцию. Примеры используют счета из демонстрационных данных.

```graphql
mutation Deposit {
  deposit(accountId: 101, amount: "10.25", requestId: "21da2922-4936-4a9e-8e2e-35efba6f0aca") { id amount }
}
mutation Withdraw {
  withdraw(accountId: 101, amount: "3.00", requestId: "5caecab3-97fa-4136-b62d-a381845661ea") { id amount }
}
mutation Transfer {
  transfer(fromId: 101, toId: 201, amount: "2.50", requestId: "6836f5b6-460a-49da-85e0-80c2c5f6b320") { id amount }
}
```

Сумма должна быть положительной и содержать до двух знаков после десятичной точки. Для перевода нужны два разных счёта в одной валюте. Причина отказа возвращается в `errors[].extensions.code`, в том числе при нехватке средств или повторном использовании UUID с другими параметрами.

### Проверка

HTTP-тесты проверяют балансы, резервы, время операций, месячную статистику, авторизацию, повторы и конкурентные списания. Каждый прогон создаёт два счёта и сохраняет их проводки в базе. Используйте демонстрационную базу. Для проверки конкуренции между конкретными репликами перечислите их адреса через запятую в `TEST_URLS`. Переменная `DATABASE_URL` должна указывать на ту же базу, что и API.

Ответы ниже получены через nginx с двумя процессами Node.js и PostgreSQL 18.7. Обе проверки готовности, сборка TypeScript, ESLint, валидация Prisma и интеграционные тесты прошли. При повторном применении миграций список ожидающих миграций был пуст. Конфигурация Compose проверена отдельно.

[Архитектурные решения](DECISIONS.md) · [Ответы API](#responses)

</details>

<details>
<summary><strong>English</strong></summary>

A NestJS GraphQL wallet with PostgreSQL, Prisma and two stateless API replicas behind nginx. Based on [template-319](https://github.com/hopeinframeworks/template-319).

### Run

```sh
make up                       # or docker compose up --build
docker compose ps             # two healthy app containers
curl http://127.0.0.1:3000/ready
make test                     # integration tests on the running demo stack
make down                     # stop containers and preserve the database
```

Docker with Compose v2 is required. The first startup builds the images and migrates the database, including the template fixtures. The local endpoint is http://127.0.0.1:3000/graphql. Set WALLET_PORT to change the host port. The local credential is shared by trusted operators. Copy `.env.example` to `.env` and replace the demo credentials before deployment. Use a URL-safe PostgreSQL password in Compose.

### Read a wallet

```sh
curl -fsS http://127.0.0.1:3000/graphql \
  -H 'Content-Type: application/json' \
  -H "Authorization: Bearer ${WALLET_API_TOKEN:-wallet-local-demo}" \
  --data '{"query":"query { user(name: \"Alice\") { name accounts { currency balance available transactions { amount createdAt } } monthlyStats { month income expense count } } }"}'
```

User lookup is case-sensitive. Missing users return null. Money is a decimal string. Balance includes completed postings. Available funds also deduct open outgoing holds. Monthly totals are grouped by UTC month and currency. A negative history entry denotes an outgoing movement. Select account.id for writes, transactions.status for settlement state and monthlyStats.currency to identify each monthly currency bucket.

### Post money

Send one mutation per operation with the same HTTP headers. Supply a new UUID for each business operation and reuse it on retries. Example mutations below assume the original seeded accounts.

```graphql
mutation Deposit {
  deposit(accountId: 101, amount: "10.25", requestId: "21da2922-4936-4a9e-8e2e-35efba6f0aca") { id amount }
}
mutation Withdraw {
  withdraw(accountId: 101, amount: "3.00", requestId: "5caecab3-97fa-4136-b62d-a381845661ea") { id amount }
}
mutation Transfer {
  transfer(fromId: 101, toId: 201, amount: "2.50", requestId: "6836f5b6-460a-49da-85e0-80c2c5f6b320") { id amount }
}
```

GraphQL reports insufficient funds, missing accounts, invalid input and conflicting retries in errors[].extensions.code. Amounts must be positive and have at most two decimal places. Transfers require two distinct accounts in the same currency.

### Verification

The HTTP integration suite checks fixture balances, holds, UTC monthly statistics, authentication, retry behavior and competing debits. It creates two fresh test accounts per run and leaves their ledger in the test database. Run it against demo data only. TEST_URLS accepts comma-separated replica endpoints for deterministic cross-replica contention. DATABASE_URL must refer to the same database as the running API.

Verification for the recorded responses used PostgreSQL 18.7, two independent Node.js processes and nginx on loopback. Both readiness checks, ESLint, the TypeScript build, Prisma validation and the integration suite passed. Reapplying the migrations reported no pending migrations. The Compose configuration was validated separately.

[Design decisions](DECISIONS.md) · [API responses](#responses)

</details>

<a id="responses"></a>

## Ответы API · API responses

<details>
<summary><strong>Alice</strong></summary>

```json
{
  "data": {
    "user": {
      "name": "Alice",
      "accounts": [
        {
          "currency": "USD",
          "balance": "5723.68",
          "available": "5423.68",
          "transactions": [
            {
              "amount": "2500.10",
              "createdAt": "2025-12-15T09:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-01-02T10:00:00.000Z"
            },
            {
              "amount": "0.20",
              "createdAt": "2026-01-02T10:05:00.000Z"
            },
            {
              "amount": "-45.67",
              "createdAt": "2026-01-05T18:00:00.000Z"
            },
            {
              "amount": "-45.67",
              "createdAt": "2026-01-06T03:00:00.000Z"
            },
            {
              "amount": "-1000.00",
              "createdAt": "2026-01-10T12:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "createdAt": "2026-01-15T09:00:00.000Z"
            },
            {
              "amount": "-199.99",
              "createdAt": "2026-01-20T14:00:00.000Z"
            },
            {
              "amount": "50.00",
              "createdAt": "2026-01-25T11:00:00.000Z"
            },
            {
              "amount": "-20.00",
              "createdAt": "2026-01-31T23:59:59.999Z"
            },
            {
              "amount": "0.30",
              "createdAt": "2026-02-01T00:00:00.000Z"
            },
            {
              "amount": "-12.34",
              "createdAt": "2026-02-01T04:30:00.000Z"
            },
            {
              "amount": "49.99",
              "createdAt": "2026-02-03T11:00:00.000Z"
            },
            {
              "amount": "-33.33",
              "createdAt": "2026-02-10T10:00:00.000Z"
            },
            {
              "amount": "-33.33",
              "createdAt": "2026-02-11T10:00:00.000Z"
            },
            {
              "amount": "-33.33",
              "createdAt": "2026-02-12T10:00:00.000Z"
            },
            {
              "amount": "-150.00",
              "createdAt": "2026-02-14T10:00:00.000Z"
            },
            {
              "amount": "75.25",
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "amount": "-1100.00",
              "createdAt": "2026-02-20T12:00:00.000Z"
            },
            {
              "amount": "100.00",
              "createdAt": "2026-02-28T22:00:00.000Z"
            },
            {
              "amount": "-300.00",
              "createdAt": "2026-03-05T10:00:00.000Z"
            },
            {
              "amount": "-80.00",
              "createdAt": "2026-03-06T10:00:00.000Z"
            },
            {
              "amount": "-64.50",
              "createdAt": "2026-03-07T10:00:00.000Z"
            },
            {
              "amount": "-25.00",
              "createdAt": "2026-03-08T10:00:00.000Z"
            },
            {
              "amount": "-25.00",
              "createdAt": "2026-03-09T10:00:00.000Z"
            },
            {
              "amount": "1000.00",
              "createdAt": "2026-03-10T10:00:00.000Z"
            },
            {
              "amount": "2500.10",
              "createdAt": "2026-03-12T09:00:00.000Z"
            },
            {
              "amount": "500.00",
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "amount": "200.00",
              "createdAt": "2026-04-01T12:00:00.000Z"
            },
            {
              "amount": "-9.97",
              "createdAt": "2026-12-01T08:00:00.000Z"
            }
          ]
        },
        {
          "currency": "USD",
          "balance": "501.23",
          "available": "301.23",
          "transactions": [
            {
              "amount": "1000.00",
              "createdAt": "2026-01-10T12:00:00.000Z"
            },
            {
              "amount": "1.23",
              "createdAt": "2026-02-01T00:00:01.000Z"
            },
            {
              "amount": "-500.00",
              "createdAt": "2026-03-20T12:00:00.000Z"
            },
            {
              "amount": "-200.00",
              "createdAt": "2026-04-01T12:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "972.62",
          "available": "972.62",
          "transactions": [
            {
              "amount": "1012.00",
              "createdAt": "2026-02-20T12:00:00.000Z"
            },
            {
              "amount": "-19.99",
              "createdAt": "2026-02-22T10:00:00.000Z"
            },
            {
              "amount": "-19.99",
              "createdAt": "2026-02-23T10:00:00.000Z"
            },
            {
              "amount": "-19.99",
              "createdAt": "2026-02-24T10:00:00.000Z"
            },
            {
              "amount": "19.99",
              "createdAt": "2026-03-03T10:00:00.000Z"
            },
            {
              "amount": "0.70",
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "amount": "-0.10",
              "createdAt": "2026-03-26T10:00:00.000Z"
            },
            {
              "amount": "-500.00",
              "createdAt": "2026-04-02T10:00:00.000Z"
            }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": []
        }
      ],
      "monthlyStats": [
        {
          "month": "2025-12",
          "income": "2500.10",
          "expense": "0.00",
          "count": 1
        },
        {
          "month": "2026-01",
          "income": "2550.40",
          "expense": "265.66",
          "count": 7
        },
        {
          "month": "2026-02",
          "income": "1012.00",
          "expense": "59.97",
          "count": 4
        },
        {
          "month": "2026-02",
          "income": "226.77",
          "expense": "1212.33",
          "count": 10
        },
        {
          "month": "2026-03",
          "income": "20.69",
          "expense": "0.10",
          "count": 3
        },
        {
          "month": "2026-03",
          "income": "2500.10",
          "expense": "64.50",
          "count": 2
        },
        {
          "month": "2026-12",
          "income": "0.00",
          "expense": "9.97",
          "count": 1
        }
      ]
    }
  }
}
```

</details>

<details>
<summary><strong>Bob</strong></summary>

```json
{
  "data": {
    "user": {
      "name": "Bob",
      "accounts": [
        {
          "currency": "USD",
          "balance": "620.57",
          "available": "560.57",
          "transactions": [
            {
              "amount": "1800.00",
              "createdAt": "2026-01-15T09:00:00.000Z"
            },
            {
              "amount": "-250.00",
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "amount": "125.00",
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "amount": "150.00",
              "createdAt": "2026-02-14T10:00:00.000Z"
            },
            {
              "amount": "-75.25",
              "createdAt": "2026-02-15T10:00:00.000Z"
            },
            {
              "amount": "-500.00",
              "createdAt": "2026-02-18T12:00:00.000Z"
            },
            {
              "amount": "-88.88",
              "createdAt": "2026-03-01T07:59:59.999Z"
            },
            {
              "amount": "-400.00",
              "createdAt": "2026-03-10T10:00:00.000Z"
            },
            {
              "amount": "-0.10",
              "createdAt": "2026-03-15T10:00:00.000Z"
            },
            {
              "amount": "-0.10",
              "createdAt": "2026-03-16T10:00:00.000Z"
            },
            {
              "amount": "-0.10",
              "createdAt": "2026-03-17T10:00:00.000Z"
            },
            {
              "amount": "-60.00",
              "createdAt": "2026-03-18T10:00:00.000Z"
            },
            {
              "amount": "10.00",
              "createdAt": "2026-03-19T10:00:00.000Z"
            },
            {
              "amount": "400.00",
              "createdAt": "2026-04-05T10:00:00.000Z"
            },
            {
              "amount": "-400.00",
              "createdAt": "2026-04-20T10:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "309.40",
          "available": "309.40",
          "transactions": [
            {
              "amount": "460.00",
              "createdAt": "2026-02-18T12:00:00.000Z"
            },
            {
              "amount": "-200.00",
              "createdAt": "2026-02-19T10:00:00.000Z"
            },
            {
              "amount": "50.00",
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "amount": "-0.70",
              "createdAt": "2026-03-25T10:00:00.000Z"
            },
            {
              "amount": "0.10",
              "createdAt": "2026-03-26T10:00:00.000Z"
            }
          ]
        },
        {
          "currency": "EUR",
          "balance": "150.00",
          "available": "116.67",
          "transactions": [
            {
              "amount": "200.00",
              "createdAt": "2026-02-19T10:00:00.000Z"
            },
            {
              "amount": "-50.00",
              "createdAt": "2026-03-01T10:00:00.000Z"
            },
            {
              "amount": "-33.33",
              "createdAt": "2026-03-02T10:00:00.000Z"
            },
            {
              "amount": "100.00",
              "createdAt": "2026-03-04T10:00:00.000Z"
            }
          ]
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-01",
          "income": "1800.00",
          "expense": "250.00",
          "count": 2
        },
        {
          "month": "2026-02",
          "income": "460.00",
          "expense": "0.00",
          "count": 1
        },
        {
          "month": "2026-02",
          "income": "125.00",
          "expense": "575.25",
          "count": 3
        },
        {
          "month": "2026-03",
          "income": "0.10",
          "expense": "0.70",
          "count": 2
        },
        {
          "month": "2026-03",
          "income": "10.00",
          "expense": "489.18",
          "count": 6
        },
        {
          "month": "2026-04",
          "income": "400.00",
          "expense": "400.00",
          "count": 2
        }
      ]
    }
  }
}
```

</details>

<details>
<summary><strong>Charlie</strong></summary>

```json
{
  "data": {
    "user": {
      "name": "Charlie",
      "accounts": [
        {
          "currency": "USD",
          "balance": "1047.23",
          "available": "1047.23",
          "transactions": [
            {
              "amount": "1000.00",
              "createdAt": "2026-01-01T01:00:00.000Z"
            },
            {
              "amount": "250.00",
              "createdAt": "2026-01-20T10:00:00.000Z"
            },
            {
              "amount": "-77.77",
              "createdAt": "2026-01-22T10:00:00.000Z"
            },
            {
              "amount": "-125.00",
              "createdAt": "2026-02-02T10:00:00.000Z"
            },
            {
              "amount": "-120.00",
              "createdAt": "2026-02-05T10:00:00.000Z"
            },
            {
              "amount": "-120.00",
              "createdAt": "2026-02-06T10:00:00.000Z"
            },
            {
              "amount": "120.00",
              "createdAt": "2026-03-02T10:00:00.000Z"
            },
            {
              "amount": "-5000.00",
              "createdAt": "2026-03-03T10:00:00.000Z"
            }
          ]
        },
        {
          "currency": "GBP",
          "balance": "0.00",
          "available": "0.00",
          "transactions": [
            {
              "amount": "300.00",
              "createdAt": "2026-03-04T10:00:00.000Z"
            },
            {
              "amount": "300.00",
              "createdAt": "2026-03-05T10:00:00.000Z"
            }
          ]
        }
      ],
      "monthlyStats": [
        {
          "month": "2026-01",
          "income": "1250.00",
          "expense": "77.77",
          "count": 3
        },
        {
          "month": "2026-02",
          "income": "0.00",
          "expense": "245.00",
          "count": 2
        },
        {
          "month": "2026-03",
          "income": "120.00",
          "expense": "0.00",
          "count": 1
        }
      ]
    }
  }
}
```

</details>
