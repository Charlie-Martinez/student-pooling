MAKEFLAGS += -s --no-print-directory

.PHONY: init build run test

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
test:
	go test ./...