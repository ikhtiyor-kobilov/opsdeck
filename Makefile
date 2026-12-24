# OpsDeckBook — common operations
#
# Self-hosted, Dockerized. `make help` lists everything.

BASE_URL ?= http://localhost:3000
COMPOSE := docker compose -f docker-compose.yml
PROD := $(COMPOSE) -f docker-compose.prod.yml
# One-off dumps use the script and settings of the backup service.
BACKUP_ONCE := $(PROD) run --rm --no-deps backup once

.DEFAULT_GOAL := help

.PHONY: help
help: ## Show available targets
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-18s\033[0m %s\n", $$1, $$2}'

.PHONY: install
install: ## Install local dependencies
	npm ci

.PHONY: dev
dev: ## Run the dev server on :3000
	npm run dev

.PHONY: build
build: ## Production build
	npm run build

.PHONY: start
start: ## Start the production server on :3000
	npm run start

.PHONY: typecheck
typecheck: ## TypeScript + Next typegen
	npx next typegen && npx tsc --noEmit

.PHONY: lint
lint: ## ESLint
	npm run lint

.PHONY: test
test: ## Unit tests
	npm test

.PHONY: migrate
migrate: ## Apply the migrations to DATABASE_URL
	npm run db:migrate

.PHONY: migrations
migrations: ## Generate SQL migrations from src/db/schema.ts
	npm run db:generate

.PHONY: up
up: ## Build and start the full Docker stack
	$(COMPOSE) up -d --build

.PHONY: prod-up
prod-up: ## Start the hardened production override
	$(PROD) up -d --build

.PHONY: down
down: ## Stop the Docker stack (data is kept)
	$(COMPOSE) down

.PHONY: logs
logs: ## Tail application logs
	$(COMPOSE) logs -f app

.PHONY: ps
ps: ## Show stack status
	$(COMPOSE) ps

.PHONY: restart
restart: ## Restart the app container
	$(COMPOSE) restart app

.PHONY: shell
shell: ## Shell into the app container
	$(COMPOSE) exec app sh

.PHONY: psql
psql: ## Open psql inside the database container
	$(COMPOSE) exec db sh -c 'psql -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'

.PHONY: backup
backup: ## Dump the database into ./backups now
	@mkdir -p backups
	$(BACKUP_ONCE)

.PHONY: restore
restore: ## REPLACE the data with a dump: make restore FILE=backups/opsdeckbook-x.sql.gz
	@test -f "$(FILE)" || { echo "usage: make restore FILE=backups/opsdeckbook-<time>.sql.gz"; exit 2; }
	@gzip -t "$(FILE)"
	$(COMPOSE) stop app
	gunzip -c "$(FILE)" | $(COMPOSE) exec -T db sh -c 'psql -v ON_ERROR_STOP=1 --single-transaction -q -U "$$POSTGRES_USER" -d "$$POSTGRES_DB"'
	$(COMPOSE) start app

.PHONY: smoke
smoke: ## End-to-end check: make smoke SMOKE_EMAIL=... SMOKE_PASSWORD=...
	@SMOKE_BASE_URL="$(BASE_URL)" SMOKE_EMAIL="$(SMOKE_EMAIL)" SMOKE_PASSWORD="$(SMOKE_PASSWORD)" node scripts/smoke.mjs

.PHONY: health
health: ## Check /api/health
	@curl -fsS $(BASE_URL)/api/health | head -c 400; echo

.PHONY: metrics
metrics: ## Show /api/metrics: make metrics METRICS_TOKEN=...
	@curl -fsS -H "authorization: Bearer $(METRICS_TOKEN)" $(BASE_URL)/api/metrics

.PHONY: clean
clean: ## Remove build output
	rm -rf .next
