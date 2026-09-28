MAKEFLAGS += -s --no-print-directory

.PHONY: init build test install login start

init: install

install:
	npm install

build:
	npx expo export

check-login:
	@npx expo whoami >nul 2>&1 || npx expo whoami >/dev/null 2>&1 || $(MAKE) login

login:
	npx expo login

start:
	npx expo start