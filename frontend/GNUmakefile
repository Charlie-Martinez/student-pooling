MAKEFLAGS += -s --no-print-directory

ifeq ($(OS),Windows_NT)
NULL_DEVICE = nul
else
NULL_DEVICE = /dev/null
endif

.PHONY: init build test install login check-login start

init: install

install:
	npm install --no-audit

build:
	npx expo export

check-login:
	@npx expo whoami >$(NULL_DEVICE) 2>&1 || $(MAKE) login

login:
	npx expo login

start:
	npx expo start