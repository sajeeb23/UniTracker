.PHONY: up down logs migrate test-backend dev-web dev-mobile

up:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f api worker

migrate:
	docker compose exec api alembic upgrade head

makemigration:
	docker compose exec api alembic revision --autogenerate -m "$(m)"

test-backend:
	cd backend && pytest -v

dev-web:
	npm run dev:web

dev-mobile:
	npm run dev:mobile
