import React, { useMemo, useState } from 'react';
import {
  Folder,
  FolderPlus,
  ChevronRight,
  ArrowLeft,
  Search,
  Globe,
  Lock,
  Pencil,
  Trash2,
  Share2,
  ExternalLink,
  AlertTriangle,
  Loader2,
  X,
  Star,
  Bookmark,
} from 'lucide-react';
import { themes } from '../utils/themes';
import { getDomainName, buildCollectionTreeList, getEligibleParentCollections } from '../utils/linkUtils';

export function CollectionsPage({
  collections = [],
  links = [],
  collectionCounts = {},
  onSelectCollection,
  onOpenCreateCollection,
  onUpdateCollection,
  onDeleteCollection,
  onTogglePublic,
  onShareCollection,
  onBack,
  theme = 'dark',
}) {
  const colors = themes[theme] || themes.dark;
  const isDark = theme === 'dark';

  const [searchQuery, setSearchQuery] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState('all'); // 'all' | 'public' | 'private'
  const [sortBy, setSortBy] = useState('hierarchy'); // 'hierarchy' | 'links' | 'name' | 'updated'

  // Edit modal state
  const [editingCol, setEditingCol] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editParentId, setEditParentId] = useState('');
  const [editPublic, setEditPublic] = useState(false);
  const [editError, setEditError] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  // Delete confirmation modal state
  const [deletingCol, setDeletingCol] = useState(null);
  const [isDeletingCol, setIsDeletingCol] = useState(false);

  // Index active non-archived links per collection in O(L)
  const linksByColIdAndName = useMemo(() => {
    const byId = new Map();
    const byName = new Map();

    for (const item of links) {
      if (item.isArchived) continue;
      if (item.collectionId) {
        if (!byId.has(item.collectionId)) byId.set(item.collectionId, []);
        byId.get(item.collectionId).push(item);
      }
      if (item.collectionName) {
        const key = item.collectionName.trim().toLowerCase();
        if (!byName.has(key)) byName.set(key, []);
        byName.get(key).push(item);
      }
    }

    return { byId, byName };
  }, [links]);

  const enrichedCollections = useMemo(() => {
    const orderedTree = buildCollectionTreeList(collections);
    return orderedTree.map((node, treeOrder) => {
      const col = node.collection;
      const idx = node.origIndex;
      const colName = col.collectionName || col.name || 'Untitled Collection';
      const nameKey = colName.trim().toLowerCase();
      const matchedLinks =
        (col.id && linksByColIdAndName.byId.get(col.id)) ||
        linksByColIdAndName.byName.get(nameKey) ||
        [];

      const count =
        (col.id ? collectionCounts[`id_${col.id}`] : undefined) ??
        collectionCounts[nameKey] ??
        matchedLinks.length ??
        col.totalLinks ??
        0;

      const domains = Array.from(
        new Set(
          matchedLinks
            .map((l) => l.domain || getDomainName(l.url || l.link || ''))
            .filter(Boolean)
        )
      ).slice(0, 3);

      return {
        col,
        index: idx,
        treeOrder,
        depth: node.depth,
        id: col.id,
        name: colName,
        description: col.description || '',
        parentCollectionId: col.parentCollectionId ?? null,
        parentCollectionName: node.parentName || null,
        subFolderCount: node.childCount,
        isPublic: Boolean(col.isPublic),
        shareSlug: col.shareSlug || null,
        averageRating: Number(col.averageRating || 0),
        totalRatings: Number(col.totalRatings || 0),
        updatedAt: col.updatedAt || col.createdAt || null,
        linkCount: count,
        domains,
      };
    });
  }, [collections, linksByColIdAndName, collectionCounts]);

  const filteredCollections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = enrichedCollections.filter((entry) => {
      if (visibilityFilter === 'public' && !entry.isPublic) return false;
      if (visibilityFilter === 'private' && entry.isPublic) return false;
      if (q) {
        return (
          entry.name.toLowerCase().includes(q) ||
          entry.description.toLowerCase().includes(q) ||
          (entry.parentCollectionName || '').toLowerCase().includes(q) ||
          entry.domains.some((d) => d.toLowerCase().includes(q))
        );
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'hierarchy') {
        return a.treeOrder - b.treeOrder;
      }
      if (sortBy === 'name') {
        return a.name.localeCompare(b.name);
      }
      if (sortBy === 'updated') {
        const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        if (tb !== ta) return tb - ta;
        return b.linkCount - a.linkCount;
      }
      if (b.linkCount !== a.linkCount) return b.linkCount - a.linkCount;
      return a.name.localeCompare(b.name);
    });
  }, [enrichedCollections, searchQuery, visibilityFilter, sortBy]);

  const openEditModal = (entry) => {
    setEditingCol(entry);
    setEditName(entry.name);
    setEditDesc(entry.description);
    setEditParentId(entry.parentCollectionId ? String(entry.parentCollectionId) : '');
    setEditPublic(entry.isPublic);
    setEditError('');
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingCol?.id) return;
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditError('Collection name is required.');
      return;
    }

    setIsSavingEdit(true);
    setEditError('');
    try {
      await onUpdateCollection?.(editingCol.id, {
        collectionName: trimmedName,
        description: editDesc.trim(),
        parentCollectionId: editParentId ? Number(editParentId) : 0,
        clearParent: !editParentId,
        isPublic: editPublic,
      });
      setEditingCol(null);
    } catch (err) {
      setEditError(err?.message || 'Failed to update collection.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingCol?.id) return;
    setIsDeletingCol(true);
    try {
      await onDeleteCollection?.(deletingCol.id);
      setDeletingCol(null);
    } catch {
      // Toast handled by parent handler
    } finally {
      setIsDeletingCol(false);
    }
  };

  const publicCount = useMemo(
    () => enrichedCollections.filter((c) => c.isPublic).length,
    [enrichedCollections]
  );
  const privateCount = enrichedCollections.length - publicCount;

  return (
    <div
      data-testid="collections-page"
      style={{
        flex: 1,
        minHeight: 0,
        height: '100%',
        overflowY: 'auto',
        overflowX: 'hidden',
        padding: '24px 32px 64px 32px',
        backgroundColor: colors.bg,
        boxSizing: 'border-box',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div style={{ maxWidth: '1120px', margin: '0 auto' }}>
        {/* Header Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: '22px',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '12.5px',
                color: colors.textSecondary,
                marginBottom: '6px',
              }}
            >
              <button
                type="button"
                onClick={onBack}
                style={{
                  background: 'none',
                  border: 'none',
                  padding: 0,
                  color: colors.textSecondary,
                  cursor: 'pointer',
                  fontSize: 'inherit',
                }}
                onMouseEnter={(e) => (e.currentTarget.style.color = colors.accent)}
                onMouseLeave={(e) => (e.currentTarget.style.color = colors.textSecondary)}
              >
                Workspace
              </button>
              <ChevronRight size={13} />
              <span style={{ color: colors.text, fontWeight: '500' }}>Collections</span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <h1
                style={{
                  margin: 0,
                  fontSize: '25px',
                  fontWeight: '700',
                  letterSpacing: '-0.02em',
                  fontFamily: 'var(--font-heading)',
                  color: colors.text,
                }}
              >
                All Collections
              </h1>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: '700',
                  padding: '3px 10px',
                  borderRadius: '20px',
                  backgroundColor: colors.accentLight,
                  color: colors.accent,
                  border: `1px solid ${colors.border}`,
                  letterSpacing: '0.03em',
                }}
              >
                {enrichedCollections.length.toLocaleString()}{' '}
                {enrichedCollections.length === 1 ? 'Collection' : 'Collections'}
              </span>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {onOpenCreateCollection && (
              <button
                type="button"
                onClick={onOpenCreateCollection}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '7px',
                  padding: '9px 15px',
                  borderRadius: '10px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(99, 102, 241, 0.3)',
                }}
              >
                <FolderPlus size={15} />
                <span>New Collection</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBack}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                padding: '9px 14px',
                borderRadius: '10px',
                border: `1px solid ${colors.border}`,
                backgroundColor: colors.cardBg,
                color: colors.text,
                fontSize: '13px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              <ArrowLeft size={15} />
              <span>Back to Bookmarks</span>
            </button>
          </div>
        </div>

        {/* Filter & Search Toolbar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '22px',
            padding: '12px 16px',
            borderRadius: '14px',
            backgroundColor: colors.cardBg,
            border: `1px solid ${colors.border}`,
          }}
        >
          {/* Search Input */}
          <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '380px' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: colors.textTertiary,
                pointerEvents: 'none',
              }}
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search collections by name, description, domain..."
              style={{
                width: '100%',
                padding: '8px 32px 8px 34px',
                borderRadius: '9px',
                border: `1px solid ${colors.border}`,
                backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                color: colors.text,
                fontSize: '13px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear collection search"
                style={{
                  position: 'absolute',
                  right: '8px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: colors.textTertiary,
                  cursor: 'pointer',
                  padding: '2px',
                  display: 'flex',
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {/* Visibility Tabs */}
            <div
              style={{
                display: 'inline-flex',
                padding: '3px',
                borderRadius: '9px',
                backgroundColor: isDark ? colors.bgTertiary : '#f1f5f9',
                border: `1px solid ${colors.border}`,
                gap: '2px',
              }}
            >
              {[
                { key: 'all', label: `All (${enrichedCollections.length})` },
                { key: 'public', label: `Public (${publicCount})` },
                { key: 'private', label: `Private (${privateCount})` },
              ].map((tab) => {
                const active = visibilityFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setVisibilityFilter(tab.key)}
                    style={{
                      padding: '5px 11px',
                      borderRadius: '7px',
                      border: 'none',
                      backgroundColor: active ? (isDark ? '#272730' : '#ffffff') : 'transparent',
                      color: active ? colors.text : colors.textSecondary,
                      fontSize: '12px',
                      fontWeight: active ? '600' : '500',
                      cursor: 'pointer',
                      boxShadow: active ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
                    }}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Sort Select */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort collections"
              style={{
                padding: '7px 12px',
                borderRadius: '9px',
                border: `1px solid ${colors.border}`,
                backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                color: colors.text,
                fontSize: '12.5px',
                fontWeight: '500',
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              <option value="hierarchy">Sort: Folder Hierarchy</option>
              <option value="links">Sort: Most Links</option>
              <option value="updated">Sort: Recently Updated</option>
              <option value="name">Sort: A – Z</option>
            </select>
          </div>
        </div>

        {/* Grid or Empty State */}
        {filteredCollections.length === 0 ? (
          <div
            style={{
              padding: '48px 24px',
              borderRadius: '18px',
              backgroundColor: colors.cardBg,
              border: `1px dashed ${colors.border}`,
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '12px',
            }}
          >
            <Folder size={34} style={{ color: colors.textTertiary }} />
            <h3 style={{ margin: 0, fontSize: '17px', fontWeight: '700', color: colors.text }}>
              {enrichedCollections.length === 0
                ? 'No collections created yet'
                : 'No collections match your filter'}
            </h3>
            <p style={{ margin: 0, maxWidth: '420px', fontSize: '13px', color: colors.textSecondary, lineHeight: '1.5' }}>
              {enrichedCollections.length === 0
                ? 'Group bookmarks into collections to organize projects, reading lists, and shareable hubs.'
                : 'Try adjusting your search query or switching the visibility filter.'}
            </p>
            {enrichedCollections.length === 0 && onOpenCreateCollection && (
              <button
                type="button"
                onClick={onOpenCreateCollection}
                style={{
                  marginTop: '6px',
                  padding: '9px 16px',
                  borderRadius: '9px',
                  border: 'none',
                  backgroundColor: colors.accent,
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Create Your First Collection
              </button>
            )}
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
              gap: '16px',
            }}
          >
            {filteredCollections.map((entry) => (
              <div
                key={entry.id || entry.index}
                data-testid={`collection-card-${entry.id || entry.index}`}
                style={{
                  padding: '18px 20px',
                  borderRadius: '16px',
                  backgroundColor: colors.cardBg,
                  border: `1px solid ${colors.border}`,
                  boxShadow: isDark ? '0 4px 18px rgba(0, 0, 0, 0.25)' : colors.shadowSm,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '14px',
                }}
              >
                <div>
                  {/* Card Top Metadata */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <div
                        style={{
                          width: '32px',
                          height: '32px',
                          borderRadius: '9px',
                          backgroundColor: colors.accentLight,
                          color: colors.accent,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Folder size={16} />
                      </div>
                      <button
                        type="button"
                        onClick={() => onTogglePublic?.(entry.col)}
                        disabled={!entry.id}
                        title={entry.isPublic ? 'Click to make Private' : 'Click to make Public'}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          padding: '3px 8px',
                          borderRadius: '999px',
                          border: `1px solid ${entry.isPublic ? 'rgba(16, 185, 129, 0.35)' : colors.border}`,
                          backgroundColor: entry.isPublic
                            ? 'rgba(16, 185, 129, 0.12)'
                            : (isDark ? 'rgba(255,255,255,0.04)' : '#f8fafc'),
                          color: entry.isPublic ? '#10b981' : colors.textSecondary,
                          fontSize: '11px',
                          fontWeight: '600',
                          cursor: entry.id ? 'pointer' : 'default',
                        }}
                      >
                        {entry.isPublic ? <Globe size={11} /> : <Lock size={11} />}
                        <span>{entry.isPublic ? 'Public' : 'Private'}</span>
                      </button>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                      {entry.totalRatings > 0 && (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '3px',
                            fontSize: '11.5px',
                            fontWeight: '600',
                            color: '#f59e0b',
                          }}
                          title={`${entry.totalRatings} rating(s)`}
                        >
                          <Star size={12} fill="#f59e0b" />
                          {entry.averageRating.toFixed(1)}
                        </span>
                      )}
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '11.5px',
                          fontWeight: '600',
                          padding: '3px 8px',
                          borderRadius: '999px',
                          backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#f1f5f9',
                          color: colors.textSecondary,
                        }}
                      >
                        <Bookmark size={11} />
                        {entry.linkCount} {entry.linkCount === 1 ? 'link' : 'links'}
                      </span>
                    </div>
                  </div>

                  {/* Collection Title & Hierarchy Badges */}
                  <h3
                    style={{
                      margin: '0 0 6px 0',
                      fontSize: '16px',
                      fontWeight: '700',
                      color: colors.text,
                      wordBreak: 'break-word',
                    }}
                  >
                    {entry.name}
                  </h3>

                  {(entry.parentCollectionName || entry.subFolderCount > 0) && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '8px' }}>
                      {entry.parentCollectionName && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: '600',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: isDark ? 'rgba(99, 102, 241, 0.14)' : 'rgba(79, 70, 229, 0.08)',
                            color: colors.accent,
                            border: `1px solid ${colors.border}`,
                          }}
                        >
                          Inside: {entry.parentCollectionName}
                        </span>
                      )}
                      {entry.subFolderCount > 0 && (
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: '600',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
                            color: colors.textSecondary,
                            border: `1px solid ${colors.border}`,
                          }}
                        >
                          {entry.subFolderCount} {entry.subFolderCount === 1 ? 'sub-folder' : 'sub-folders'}
                        </span>
                      )}
                    </div>
                  )}

                  <p
                    style={{
                      margin: '0 0 10px 0',
                      fontSize: '12.5px',
                      color: entry.description ? colors.textSecondary : colors.textTertiary,
                      lineHeight: '1.45',
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                      minHeight: '36px',
                    }}
                  >
                    {entry.description || 'No description added yet.'}
                  </p>

                  {/* Top Domains Preview */}
                  {entry.domains.length > 0 && (
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                      {entry.domains.map((domain) => (
                        <span
                          key={domain}
                          style={{
                            fontSize: '11px',
                            padding: '2px 7px',
                            borderRadius: '6px',
                            backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                            border: `1px solid ${colors.border}`,
                            color: colors.textTertiary,
                          }}
                        >
                          {domain}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Action Footer */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    paddingTop: '12px',
                    borderTop: `1px solid ${colors.border}`,
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onSelectCollection?.(entry.index)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '6px 12px',
                      borderRadius: '8px',
                      border: `1px solid ${colors.border}`,
                      backgroundColor: isDark ? 'rgba(99, 102, 241, 0.14)' : '#eef2ff',
                      color: colors.accent,
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    <span>Open</span>
                    <ExternalLink size={12} />
                  </button>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    {entry.isPublic && entry.shareSlug && (
                      <button
                        type="button"
                        onClick={() => onShareCollection?.(entry.col)}
                        title={`Copy public share link for "${entry.name}"`}
                        aria-label={`Copy share link for ${entry.name}`}
                        style={{
                          padding: '6px 8px',
                          borderRadius: '7px',
                          border: `1px solid ${colors.border}`,
                          backgroundColor: 'transparent',
                          color: colors.textSecondary,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                        }}
                      >
                        <Share2 size={13} />
                      </button>
                    )}

                    {entry.id && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditModal(entry)}
                          title={`Edit "${entry.name}"`}
                          aria-label={`Edit ${entry.name}`}
                          style={{
                            padding: '6px 8px',
                            borderRadius: '7px',
                            border: `1px solid ${colors.border}`,
                            backgroundColor: 'transparent',
                            color: colors.textSecondary,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                          }}
                        >
                          <Pencil size={13} />
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeletingCol(entry)}
                          title={`Delete "${entry.name}"`}
                          aria-label={`Delete ${entry.name}`}
                          style={{
                            padding: '6px 8px',
                            borderRadius: '7px',
                            border: '1px solid rgba(239, 68, 68, 0.35)',
                            backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#fef2f2',
                            color: '#ef4444',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                          }}
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Edit Collection Modal */}
      {editingCol && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 120,
            backgroundColor: 'rgba(0, 0, 0, 0.72)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <form
            onSubmit={handleSaveEdit}
            style={{
              width: '100%',
              maxWidth: '420px',
              padding: '24px',
              borderRadius: '16px',
              backgroundColor: colors.cardBg,
              border: `1px solid ${colors.border}`,
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: colors.text }}>
                Edit Collection
              </h3>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setEditingCol(null)}
                style={{ background: 'none', border: 'none', color: colors.textTertiary, cursor: 'pointer', padding: '4px' }}
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
                Collection Name *
              </label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                maxLength={150}
                required
                autoFocus
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                  color: colors.text,
                  fontSize: '13.5px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
                Description
              </label>
              <textarea
                rows={3}
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                maxLength={500}
                placeholder="Describe what belongs in this collection..."
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                  color: colors.text,
                  fontSize: '13px',
                  outline: 'none',
                  resize: 'vertical',
                  fontFamily: 'inherit',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
                Parent Folder (optional)
              </label>
              <select
                data-testid="edit-collection-parent-select"
                value={editParentId}
                onChange={(e) => setEditParentId(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                  color: colors.text,
                  fontSize: '13px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              >
                <option value="">None (Top-level folder)</option>
                {getEligibleParentCollections(collections, editingCol?.id).map(({ collection, depth }) => (
                  <option key={collection.id} value={String(collection.id)}>
                    {`${depth > 0 ? `${'— '.repeat(Math.min(depth, 4))}` : ''}${collection.collectionName || collection.name}`}
                  </option>
                ))}
              </select>
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: '9px',
                backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                border: `1px solid ${colors.border}`,
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: '600', color: colors.text }}>
                <input
                  type="checkbox"
                  checked={editPublic}
                  onChange={(e) => setEditPublic(e.target.checked)}
                  style={{ accentColor: colors.accent, width: '15px', height: '15px' }}
                />
                {editPublic ? <Globe size={14} color="#10b981" /> : <Lock size={14} color={colors.textTertiary} />}
                <span>Public collection (shareable via link)</span>
              </label>
            </div>

            {editError && (
              <div
                role="alert"
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#ef4444',
                  fontSize: '12px',
                  fontWeight: '500',
                }}
              >
                {editError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                disabled={isSavingEdit}
                onClick={() => setEditingCol(null)}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: 'transparent',
                  color: colors.textSecondary,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingEdit}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: colors.accent,
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: isSavingEdit ? 'not-allowed' : 'pointer',
                }}
              >
                {isSavingEdit && <Loader2 size={14} className="animate-spin" />}
                <span>Save Collection</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Delete Collection Modal */}
      {deletingCol && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 125,
            backgroundColor: 'rgba(0, 0, 0, 0.76)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '410px',
              padding: '24px',
              borderRadius: '16px',
              backgroundColor: colors.cardBg,
              border: '1px solid rgba(239, 68, 68, 0.4)',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.55)',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '9px',
                  backgroundColor: 'rgba(239, 68, 68, 0.15)',
                  color: '#ef4444',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <AlertTriangle size={18} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '700', color: colors.text }}>
                  Delete &ldquo;{deletingCol.name}&rdquo;?
                </h3>
                <p style={{ margin: 0, fontSize: '12px', color: colors.textSecondary }}>
                  This action permanently deletes the collection folder.
                </p>
              </div>
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: '9px',
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#fef2f2',
                border: isDark ? '1px solid rgba(239, 68, 68, 0.25)' : '1px solid #fecaca',
                fontSize: '12px',
                color: isDark ? '#fca5a5' : '#991b1b',
                lineHeight: '1.5',
              }}
            >
              This removes <strong>{deletingCol.name}</strong> and its{' '}
              <strong>{deletingCol.linkCount}</strong> saved bookmark(s).
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                disabled={isDeletingCol}
                onClick={() => setDeletingCol(null)}
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: 'transparent',
                  color: colors.text,
                  fontSize: '13px',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeletingCol}
                onClick={handleConfirmDelete}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#ef4444',
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: isDeletingCol ? 'not-allowed' : 'pointer',
                }}
              >
                {isDeletingCol ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                <span>{isDeletingCol ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
