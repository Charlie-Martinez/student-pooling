ifeq ($(OS),Windows_NT)
NULL_DEVICE = nul
else
NULL_DEVICE = /dev/null
endif

.PHONY: init init-prod build test install install-prod lint login check-login start start-prod

init: install

init-prod: install-prod

install:
	npm install --no-audit

# npm ci installs exactly what's in package-lock.json and never changes it.
install-prod:
	npm ci --no-audit

build:
	npx expo export

lint:
	npx expo lint

check-login:
	@npx expo whoami >$(NULL_DEVICE) 2>&1 || $(MAKE) login

login:
	npx expo login

start:
	npx expo start

# Runs the app with the production JavaScript bundle: no dev warnings, minified.
start-prod:
	npx expo start --no-dev --minify
