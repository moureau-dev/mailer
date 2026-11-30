import { useCallback, useEffect, useState } from "react";
import { parsePlace, placePath, tabOf, type Place } from "./places.ts";

/** The current place, and a way to go to another without reloading the page. */
export function useRouter(): {
  place: Place;
  navigate: (place: Place, options?: { replace?: boolean }) => void;
} {
  const [place, setPlace] = useState<Place>(() => parsePlace(window.location.pathname));

  useEffect(() => {
    const update = () => setPlace(parsePlace(window.location.pathname));
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);

  const navigate = useCallback((next: Place, options?: { replace?: boolean }) => {
    const previous = parsePlace(window.location.pathname);
    const address = placePath(next);
    if (options?.replace) {
      window.history.replaceState(null, "", address);
    } else {
      window.history.pushState(null, "", address);
    }
    setPlace(next);
    if (tabOf(previous) !== tabOf(next)) {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  return { place, navigate };
}
