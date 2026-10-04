
# Two modes (make's own -t and -p flags mean something else, so they're targets instead):
#   test - backend in dev mode (requests without a login act as a test user), dev app bundle
#   prod - backend requires real logins (REQUIRE_LOGIN=true), production app bundle
#
#   make setup-test / make setup-prod
#   make start-test / make start-prod
#
# Plain "make setup" and "make start" use test mode.

# Detect OS
ifeq ($(OS),Windows_NT)
	START_CMD = powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1 -Mode
else
	START_CMD = bash scripts/start.sh
endif

.PHONY: setup setup-test setup-prod build backend-build frontend-build frontend-check-login lint seed start start-test start-prod

setup: setup-test

setup-test:
	$(MAKE) -C backend init
	$(MAKE) -C frontend init
	$(MAKE) frontend-check-login
	$(MAKE) build

# Production setup installs the exact package versions in package-lock.json
# and refuses to finish if lint fails.
setup-prod:
	$(MAKE) -C backend init
	$(MAKE) -C frontend init-prod
	$(MAKE) frontend-check-login
	$(MAKE) lint
	$(MAKE) build

build: backend-build frontend-build

backend-build:
	$(MAKE) -C backend build

frontend-build:
	$(MAKE) -C frontend build

frontend-check-login:
	$(MAKE) -C frontend check-login

lint:
	$(MAKE) -C frontend lint

# Adds the test users (with logins) and test messages to the Firebase test
# project. Set SEED_PASSWORD to change their password.
seed:
	go -C scripts run seed_users.go

start: start-test

start-test: frontend-check-login
	$(START_CMD) test

start-prod: frontend-check-login
	$(START_CMD) prod
