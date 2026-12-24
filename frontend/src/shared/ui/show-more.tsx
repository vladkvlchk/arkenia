import { Button } from "./button";
import { ChevronDown } from "./icons";

interface Pages {
  hasMore: boolean;
  isLoadingMore: boolean;
  /** The last try has brought nothing. */
  isMoreFailed: boolean;
  loadMore: () => void;
}

/** Under a list that the server gives page by page. There is none once everything is shown. */
export function ShowMore({ of: { hasMore, isLoadingMore, isMoreFailed, loadMore } }: { of: Pages }) {
  if (!hasMore) return null;
  return (
    <div className="mt-7 text-center">
      <Button variant="secondary" onClick={loadMore} loading={isLoadingMore}>
        Show more
        <ChevronDown />
      </Button>
      {isMoreFailed && (
        <p role="alert" className="mt-2 text-xs text-danger">
          Our server did not answer. Try again in a minute.
        </p>
      )}
    </div>
  );
}
