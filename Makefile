.PHONY: dev test migrate web worker scheduler evals lint types fmt

dev:        ## start Postgres and run migrations
	docker compose up -d db
	uv run alembic upgrade head

test:
	uv run pytest -q

migrate:
	uv run alembic upgrade head

web:
	uv run python -m app.roles web

worker:
	uv run python -m app.roles worker

scheduler:
	uv run python -m app.roles scheduler

evals:
	uv run python evals/run_evals.py

lint:
	uv run ruff check . && uv run ruff format --check .

types:
	uv run mypy

fmt:
	uv run ruff format . && uv run ruff check --fix .
