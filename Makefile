.PHONY: install check lint typecheck test format format-check build run-frontend install-e2e test-e2e test-e2e-ui test-e2e-demo

install:
	cd frontend && npm ci

check:
	cd frontend && npm run check

lint:
	cd frontend && npm run lint

typecheck:
	cd frontend && npm run typecheck

test:
	cd frontend && npm test

format:
	cd frontend && npm run format

format-check:
	cd frontend && npm run format:check

build:
	cd frontend && npm run build

run-frontend:
	cd frontend && npm run dev

install-e2e:
	cd frontend && npx playwright install

test-e2e:
	cd frontend && npm run test:e2e

test-e2e-ui:
	cd frontend && npm run test:e2e:ui

test-e2e-demo:
	cd frontend && npm run test:e2e:demo
