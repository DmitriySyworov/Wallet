.PHONY: up down logs
up:
	docker compose up --build -d
down:
	docker compose down
logs:
	docker compose logs -f

.PHONY: test
test:
	docker compose run --rm --no-deps -v "$(CURDIR)/tests:/app/tests:ro" -e TEST_URLS=http://nginx/graphql app npm test
