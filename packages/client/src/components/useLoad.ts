import { useCallback, useEffect, useRef, useState } from "react";

/** What a screen knows about something it loads. */
export interface Loaded<T> {
  data: T | null;
  /** The message of the last failure, or null. */
  error: string | null;
  loading: boolean;
  /** Loads again, keeping what is on screen until the new answer arrives. */
  reload: () => void;
  /** Replaces what is on screen without asking the server, after a change it already knows the result of. */
  set: (data: T) => void;
}

/**
 * Loads something when the screen appears and whenever `key` changes. An answer
 * that arrives after the key moved on, or after the screen left, is dropped.
 */
export function useLoad<T>({ load, key = "" }: { load: () => Promise<T>; key?: string }): Loaded<T> {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const [turn, setTurn] = useState(0);
  const latest = useRef(load);
  latest.current = load;

  useEffect(() => {
    let current = true;
    setState((previous) => ({ ...previous, loading: true, error: null }));
    latest.current().then(
      (data) => current && setState({ data, error: null, loading: false }),
      (error: unknown) =>
        current &&
        setState((previous) => ({
          data: previous.data,
          error: error instanceof Error ? error.message : "something went wrong",
          loading: false,
        })),
    );
    return () => {
      current = false;
    };
  }, [key, turn]);

  const reload = useCallback(() => setTurn((value) => value + 1), []);
  const set = useCallback((data: T) => setState({ data, error: null, loading: false }), []);
  return { ...state, reload, set };
}
