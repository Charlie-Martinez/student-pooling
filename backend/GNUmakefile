.PHONY: init build run run-prod test

init:
ifeq ($(wildcard firedb_config.json),)
	$(error firedb_config.json is missing! Halting initialization)
endif
	@echo "Checking Go version..."
	@go version
	@echo "Downloading Firebase and Gorilla Mux packages..."
	go mod tidy
	@echo "Initialization complete!"
build:

	go build -o ./bin/Student_Pooling ./src
run:
	go run ./src

# Same as run but only real logins work (see requireLogin in src/auth.go).
run-prod: export REQUIRE_LOGIN=true
run-prod:
	go run ./src
test:
	go test ./...
