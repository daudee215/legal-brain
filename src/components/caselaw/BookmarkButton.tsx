'use client';

import { Bookmark, BookmarkCheck } from 'lucide-react';
import { toggleBookmark, usePersonal } from '../../lib/personal';

/** Save a judgment to your own bookmarks. Private to you, even inside a chamber. */
export function BookmarkButton({ id, title, withLabel = false }: { id: string; title: string; withLabel?: boolean }) {
  const { bookmarks } = usePersonal();
  const on = bookmarks.includes(id);
  const Icon = on ? BookmarkCheck : Bookmark;
  return (
    <button
      type="button"
      onClick={() => toggleBookmark(id)}
      aria-pressed={on}
      aria-label={on ? `Remove bookmark: ${title}` : `Bookmark: ${title}`}
      title={on ? 'Bookmarked (only you can see this)' : 'Bookmark this judgment'}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-bronze ${
        on ? 'border-bronze bg-bronze/10 text-bronze' : 'border-line text-ink-soft hover:border-bronze/50 hover:text-ink'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden />
      {withLabel && <span>{on ? 'Bookmarked' : 'Bookmark'}</span>}
    </button>
  );
}
