#!/usr/bin/env bash
set -e

# Change to project root directory
cd "$(dirname "$0")/.."

echo "Starting backend and frontend..."

# Trap SIGINT (Ctrl+C) and SIGTERM to kill background processes
cleanup() {
    echo ""
    echo "Stopping all processes..."
    kill $(jobs -p) 2>/dev/null || true
    wait $(jobs -p) 2>/dev/null || true
    exit 0
}
trap cleanup SIGINT SIGTERM

# Start backend in background
make -C backend run &
BACKEND_PID=$!

# Start frontend in background
(cd frontend && npx expo start) &
FRONTEND_PID=$!

# Wait for background processes to exit
wait