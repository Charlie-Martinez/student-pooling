#!/usr/bin/env bash
set -e

# Usage: start.sh [test|prod]
#   test  backend in dev mode, dev app bundle (default)
#   prod  backend requires real logins, production app bundle
MODE="${1:-test}"
case "$MODE" in
    test)
        BACKEND_TARGET=run
        FRONTEND_TARGET=start
        ;;
    prod)
        BACKEND_TARGET=run-prod
        FRONTEND_TARGET=start-prod
        ;;
    *)
        echo "Unknown mode '$MODE'. Use test or prod." >&2
        exit 1
        ;;
esac

# Change to project root directory
cd "$(dirname "$0")/.."

echo "Starting backend and frontend in $MODE mode..."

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
make -C backend "$BACKEND_TARGET" &
BACKEND_PID=$!

# Start frontend in background
make -C frontend "$FRONTEND_TARGET" &
FRONTEND_PID=$!

# Wait for background processes to exit
wait
