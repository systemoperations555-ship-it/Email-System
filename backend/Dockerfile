# One image, three roles: web | worker | scheduler (chosen by the command).
FROM python:3.12-slim AS base
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /srv
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY . .
RUN uv sync --frozen --no-dev && useradd --create-home --uid 10001 ff && chown -R ff /srv
USER ff
ENV PATH="/srv/.venv/bin:$PATH"
EXPOSE 8000
ENTRYPOINT ["python", "-m", "app.roles"]
CMD ["web"]
