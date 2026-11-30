import { useCallback, useEffect, useRef, useState } from "react";
import { api, unwrap, type GalleryImage, type ListedImage, type Page } from "../api.ts";
import { useLoad } from "../components/index.ts";
import { PAGE_SIZE, pageCount } from "./images.ts";
import { browserSteps, measure, uploadImage } from "./upload.ts";

/** How long typing must stop before the search is sent. */
const SEARCH_WAIT_MS = 250;

/** How far a batch of uploads has got. */
export interface UploadProgress {
  /** How many files finished, whether they worked or not. */
  done: number;
  /** How many files the batch holds. */
  total: number;
}

/** The gallery's state, shared by the screen and the picker. */
export interface Gallery {
  /** What is typed in the search field. */
  search: string;
  /** Changes the search field; the query follows shortly after typing stops. */
  setSearch: (value: string) => void;
  /** The search the current page was loaded with. */
  appliedSearch: string;
  /** Clears the search and goes back to the first page. */
  clearSearch: () => void;
  /** The images on the page, or null before the first answer. */
  page: Page<ListedImage> | null;
  /** The message of the last failure, or null. */
  error: string | null;
  /** Whether a page is on its way. */
  loading: boolean;
  /** Loads the current page again. */
  reload: () => void;
  /** Puts a saved image in place without reloading the page. */
  replace: (image: GalleryImage) => void;
  /** Jumps to a page, kept within the pages there are. */
  goToPage: (page: number) => void;
  /** The running batch, or null when nothing is uploading. */
  uploading: UploadProgress | null;
  /** One message per file that failed in the last batch. */
  uploadErrors: string[];
  /** Uploads files one after another, then shows the first page with no search. */
  uploadFiles: (files: File[]) => void;
}

/** Loads a page of the gallery, debounces its search, and uploads files one after another. */
export function useGallery(): Gallery {
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [uploading, setUploading] = useState<UploadProgress | null>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const busy = useRef(false);

  const { data, error, loading, reload, set } = useLoad<Page<ListedImage>>({
    load: () =>
      unwrap(
        api.images.get({
          query: { search: appliedSearch, page: pageNumber, pageSize: PAGE_SIZE },
        }),
      ),
    key: JSON.stringify({ page: pageNumber, search: appliedSearch }),
  });

  useEffect(() => {
    if (search === appliedSearch) return;
    const timer = setTimeout(() => {
      setAppliedSearch(search.trim());
      setPageNumber(1);
    }, SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [search, appliedSearch]);

  const clearSearch = useCallback(() => {
    setSearch("");
    setAppliedSearch("");
    setPageNumber(1);
  }, []);

  const replace = useCallback(
    (image: GalleryImage) => {
      if (data === null) return;
      set({
        ...data,
        items: data.items.map((item) => (item.id === image.id ? { ...item, ...image } : item)),
      });
    },
    [data, set],
  );

  const pages = data === null ? 1 : pageCount({ total: data.total, pageSize: data.pageSize });

  const goToPage = useCallback(
    (next: number) => {
      setPageNumber(Math.min(Math.max(1, next), pages));
    },
    [pages],
  );

  const uploadFiles = useCallback(
    (files: File[]) => {
      if (files.length === 0 || busy.current) return;
      busy.current = true;
      setUploadErrors([]);
      setUploading({ done: 0, total: files.length });
      const steps = browserSteps();

      void (async () => {
        const failures: string[] = [];
        for (const file of files) {
          try {
            const size = await measure(file);
            await uploadImage({ file, size, steps });
          } catch (failure) {
            failures.push(failure instanceof Error ? failure.message : "The upload failed.");
          }
          setUploading((current) =>
            current === null ? null : { done: current.done + 1, total: current.total },
          );
        }

        busy.current = false;
        setUploading(null);
        setUploadErrors(failures);
        setSearch("");
        setAppliedSearch("");
        setPageNumber(1);
        reload();
      })();
    },
    [reload],
  );

  return {
    search,
    setSearch,
    appliedSearch,
    clearSearch,
    page: data,
    error,
    loading,
    reload,
    replace,
    goToPage,
    uploading,
    uploadErrors,
    uploadFiles,
  };
}
