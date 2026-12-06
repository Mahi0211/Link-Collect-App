import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Layers,
  Heart,
  Clock,
  Archive,
  Folder,
  CornerDownRight,
  Tag,
  Plus,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  BookOpen,
  Star,
  Flame,
  CheckCircle,
  X,
  Share2,
  Users,
  Globe,
  Lock,
  MessageSquare,
  BarChart3,
  Trash2
} from 'lucide-react';
import { themes } from '../utils/themes';
import { buildCollectionTreeList } from '../utils/linkUtils';

export const Sidebar = ({
  collections,
  activeView,
  onSelectView,
  activeCollectionId,
  onSelectCollection,
  favoriteCount = 0,
  readLaterCount = 0,
  archiveCount = 0,
  trashCount = 0,
  topRatedCount = 0,
  rewatchCount = 0,
  watchedCount = 0,
  totalLinkCount = 0,
  selectedTag,
  onSelectTag,
  allTags,
  theme = 'dark',
  isOpen,
  onToggleSidebar,
  onOpenAddCollection,
  collectionCounts = {},
  user,
  onShareCollection,
  isLoading = false,
  onOpenFriendsModal,
  pendingRequestsCount = 0,
  unreadChatCount = 0,
  onOpenEditProfile,
  onOpenChat,
  onOpenAllCollections,
  onOpenAllTags,
  onDropLinkToCollection
}) => {
  const colors = themes[theme] || themes.dark;
  const isDark = theme === 'dark';

  const [failedAvatarUrl, setFailedAvatarUrl] = useState(null);
  const avatarFailed = Boolean(user?.avatarUrl) && failedAvatarUrl === user.avatarUrl;

  const isProfileActive = activeView === 'editProfile';
  const isChatActive = activeView === 'chat';
  const [hoveredViewId, setHoveredViewId] = useState(null);
  const [dragOverColIndex, setDragOverColIndex] = useState(null);
  const [browseTabState, setBrowseTabState] = useState({ tab: 'collections', forTag: selectedTag });
  const activeBrowseTab = selectedTag && browseTabState.forTag !== selectedTag ? 'tags' : browseTabState.tab;
  const setActiveBrowseTab = (nextTab) => setBrowseTabState({ tab: nextTab, forTag: selectedTag });
  const orderedCollections = useMemo(() => buildCollectionTreeList(collections), [collections]);
  const [hoveredBrowseTab, setHoveredBrowseTab] = useState(null);
  const [isHeaderSticky, setIsHeaderSticky] = useState(false);

  const navScrollRef = useRef(null);
  const stickySentinelRef = useRef(null);

  const isViewAllActive = activeBrowseTab === 'tags'
    ? activeView === 'tags'
    : activeView === 'collections';

  const updateStickyState = useCallback(() => {
    const container = navScrollRef.current;
    const sentinel = stickySentinelRef.current;
    if (!container || !sentinel) return;

    if (container.scrollTop <= 0) {
      setIsHeaderSticky(false);
      return;
    }

    const containerTop = container.getBoundingClientRect().top;
    const sentinelBottom = sentinel.getBoundingClientRect().bottom;
    const stuck = sentinelBottom <= containerTop + 1;
    setIsHeaderSticky((prev) => (prev === stuck ? prev : stuck));
  }, []);

  useEffect(() => {
    const rafId = requestAnimationFrame(updateStickyState);
    window.addEventListener('resize', updateStickyState);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', updateStickyState);
    };
  }, [updateStickyState, activeBrowseTab, collections.length, allTags?.length, isOpen]);

  // Responsive mobile detector
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleItemSelect = (action) => {
    action();
    if (isMobile && onToggleSidebar) {
      onToggleSidebar();
    }
  };

  const systemViews = [
    { id: 'all', label: 'All Bookmarks', icon: BookOpen, count: totalLinkCount, color: colors.accent, lightColor: colors.accentLight },
    { id: 'favorites', label: 'Favorites', icon: Heart, count: favoriteCount, color: colors.favorite, lightColor: colors.favoriteLight },
    { id: 'topRated', label: 'Top Rated', icon: Star, count: topRatedCount, color: colors.rating, lightColor: colors.ratingLight },
    { id: 'rewatchWorthy', label: 'Rewatch Worthy', icon: Flame, count: rewatchCount, color: colors.rewatch, lightColor: colors.rewatchLight },
    { id: 'watched', label: 'Already Watched', icon: CheckCircle, count: watchedCount, color: colors.watched, lightColor: colors.watchedLight },
    { id: 'readLater', label: 'Read Later', icon: Clock, count: readLaterCount, color: colors.readLater, lightColor: colors.readLaterLight },
    {
      id: 'archive',
      label: 'Archive',
      icon: Archive,
      count: archiveCount,
      color: colors.textSecondary,
      lightColor: isDark ? 'rgba(161, 161, 170, 0.14)' : 'rgba(71, 85, 105, 0.1)',
    }
  ];

  const primaryQuickView = systemViews[0];
  const bentoQuickViews = systemViews.slice(1);
  const trashQuickView = {
    id: 'trash',
    label: 'Trash',
    icon: Trash2,
    count: trashCount,
    color: colors.danger,
    lightColor: colors.dangerLight,
  };
  const insightsQuickView = {
    id: 'insights',
    label: 'Library Insights',
    icon: BarChart3,
    count: collections.length,
    hideCount: true,
    color: '#06b6d4',
    lightColor: isDark ? 'rgba(6, 182, 212, 0.15)' : 'rgba(8, 145, 178, 0.1)',
  };

  const renderQuickViewCard = (item, isFullWidth = false) => {
    const Icon = item.icon;
    const isSelected = activeView === item.id;
    const isHovered = hoveredViewId === item.id;
    const isHighlighted = isSelected || isHovered;
    const sectionColor = item.color || colors.accent;
    const sectionTint = item.lightColor || colors.accentLight;

    const countBadge = (
      <span
        style={{
          fontSize: '11px',
          padding: '2px 7px',
          borderRadius: '9999px',
          backgroundColor: isHighlighted
            ? (isDark ? 'rgba(0, 0, 0, 0.3)' : '#ffffff')
            : (isDark ? colors.bgTertiary : '#f1f5f9'),
          border: `1px solid ${isHighlighted ? `${sectionColor}55` : 'transparent'}`,
          color: isHighlighted ? sectionColor : colors.textTertiary,
          fontWeight: '600',
          lineHeight: '1.35',
          flexShrink: 0,
          transition: 'all 0.18s ease',
        }}
      >
        {Number(item.count || 0).toLocaleString()}
      </span>
    );

    return (
      <button
        key={item.id}
        type="button"
        data-testid={`sidebar-view-${item.id}`}
        onClick={() => handleItemSelect(() => onSelectView(item.id))}
        onMouseEnter={() => setHoveredViewId(item.id)}
        onMouseLeave={() => setHoveredViewId((prev) => (prev === item.id ? null : prev))}
        title={item.label}
        style={{
          display: 'flex',
          flexDirection: isFullWidth ? 'row' : 'column',
          alignItems: isFullWidth ? 'center' : 'stretch',
          justifyContent: 'space-between',
          gap: '10px',
          padding: isFullWidth ? '10px 12px' : '11px 10px',
          borderRadius: '11px',
          border: `1px solid ${isSelected ? sectionColor : (isHovered ? `${sectionColor}99` : colors.border)}`,
          backgroundColor: isHighlighted
            ? sectionTint
            : (isDark ? colors.cardBg : '#ffffff'),
          color: isHighlighted ? colors.text : colors.textSecondary,
          cursor: 'pointer',
          transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
          textAlign: 'left',
          width: '100%',
          minWidth: 0,
          boxShadow: isHighlighted
            ? `0 2px 10px ${sectionTint}`
            : (isDark ? 'none' : colors.shadowSm),
          outline: 'none',
        }}
      >
        {isFullWidth ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0 }}>
              <Icon size={16} style={{ color: sectionColor, flexShrink: 0 }} />
              <span
                style={{
                  fontSize: '13px',
                  fontWeight: isHighlighted ? '600' : '500',
                  color: isHighlighted ? colors.text : colors.textSecondary,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {item.label}
              </span>
            </div>
            {item.hideCount ? null : countBadge}
          </>
        ) : (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                gap: '6px',
              }}
            >
              <Icon size={16} style={{ color: sectionColor, flexShrink: 0 }} />
              {countBadge}
            </div>
            <span
              style={{
                fontSize: '11.5px',
                fontWeight: isHighlighted ? '600' : '500',
                color: isHighlighted ? colors.text : colors.textSecondary,
                letterSpacing: '-0.015em',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                display: 'block',
                width: '100%',
              }}
            >
              {item.label}
            </span>
          </>
        )}
      </button>
    );
  };

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isMobile && isOpen && (
        <div
          onClick={onToggleSidebar}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.7)',
            backdropFilter: 'blur(6px)',
            WebkitBackdropFilter: 'blur(6px)',
            zIndex: 90,
            animation: 'fadeIn 0.2s ease forwards',
          }}
        />
      )}

      {/* Main Sidebar Shell */}
      <aside
        style={{
          position: isMobile ? 'fixed' : 'relative',
          top: 0,
          left: 0,
          bottom: 0,
          width: isMobile ? '280px' : (isOpen ? '260px' : '0px'),
          maxWidth: '85vw',
          backgroundColor: isDark ? colors.sidebarBg : '#ffffff',
          borderRight: (!isMobile && !isOpen) ? 'none' : `1px solid ${colors.border}`,
          height: '100vh',
          maxHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          zIndex: isMobile ? 100 : 20,
          transform: isMobile ? (isOpen ? 'translateX(0)' : 'translateX(-100%)') : 'none',
          transition: isMobile
            ? 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)'
            : 'width 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
          boxShadow: isMobile && isOpen
            ? (isDark ? '0 0 40px rgba(0,0,0,0.85)' : '0 0 30px rgba(0,0,0,0.15)')
            : 'none',
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          flexShrink: 0,
        }}
      >
        {/* Workspace Brand Header */}
        <div
          style={{
            padding: '18px 16px 14px 16px',
            borderBottom: `1px solid ${colors.borderLight}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div
            onClick={onOpenEditProfile}
            style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: onOpenEditProfile ? 'pointer' : 'default' }}
            title={onOpenEditProfile ? 'Edit Profile & Settings' : undefined}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '9px',
                background: `linear-gradient(135deg, ${colors.accentFrom}, ${colors.accentTo})`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff',
                boxShadow: `0 4px 12px ${colors.accentLight}`,
                flexShrink: 0,
              }}
            >
              <Layers size={17} />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span
                  style={{
                    fontSize: '14.5px',
                    fontWeight: '700',
                    color: colors.text,
                    fontFamily: 'var(--font-heading)',
                    letterSpacing: '-0.02em',
                  }}
                >
                  LinkCollect
                </span>
                <span
                  style={{
                    fontSize: '9.5px',
                    fontWeight: '700',
                    padding: '2px 5px',
                    borderRadius: '4px',
                    backgroundColor: colors.accentLight,
                    color: colors.accent,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  PRO
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '11px', color: colors.textTertiary }}>
                @{user?.username || 'workspace'}
              </p>
            </div>
          </div>

          <button
            onClick={onToggleSidebar}
            style={{
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              color: colors.textTertiary,
              padding: '6px',
              borderRadius: '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title="Close Sidebar"
          >
            {isMobile ? <X size={18} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        {/* Scrollable Navigation Body */}
        <div
          ref={navScrollRef}
          onScroll={updateStickyState}
          data-sidebar-scroll="true"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '0 10px 14px 10px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px',
          }}
        >
          {/* Quick Views */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '14px' }}>
            <span
              style={{
                fontSize: '11px',
                fontWeight: '600',
                color: colors.textTertiary,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                padding: '0 6px 2px 6px',
              }}
            >
              Quick Views
            </span>

            {renderQuickViewCard(primaryQuickView, true)}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '8px',
              }}
            >
              {bentoQuickViews.map((item) => renderQuickViewCard(item, false))}
            </div>

            {renderQuickViewCard(trashQuickView, true)}
            {renderQuickViewCard(insightsQuickView, true)}
          </div>

          {/* Collections & Tags Segmented Switcher */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <div
              ref={stickySentinelRef}
              aria-hidden="true"
              style={{
                height: 0,
                marginBottom: '-4px',
                pointerEvents: 'none',
              }}
            />
            <div
              data-sticky-header={isHeaderSticky ? 'true' : 'false'}
              style={{
                position: 'sticky',
                top: 0,
                zIndex: 10,
                backgroundColor: isDark ? colors.sidebarBg : '#ffffff',
                padding: '6px 0',
                borderBottom: isHeaderSticky ? `1px solid ${colors.borderLight}` : '1px solid transparent',
                boxShadow: isHeaderSticky
                  ? (isDark ? '0 6px 14px rgba(0, 0, 0, 0.35)' : '0 4px 10px rgba(15, 23, 42, 0.06)')
                  : 'none',
                transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
              }}
            >
              <div
                role="tablist"
                aria-label="Browse Collections and Tags"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '3px',
                  padding: '3px',
                  borderRadius: '11px',
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#f1f5f9',
                  border: `1px solid ${colors.border}`,
                }}
              >
              {[
                { id: 'collections', label: 'Collections', count: collections.length },
                { id: 'tags', label: 'Tags', count: allTags ? allTags.length : 0 },
              ].map((tab) => {
                const isTabActive = activeBrowseTab === tab.id;
                const isTabHovered = hoveredBrowseTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isTabActive}
                    onClick={() => setActiveBrowseTab(tab.id)}
                    onMouseEnter={() => setHoveredBrowseTab(tab.id)}
                    onMouseLeave={() => setHoveredBrowseTab((prev) => (prev === tab.id ? null : prev))}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      padding: '6px 8px',
                      borderRadius: '8px',
                      border: `1px solid ${isTabActive ? (isDark ? 'rgba(255, 255, 255, 0.08)' : colors.border) : 'transparent'}`,
                      backgroundColor: isTabActive
                        ? (isDark ? colors.bgTertiary : '#ffffff')
                        : (isTabHovered ? (isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.55)') : 'transparent'),
                      boxShadow: isTabActive
                        ? (isDark ? '0 1px 4px rgba(0, 0, 0, 0.35)' : colors.shadowSm)
                        : 'none',
                      cursor: 'pointer',
                      fontSize: '12px',
                      fontWeight: isTabActive ? '600' : '500',
                      color: isTabActive ? colors.text : (isTabHovered ? colors.text : colors.textSecondary),
                      transition: 'all 0.16s ease',
                      minWidth: 0,
                      outline: 'none',
                    }}
                  >
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {tab.label}
                    </span>
                    <span
                      style={{
                        fontSize: '11.5px',
                        fontWeight: '600',
                        color: isTabActive ? colors.accent : colors.textTertiary,
                        flexShrink: 0,
                      }}
                    >
                      {Number(tab.count || 0).toLocaleString()}
                    </span>
                  </button>
                );
              })}
              </div>
            </div>

            {activeBrowseTab === 'collections' ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0 6px 4px 6px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '10.5px',
                      fontWeight: '600',
                      color: colors.textTertiary,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    Your Collections
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    {onOpenAllCollections && (
                      <button
                        type="button"
                        data-testid="sidebar-manage-collections-btn"
                        onClick={() => handleItemSelect(onOpenAllCollections)}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          padding: '3px 6px',
                          color: activeView === 'collections' ? colors.accent : colors.textTertiary,
                          display: 'inline-flex',
                          alignItems: 'center',
                          borderRadius: '5px',
                          fontSize: '11px',
                          fontWeight: '600',
                          transition: 'all 0.15s ease',
                        }}
                        title="Manage All Collections"
                      >
                        Manage
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleItemSelect(onOpenAddCollection)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: '3px 5px',
                        color: colors.textTertiary,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '3px',
                        borderRadius: '5px',
                        fontSize: '11px',
                        fontWeight: '600',
                        transition: 'all 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.color = colors.accent;
                        e.currentTarget.style.backgroundColor = colors.accentLight;
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.color = colors.textTertiary;
                        e.currentTarget.style.backgroundColor = 'transparent';
                      }}
                      title="Add New Collection"
                    >
                      <Plus size={13} />
                      <span>New</span>
                    </button>
                  </div>
                </div>

                {isLoading && collections.length === 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', padding: '4px 6px' }}>
                    <div
                      className="animate-pulse"
                      style={{
                        height: '28px',
                        borderRadius: '6px',
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#e2e8f0',
                      }}
                    />
                    <div
                      className="animate-pulse"
                      style={{
                        height: '28px',
                        borderRadius: '6px',
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#e2e8f0',
                      }}
                    />
                  </div>
                ) : collections.length === 0 ? (
                  <div
                    style={{
                      padding: '14px 10px',
                      textAlign: 'center',
                      fontSize: '12px',
                      color: colors.textTertiary,
                    }}
                  >
                    No collections yet
                  </div>
                ) : (
                  orderedCollections.map(({ collection, origIndex, depth, parentName }) => {
                    const isSelected = activeView === 'collection' && activeCollectionId === origIndex;
                    const nameKey = (collection.collectionName || '').trim().toLowerCase();
                    const count = (collection.id ? collectionCounts[`id_${collection.id}`] : undefined)
                      ?? collectionCounts[nameKey]
                      ?? collection.totalLinks
                      ?? (collection.links?.length || 0);
                    const leftPad = 10 + Math.min(depth, 3) * 14;
                    return (
                      <button
                        key={collection.id || origIndex}
                        data-collection-drop-id={collection.id || origIndex}
                        data-depth={depth}
                        onClick={() => handleItemSelect(() => onSelectCollection(origIndex))}
                        onDragOver={(e) => {
                          if (!onDropLinkToCollection || !collection.id) return;
                          if (e.dataTransfer.types.includes('application/x-linkcollect-link')) {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverColIndex !== origIndex) setDragOverColIndex(origIndex);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragOverColIndex === origIndex) setDragOverColIndex(null);
                        }}
                        onDrop={(e) => {
                          if (!onDropLinkToCollection || !collection.id) return;
                          const raw = e.dataTransfer.getData('application/x-linkcollect-link');
                          setDragOverColIndex(null);
                          if (!raw) return;
                          e.preventDefault();
                          try {
                            const parsed = JSON.parse(raw);
                            onDropLinkToCollection(parsed, collection);
                          } catch {
                            // Ignore malformed drag payload
                          }
                        }}
                        title={depth > 0 && parentName ? `Sub-collection of ${parentName}` : collection.collectionName}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: `8px 10px 8px ${leftPad}px`,
                          borderRadius: '8px',
                          border: dragOverColIndex === origIndex
                            ? `1.5px dashed ${colors.accent}`
                            : '1.5px solid transparent',
                          backgroundColor: dragOverColIndex === origIndex
                            ? colors.accentLight
                            : isSelected
                            ? (isDark ? 'rgba(99, 102, 241, 0.14)' : 'rgba(79, 70, 229, 0.08)')
                            : 'transparent',
                          color: isSelected ? colors.accent : colors.textSecondary,
                          cursor: 'pointer',
                          fontSize: '13px',
                          fontWeight: isSelected ? '600' : '500',
                          transition: 'all 0.15s ease',
                          textAlign: 'left',
                          width: '100%',
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.backgroundColor = isDark ? '#1a1a22' : '#f1f5f9';
                            e.currentTarget.style.color = colors.text;
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) {
                            e.currentTarget.style.backgroundColor = 'transparent';
                            e.currentTarget.style.color = colors.textSecondary;
                          }
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: depth > 0 ? '6px' : '10px',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {depth > 0 && (
                            <CornerDownRight
                              size={12}
                              style={{
                                color: isSelected ? colors.accent : colors.textTertiary,
                                flexShrink: 0,
                                opacity: 0.75,
                              }}
                            />
                          )}
                          <Folder
                            size={depth > 0 ? 14 : 15}
                            style={{
                              color: isSelected ? colors.accent : colors.textTertiary,
                              flexShrink: 0,
                            }}
                          />
                          <div style={{ display: 'flex', alignItems: 'center', gap: '5px', overflow: 'hidden' }}>
                            <span
                              style={{
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {collection.collectionName}
                            </span>
                            {collection.isPublic && (
                              <Globe size={11} color="#10b981" title="Public (visible to friends)" style={{ flexShrink: 0 }} />
                            )}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                          {onShareCollection && collection.id && collection.isPublic && collection.shareSlug && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onShareCollection(collection);
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: colors.textTertiary,
                                cursor: 'pointer',
                                padding: '3px',
                                borderRadius: '4px',
                                display: 'flex',
                                alignItems: 'center'
                              }}
                              onMouseEnter={(e) => (e.currentTarget.style.color = colors.accent)}
                              onMouseLeave={(e) => (e.currentTarget.style.color = colors.textTertiary)}
                              title={`Share "${collection.collectionName}" publicly`}
                            >
                              <Share2 size={12} />
                            </button>
                          )}
                          <span
                            style={{
                              fontSize: '11px',
                              padding: '2px 6px',
                              borderRadius: '10px',
                              backgroundColor: isSelected
                                ? (isDark ? 'rgba(99, 102, 241, 0.25)' : 'rgba(79, 70, 229, 0.15)')
                                : (isDark ? '#1f1f26' : '#f1f5f9'),
                              color: isSelected ? colors.accent : colors.textTertiary,
                              fontWeight: '600',
                              flexShrink: 0,
                            }}
                          >
                            {count}
                          </span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0 6px 2px 6px',
                  }}
                >
                  <span
                    style={{
                      fontSize: '10.5px',
                      fontWeight: '600',
                      color: colors.textTertiary,
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    Your Tags
                  </span>
                  {onOpenAllTags && (
                    <button
                      type="button"
                      data-testid="sidebar-manage-tags-btn"
                      onClick={() => handleItemSelect(onOpenAllTags)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: '3px 6px',
                        color: activeView === 'tags' ? colors.accent : colors.textTertiary,
                        display: 'inline-flex',
                        alignItems: 'center',
                        borderRadius: '5px',
                        fontSize: '11px',
                        fontWeight: '600',
                        transition: 'all 0.15s ease',
                      }}
                      title="Open Tag Decks & Manage Tags"
                    >
                      Manage
                    </button>
                  )}
                </div>
                {selectedTag && (
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0 6px',
                    }}
                  >
                    <span style={{ fontSize: '10.5px', fontWeight: '600', color: colors.accent }}>
                      Filtered by #{selectedTag}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleItemSelect(() => onSelectTag(null))}
                      style={{
                        background: 'none',
                        border: 'none',
                        padding: 0,
                        fontSize: '11px',
                        color: colors.textTertiary,
                        cursor: 'pointer',
                        textDecoration: 'underline',
                      }}
                    >
                      Clear
                    </button>
                  </div>
                )}

                {allTags && allTags.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', padding: '0 2px' }}>
                    {allTags.map((tag) => {
                      const isTagSelected = selectedTag === tag;
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => handleItemSelect(() => onSelectTag(isTagSelected ? null : tag))}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '4px 9px',
                            borderRadius: '7px',
                            border: `1px solid ${isTagSelected ? colors.accent : colors.border}`,
                            backgroundColor: isTagSelected
                              ? colors.accentLight
                              : (isDark ? colors.cardBg : '#ffffff'),
                            color: isTagSelected ? colors.accent : colors.textSecondary,
                            fontSize: '11.5px',
                            cursor: 'pointer',
                            fontWeight: isTagSelected ? '600' : '500',
                            transition: 'all 0.15s ease',
                          }}
                        >
                          <Tag size={10} />
                          <span>#{tag}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '14px 10px',
                      textAlign: 'center',
                      fontSize: '12px',
                      color: colors.textTertiary,
                    }}
                  >
                    No tags yet
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Dynamic View All Button (shared across Collections & Tags while header is sticky) */}
        {isHeaderSticky && (
          <div
            data-testid="sidebar-view-all-container"
            style={{
              padding: '8px 14px',
              borderTop: `1px solid ${colors.borderLight}`,
              backgroundColor: isDark ? 'rgba(0, 0, 0, 0.2)' : 'rgba(0, 0, 0, 0.02)',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              data-testid="sidebar-view-all-btn"
              data-active-tab={activeBrowseTab}
              onClick={() =>
                handleItemSelect(() =>
                  activeBrowseTab === 'tags' ? onOpenAllTags?.() : onOpenAllCollections?.()
                )
              }
              title={activeBrowseTab === 'tags' ? 'View All Tags' : 'View All Collections'}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                padding: '8px 12px',
                borderRadius: '10px',
                border: isViewAllActive
                  ? `1.5px solid ${colors.accent}`
                  : `1px solid ${isDark ? '#262633' : colors.border}`,
                backgroundColor: isViewAllActive
                  ? (isDark ? 'rgba(99, 102, 241, 0.18)' : colors.accentLight)
                  : (isDark ? '#16161f' : '#ffffff'),
                color: isViewAllActive ? (isDark ? '#e0e7ff' : colors.accent) : colors.text,
                fontSize: '12px',
                fontWeight: '600',
                cursor: 'pointer',
                outline: 'none',
                transition: 'all 0.16s ease',
              }}
              onMouseEnter={(e) => {
                if (!isViewAllActive) {
                  e.currentTarget.style.backgroundColor = isDark ? '#1f1f2b' : colors.accentLight;
                  e.currentTarget.style.borderColor = colors.accent;
                  e.currentTarget.style.color = isDark ? '#e0e7ff' : colors.accent;
                }
              }}
              onMouseLeave={(e) => {
                if (!isViewAllActive) {
                  e.currentTarget.style.backgroundColor = isDark ? '#16161f' : '#ffffff';
                  e.currentTarget.style.borderColor = isDark ? '#262633' : colors.border;
                  e.currentTarget.style.color = colors.text;
                }
              }}
            >
              <span>View All</span>
              <ChevronRight size={14} />
            </button>
          </div>
        )}

        {/* Bottom 3-Button Quick-Access Layout (Profile, Social, Chat) */}
        <div
          style={{
            padding: '12px 14px',
            borderTop: `1px solid ${colors.borderLight}`,
            backgroundColor: isDark ? 'rgba(0, 0, 0, 0.2)' : 'rgba(0, 0, 0, 0.02)',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '8px',
            }}
          >
            {/* 1. Profile Button */}
            <button
              type="button"
              onClick={() => handleItemSelect(onOpenEditProfile)}
              title="Profile & Settings"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '9px 4px 7px 4px',
                borderRadius: '12px',
                border: isProfileActive
                  ? `1.5px solid ${colors.accent}`
                  : `1px solid ${isDark ? '#262633' : '#e2e8f0'}`,
                backgroundColor: isProfileActive
                  ? (isDark ? 'rgba(99, 102, 241, 0.18)' : 'rgba(79, 70, 229, 0.12)')
                  : (isDark ? '#16161f' : '#ffffff'),
                color: isProfileActive ? (isDark ? '#a5b4fc' : colors.accent) : colors.textSecondary,
                cursor: 'pointer',
                position: 'relative',
                outline: 'none',
                boxShadow: isProfileActive
                  ? (isDark ? '0 0 12px rgba(99, 102, 241, 0.25)' : '0 2px 8px rgba(79, 70, 229, 0.15)')
                  : 'none',
                transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              onMouseEnter={(e) => {
                if (!isProfileActive) {
                  e.currentTarget.style.backgroundColor = isDark ? '#1f1f2b' : '#f8fafc';
                  e.currentTarget.style.borderColor = isDark ? '#3d3d52' : '#cbd5e1';
                  e.currentTarget.style.color = colors.text;
                }
              }}
              onMouseLeave={(e) => {
                if (!isProfileActive) {
                  e.currentTarget.style.backgroundColor = isDark ? '#16161f' : '#ffffff';
                  e.currentTarget.style.borderColor = isDark ? '#262633' : '#e2e8f0';
                  e.currentTarget.style.color = colors.textSecondary;
                }
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: '24px',
                  height: '24px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '4px',
                  flexShrink: 0,
                }}
              >
                {user?.avatarUrl && !avatarFailed ? (
                  <img
                    src={user.avatarUrl}
                    alt={user?.name || user?.username || 'Profile'}
                    onError={() => setFailedAvatarUrl(user?.avatarUrl || null)}
                    style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '50%',
                      objectFit: 'cover',
                      display: 'block',
                      border: isProfileActive
                        ? `1.5px solid ${colors.accent}`
                        : `1px solid ${isDark ? '#3b3b4d' : '#cbd5e1'}`,
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '24px',
                      height: '24px',
                      borderRadius: '50%',
                      background: `linear-gradient(135deg, ${colors.accentFrom || '#6366f1'}, ${colors.accentTo || '#8b5cf6'})`,
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '11px',
                      fontWeight: '700',
                      border: isProfileActive ? `1.5px solid ${colors.accent}` : 'none',
                    }}
                  >
                    {(user?.name || user?.username || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
              </div>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: isProfileActive ? '600' : '500',
                  color: isProfileActive ? (isDark ? '#e0e7ff' : colors.accent) : colors.textSecondary,
                  letterSpacing: '-0.01em',
                  lineHeight: '1.2',
                }}
              >
                Profile
              </span>
            </button>

            {/* 2. Social Button */}
            <button
              type="button"
              onClick={() => handleItemSelect(onOpenFriendsModal)}
              title="Friends & Social Network"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '9px 4px 7px 4px',
                borderRadius: '12px',
                border: `1px solid ${isDark ? '#262633' : '#e2e8f0'}`,
                backgroundColor: isDark ? '#16161f' : '#ffffff',
                color: colors.textSecondary,
                cursor: 'pointer',
                position: 'relative',
                outline: 'none',
                transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = isDark ? '#1f1f2b' : '#f8fafc';
                e.currentTarget.style.borderColor = isDark ? '#3d3d52' : '#cbd5e1';
                e.currentTarget.style.color = colors.text;
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = isDark ? '#16161f' : '#ffffff';
                e.currentTarget.style.borderColor = isDark ? '#262633' : '#e2e8f0';
                e.currentTarget.style.color = colors.textSecondary;
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: '24px',
                  height: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '4px',
                  flexShrink: 0,
                }}
              >
                <Users size={17} />
                {pendingRequestsCount > 0 ? (
                  <span
                    style={{
                      position: 'absolute',
                      top: '-4px',
                      right: '-6px',
                      minWidth: '15px',
                      height: '15px',
                      padding: '0 3px',
                      borderRadius: '8px',
                      backgroundColor: '#f43f5e',
                      color: '#ffffff',
                      fontSize: '9.5px',
                      fontWeight: '700',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      boxShadow: '0 2px 6px rgba(244, 63, 94, 0.4)',
                    }}
                  >
                    {pendingRequestsCount}
                  </span>
                ) : (
                  <span
                    style={{
                      position: 'absolute',
                      top: '0px',
                      right: '-2px',
                      width: '7px',
                      height: '7px',
                      borderRadius: '50%',
                      backgroundColor: '#a855f7',
                      boxShadow: '0 0 6px #a855f7',
                    }}
                  />
                )}
              </div>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: '500',
                  color: colors.textSecondary,
                  letterSpacing: '-0.01em',
                  lineHeight: '1.2',
                }}
              >
                Social
              </span>
            </button>

            {/* 3. Chat Button */}
            <button
              type="button"
              onClick={() => handleItemSelect(onOpenChat)}
              title="Friend Chat & Real-Time Messaging"
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '9px 4px 7px 4px',
                borderRadius: '12px',
                border: isChatActive
                  ? `1.5px solid ${colors.accent}`
                  : `1px solid ${isDark ? '#262633' : '#e2e8f0'}`,
                backgroundColor: isChatActive
                  ? (isDark ? 'rgba(99, 102, 241, 0.18)' : 'rgba(79, 70, 229, 0.12)')
                  : (isDark ? '#16161f' : '#ffffff'),
                color: isChatActive ? (isDark ? '#a5b4fc' : colors.accent) : colors.textSecondary,
                cursor: 'pointer',
                position: 'relative',
                outline: 'none',
                boxShadow: isChatActive
                  ? (isDark ? '0 0 12px rgba(99, 102, 241, 0.25)' : '0 2px 8px rgba(79, 70, 229, 0.15)')
                  : 'none',
                transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              onMouseEnter={(e) => {
                if (!isChatActive) {
                  e.currentTarget.style.backgroundColor = isDark ? '#1f1f2b' : '#f8fafc';
                  e.currentTarget.style.borderColor = isDark ? '#3d3d52' : '#cbd5e1';
                  e.currentTarget.style.color = colors.text;
                }
              }}
              onMouseLeave={(e) => {
                if (!isChatActive) {
                  e.currentTarget.style.backgroundColor = isDark ? '#16161f' : '#ffffff';
                  e.currentTarget.style.borderColor = isDark ? '#262633' : '#e2e8f0';
                  e.currentTarget.style.color = colors.textSecondary;
                }
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: '24px',
                  height: '24px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '4px',
                  flexShrink: 0,
                }}
              >
                <MessageSquare size={17} />
                {unreadChatCount > 0 && (
                  <span
                    data-testid="sidebar-chat-unread"
                    style={{
                      position: 'absolute',
                      top: '-6px',
                      right: '-8px',
                      backgroundColor: '#ef4444',
                      color: '#ffffff',
                      fontSize: '9.5px',
                      fontWeight: '700',
                      minWidth: '16px',
                      height: '16px',
                      borderRadius: '8px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '0 4px',
                      boxShadow: '0 2px 4px rgba(0, 0, 0, 0.35)',
                    }}
                  >
                    {unreadChatCount > 99 ? '99+' : unreadChatCount}
                  </span>
                )}
              </div>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: isChatActive ? '600' : '500',
                  color: isChatActive ? (isDark ? '#e0e7ff' : colors.accent) : colors.textSecondary,
                  letterSpacing: '-0.01em',
                  lineHeight: '1.2',
                }}
              >
                Chat
              </span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
