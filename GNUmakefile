MAKEFLAGS += -s --no-print-directory

# Detect OS
ifeq ($(OS),Windows_NT)
	START_CMD = powershell -NoProfile -ExecutionPolicy Bypass -File scripts/start.ps1
else
	START_CMD = bash scripts/start.sh
endif

.PHONY: setup build backend-build frontend-build frontend-check-login start

setup:
	$(MAKE) -C backend init
	$(MAKE) -C frontend init
	$(MAKE) frontend-check-login
	$(MAKE) build

build: backend-build frontend-build

backend-build:
	$(MAKE) -C backend build

frontend-build:
	$(MAKE) -C frontend build

frontend-check-login:
	$(MAKE) -C frontend check-login

start: frontend-check-login
	$(START_CMD)