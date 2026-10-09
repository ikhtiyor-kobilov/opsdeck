# OpsDeckBook — common operations
#
# Self-hosted, Dockerized. `make help` lists everything.

BASE_URL ?= http://localhost:3000
SMOKE_EMAIL ?= admin@opsdeckbook.io
SMOKE_PASSWORD ?= opsdeckbook
COMPOSE := docker compose -f docker-compose.yml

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

.PHONY: migrate
migrate: ## Apply the Drizzle schema to the local database
	npx drizzle-kit push

.PHONY: migrations
migrations: ## Generate SQL migrations from src/db/schema.ts
	npx drizzle-kit generate --dialect=postgresql --schema=./src/db/schema.ts --out=./drizzle

.PHONY: up
up: ## Build and start the full Docker stack
	$(COMPOSE) up -d --build

.PHONY: prod-up
prod-up: ## Start the hardened production override
	$(COMPOSE) -f docker-compose.yml -f docker-compose.prod.yml up -d --build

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
	$(COMMAKE) 2>/dev/null; $(COMPOSE) restart app

.PHONY: shell
shell: ## Shell into the app container
	$(COMPOSE) exec app sh

.PHONY: psql
psql: ## Open psql inside the database container
	$(COMPOSE) exec db psql -U $${POSTGRES_USER:-opsdeck} -d $${POSTGRES_DB:-opsdeckbook}

.PHONY: backup
backup: ## Dump the database to ./backups
	@mkdir -p backups
	$(COMPOSE) exec -T db pg_dump -U $${POSTGRES_USER:-opsdeck} $${POSTGRES_DB:-opsdeckbook} > backups/opsdeckbook-$$(date +%Y%m%d-%H%M%S).sql
	@ls -t backups | head -1

.PHONY: restore
restore: ## Restore a dump: make restore FILE=backups/opsdeckbook-x.sql
	$(COMPOSE) exec -T db psql -U $${POSTGRES_USER:-opsdeck} $${POSTGRES_DB:-opsdeckbook} < $(FILE)

.PHONY: smoke
smoke: ## Run the end-to-end smoke test against BASE_URL
	node scripts/smoke.mjs $(BASE_URL) $(SMOKE_EMAIL) $(SMOKE_PASSWORD)

.PHONY: health
health: ## Check /api/health
	@curl -fsS $(BASE_URL)/api/health | head -c 400; echo

.PHONY: metrics
metrics: ## Scrape /api/metrics (requires METRICS_TOKEN or session)
	@curl -fsS $(BASE_URL)/api/metrics | head -40

.PHONY: clean
clean: ## Remove build output
	rm -rf .next
