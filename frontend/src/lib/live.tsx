// Keeps one live connection to the Go API open while someone is logged in, so
// new messages show up right away (see backend/src/live.go). Screens listen
// with useLiveEvent.
//
// Does not: load anything. Screens still load with apiRequest, and reload
// when the connection comes back, since anything sent while it was down is
// missed.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { LIVE_URL, type LiveEvent } from './api';
import { useAuth } from './auth-context';

// Wait longer after each failed try, up to this long.
const MAX_RETRY_MS = 30000;

type Listener = (event: LiveEvent) => void;

type LiveState = {
  /** The connection is open and logged in. When it's `false`, screens should check for new things themselves. */
  connected: boolean;
  /** Calls `listener` with every event until the returned function is called. */
  subscribe: (listener: Listener) => () => void;
};

const LiveContext = createContext<LiveState | null>(null);

/**
 * Opens the live connection whenever someone is logged in and reconnects if
 * it drops. Goes inside {@link AuthProvider} (see app/_layout.tsx).
 */
export function LiveProvider({ children }: { children: ReactNode }) {
  const { firebaseUser } = useAuth();
  const [connected, setConnected] = useState(false);
  const listeners = useRef(new Set<Listener>());

  useEffect(() => {
    if (!firebaseUser) {
      return;
    }
    const user = firebaseUser;

    let socket: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let stopped = false;

    async function connect() {
      clearTimeout(retryTimer);
      if (stopped || socket !== null) {
        return;
      }

      let token: string;
      try {
        // getIdToken gets a fresh token if the saved one has expired.
        token = await user.getIdToken();
      } catch (err) {
        console.log('Live connection: no login token:', err);
        retryLater();
        return;
      }
      if (stopped || socket !== null) {
        return;
      }

      const ws = new WebSocket(LIVE_URL);
      socket = ws;

      // WebSockets can't send headers, so the login goes in the first message.
      ws.onopen = () => ws.send(JSON.stringify({ authorization: 'Bearer ' + token }));

      ws.onmessage = (message) => {
        let event: LiveEvent | { type: 'ready' };
        try {
          event = JSON.parse(message.data);
        } catch {
          return;
        }
        if (event.type === 'ready') {
          failures = 0;
          setConnected(true);
          return;
        }
        for (const listener of listeners.current) {
          listener(event);
        }
      };

      // onerror is always followed by onclose, so only onclose retries.
      ws.onclose = () => {
        if (socket === ws) {
          socket = null;
        }
        setConnected(false);
        retryLater();
      };
    }

    function retryLater() {
      if (stopped) {
        return;
      }
      const delay = Math.min(MAX_RETRY_MS, 1000 * 2 ** failures);
      failures++;
      retryTimer = setTimeout(connect, delay);
    }

    connect();

    // Phones drop the connection in the background, so try again right away
    // when the app is opened instead of waiting out the retry timer.
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        failures = 0;
        connect();
      }
    });

    return () => {
      stopped = true;
      clearTimeout(retryTimer);
      appState.remove();
      socket?.close();
      socket = null;
      setConnected(false);
    };
  }, [firebaseUser]);

  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const value = useMemo(() => ({ connected, subscribe }), [connected, subscribe]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

/**
 * Whether the live connection is open right now.
 *
 * @throws Error if used outside {@link LiveProvider}.
 */
export function useLiveConnected() {
  return useLiveState().connected;
}

/**
 * Calls `listener` with every live event while the component is on screen.
 * `listener` can change every render.
 *
 * @example
 * useLiveEvent((event) => {
 *   if (event.type === 'message') {
 *     addMessage(event.message);
 *   }
 * });
 */
export function useLiveEvent(listener: (event: LiveEvent) => void) {
  const { subscribe } = useLiveState();
  const latest = useRef(listener);

  useEffect(() => {
    latest.current = listener;
  });

  useEffect(() => subscribe((event) => latest.current(event)), [subscribe]);
}

function useLiveState() {
  const state = useContext(LiveContext);
  if (!state) {
    throw new Error('Live hooks must be used inside LiveProvider');
  }
  return state;
}
