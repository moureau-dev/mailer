import type { ReactElement, ReactNode } from "react";
import { CircleAlertIcon, ImageIcon } from "lucide-react";
import type { ListedImage, Page } from "../api.ts";
import { Action, EmptyState, Skeleton } from "../components/index.ts";
import { GalleryGrid, GRID_COLUMNS, type GalleryVariant } from "./GalleryGrid.tsx";
import { pageCount, rangeLabel } from "./images.ts";

function GridSkeleton({ variant }: { variant: GalleryVariant }): ReactElement {
  return (
    <div className={GRID_COLUMNS[variant]} aria-busy>
      {Array.from({ length: 12 }, (_, index) => (
        <div key={index} className="aspect-square w-full">
          <Skeleton className="min-h-full" />
        </div>
      ))}
    </div>
  );
}

/** The gallery's grid, its empty and failed states, and its paging. */
export function GalleryResults({
  page,
  loading,
  error,
  query,
  variant,
  emptyAction,
  onRetry,
  onClearSearch,
  onOpen,
  goToPage,
}: {
  page: Page<ListedImage> | null;
  loading: boolean;
  error: string | null;
  /** The search the page was loaded with. */
  query: string;
  variant: GalleryVariant;
  /** The action the empty state offers when there is no search. */
  emptyAction?: ReactNode;
  onRetry: () => void;
  onClearSearch: () => void;
  onOpen: (image: ListedImage) => void;
  goToPage: (page: number) => void;
}): ReactElement {
  if (loading && page === null) return <GridSkeleton variant={variant} />;

  if (error !== null) {
    return (
      <EmptyState
        tone="error"
        icon={<CircleAlertIcon aria-hidden />}
        title="Images could not load"
        line={error}
        action={<Action onClick={onRetry}>Try again</Action>}
      />
    );
  }

  if (page === null) return <GridSkeleton variant={variant} />;

  if (page.items.length === 0) {
    return query.length > 0 ? (
      <EmptyState
        line={`No image matches "${query}"`}
        action={
          <Action tone="secondary" onClick={onClearSearch}>
            Clear search
          </Action>
        }
      />
    ) : (
      <EmptyState
        icon={<ImageIcon aria-hidden />}
        title="No images yet"
        line="Upload a PNG, JPEG, GIF or WebP up to 5 MB."
        action={emptyAction}
      />
    );
  }

  const pages = pageCount({ total: page.total, pageSize: page.pageSize });

  return (
    <div className={`flex flex-col gap-3 ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
      <GalleryGrid images={page.items} variant={variant} onOpen={onOpen} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="card-text">
          {rangeLabel({ page: page.page, pageSize: page.pageSize, total: page.total })}
        </p>
        <div className="flex gap-2">
          <Action
            tone="secondary"
            size="inline"
            disabled={loading || page.page <= 1}
            onClick={() => goToPage(page.page - 1)}
          >
            Previous
          </Action>
          <Action
            tone="secondary"
            size="inline"
            disabled={loading || page.page >= pages}
            onClick={() => goToPage(page.page + 1)}
          >
            Next
          </Action>
        </div>
      </div>
    </div>
  );
}
