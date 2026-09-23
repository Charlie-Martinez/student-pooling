.PHONY: init build test

init:
	@echo "Checking Go version..."
	@go version
	@echo "Downloading Firebase and Gorilla Mux packages..."
	go mod tidy
	@echo "Initialization complete!"
run:
	go run ./src
test:
	go test ./...

build:
	go build -o .\bin\Student_Pooling.exe ./src
