import React, { useState } from 'react';
import { Heart, Clock, Archive, BookOpen, Star, Flame, CheckCircle } from 'lucide-react';
import { themes } from '../utils/themes';
import { LinkCard } from './LinkCard';

const INITIAL_COLUMN_LIMIT = 15;

export const KanbanView = ({
  links = [],
  theme = 'dark',
  favorites = [],
  readLater = [],
  archive = [],
  onToggleFavorite,
  onToggleReadLater,
  onToggleWatched,
  onBackfillThumbnail,
  onRate,
  onInspect,
  onCopySuccess,
  onDropToColumn
}) => {
  const colors = themes[theme] || themes.dark;
  const isDark = theme === 'dark';
  const [dragOverColumnId, setDragOverColumnId] = useState(null);
  const [columnLimits, setColumnLimits] = useState({});

  const showMoreInColumn = (columnId) => {
    setColumnLimits((prev) => ({
      ...prev,
      [columnId]: (prev[columnId] || INITIAL_COLUMN_LIMIT) + INITIAL_COLUMN_LIMIT,
    }));
  };

  const isArchivedItem = (item) => (typeof item === 'string' ? archive.includes(item) : Boolean(item.isArchived));
  const isFavoriteItem = (item) => {
    const url = typeof item === 'string' ? item : item.url || item.link;
    return typeof item === 'string' ? favorites.includes(url) : Boolean(item.isFavorite);
  };
  const isReadLaterItem = (item) => {
    const url = typeof item === 'string' ? item : item.url || item.link;
    return typeof item === 'string' ? readLater.includes(url) : Boolean(item.isReadLater);
  };

  const columns = [
    {
      id: 'inbox',
      title: 'Inbox / All',
      icon: BookOpen,
      color: colors.accent,
      items: links.filter((l) => !isArchivedItem(l))
    },
    {
      id: 'topRated',
      title: 'Top Rated (4-5★)',
      icon: Star,
      color: colors.rating,
      items: links.filter((l) => !isArchivedItem(l) && (l.rating || 0) >= 4)
    },
    {
      id: 'rewatch',
      title: 'Rewatch Worthy 🔥',
      icon: Flame,
      color: colors.rewatch,
      items: links.filter((l) => !isArchivedItem(l) && l.rewatchWorthy)
    },
    {
      id: 'watched',
      title: 'Watched ✓',
      icon: CheckCircle,
      color: colors.watched,
      items: links.filter((l) => !isArchivedItem(l) && l.watched)
    },
    {
      id: 'favorites',
      title: 'Favorites',
      icon: Heart,
      color: colors.favorite,
      items: links.filter((l) => !isArchivedItem(l) && isFavoriteItem(l))
    },
    {
      id: 'readLater',
      title: 'Read Later',
      icon: Clock,
      color: colors.readLater,
      items: links.filter((l) => !isArchivedItem(l) && isReadLaterItem(l))
    }
  ];

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
        gap: '20px',
        alignItems: 'start',
      }}
    >
      {columns.map((col) => {
        const Icon = col.icon;
        const isDropTarget = dragOverColumnId === col.id;
        const visibleLimit = columnLimits[col.id] || INITIAL_COLUMN_LIMIT;
        const visibleItems = col.items.slice(0, visibleLimit);
        const hiddenCount = col.items.length - visibleItems.length;

        return (
          <div
            key={col.id}
            data-kanban-column={col.id}
            onDragOver={(e) => {
              if (!onDropToColumn) return;
              if (e.dataTransfer.types.includes('application/x-linkcollect-link')) {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                if (dragOverColumnId !== col.id) setDragOverColumnId(col.id);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget) && dragOverColumnId === col.id) {
                setDragOverColumnId(null);
              }
            }}
            onDrop={(e) => {
              if (!onDropToColumn) return;
              const raw = e.dataTransfer.getData('application/x-linkcollect-link');
              setDragOverColumnId(null);
              if (!raw) return;
              e.preventDefault();
              try {
                const dragged = JSON.parse(raw);
                onDropToColumn(dragged, col.id, col.title);
              } catch {
                /* ignore malformed drag payload */
              }
            }}
            className="lg-surface"
            style={{
              background: isDropTarget
                ? colors.accentLight
                : undefined,
              borderRadius: '26px',
              border: isDropTarget
                ? `2px dashed ${colors.accent}`
                : undefined,
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
              maxHeight: 'calc(100vh - 168px)',
              overflowY: 'auto',
              transition: 'border-color 0.2s ease, background 0.2s ease, box-shadow 0.2s ease',
              boxShadow: isDropTarget ? `0 0 28px -8px ${colors.accent}` : undefined,
            }}
          >
            {/* Column Header */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: '10px',
                borderBottom: `1px solid ${colors.borderLight}`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '9999px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)',
                    border: `1px solid ${isDark ? 'rgba(255,255,255,0.14)' : 'rgba(15,23,42,0.08)'}`,
                  }}
                >
                  <Icon size={14} style={{ color: col.color }} />
                </span>
                <h4 style={{ margin: 0, fontSize: '13.5px', fontWeight: '600', color: colors.text, letterSpacing: '-0.01em' }}>
                  {col.title}
                </h4>
              </div>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: '700',
                  padding: '2px 8px',
                  borderRadius: '9999px',
                  backgroundColor: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.08)',
                  color: colors.textSecondary,
                }}
              >
                {col.items.length}
              </span>
            </div>

            {/* Column Cards */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {col.items.length === 0 ? (
                <div
                  style={{
                    padding: '24px 12px',
                    textAlign: 'center',
                    fontSize: '12px',
                    color: colors.textTertiary,
                    border: `1px dashed ${colors.border}`,
                    borderRadius: '10px',
                  }}
                >
                  {onDropToColumn ? 'Drop a link card here' : 'No items in this column'}
                </div>
              ) : (
                <>
                  {visibleItems.map((item, idx) => {
                    const url = typeof item === 'string' ? item : item.url || item.link;
                    const isFav = isFavoriteItem(item);
                    const isRead = isReadLaterItem(item);
                    return (
                      <div key={item.id || idx} style={{ contentVisibility: 'auto', containIntrinsicSize: '260px' }}>
                        <LinkCard
                          id={item.id}
                          link={url}
                          thumbnailUrl={item.thumbnailUrl}
                          onBackfillThumbnail={onBackfillThumbnail}
                          customTitle={item.title}
                          customTags={item.customTags}
                          notes={item.notes}
                          theme={theme}
                          viewMode="grid"
                          isPublic={Boolean(item.isPublic)}
                          isFavorite={isFav}
                          isReadLater={isRead}
                          rating={item.rating || 0}
                          review={item.review || ''}
                          watched={item.watched || false}
                          watchCount={item.watchCount || 0}
                          rewatchWorthy={item.rewatchWorthy || false}
                          collectionName={item.collectionName}
                          safetyStatus={item.safetyStatus}
                          safetyNotes={item.safetyNotes}
                          summary={item.summary}
                          keyTopics={item.keyTopics}
                          summarizedAt={item.summarizedAt}
                          isAlive={item.isAlive}
                          lastHttpStatus={item.lastHttpStatus}
                          onToggleFavorite={onToggleFavorite}
                          onToggleReadLater={onToggleReadLater}
                          onToggleWatched={() => onToggleWatched && onToggleWatched(url)}
                          onRate={onRate}
                          onInspect={onInspect}
                          onCopySuccess={onCopySuccess}
                        />
                      </div>
                    );
                  })}
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      data-testid={`kanban-load-more-${col.id}`}
                      onClick={() => showMoreInColumn(col.id)}
                      style={{
                        padding: '8px 12px',
                        borderRadius: '9px',
                        border: `1px solid ${colors.border}`,
                        backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
                        color: colors.textSecondary,
                        fontSize: '12px',
                        fontWeight: '600',
                        cursor: 'pointer',
                      }}
                    >
                      Show more ({hiddenCount} remaining)
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
