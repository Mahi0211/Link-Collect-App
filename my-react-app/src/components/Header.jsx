import React, { useState, useEffect } from 'react';
import {
  Menu,
  Search,
  Plus,
  LayoutGrid,
  List,
  Columns3,
  Sun,
  Moon,
  LogOut,
  SlidersHorizontal,
  X,
  Command,
  User as UserIcon,
  Check,
  Layers,
  ArrowUpDown,
  Sparkles,
  Upload,
  BookmarkPlus,
  UserCog,
  Bot
} from 'lucide-react';
import { themes } from '../utils/themes';

export const Header = ({
  searchQuery,
  onSearchChange,
  onOpenCommandPalette,
  viewMode,
  onChangeViewMode,
  sortOption,
  onChangeSortOption,
  theme,
  onToggleTheme,
  onOpenAddModal,
  onToggleSidebar,
  isSidebarOpen,
  user,
  onLogout,
  onOpenSurpriseMe,
  onOpenAssistant,
  onOpenImportExport,
  onOpenBookmarklet,
  onOpenEditProfile
}) => {
  const colors = themes[theme] || themes.dark;
  const isDark = theme === 'dark';

  const [showUserDropdown, setShowUserDropdown] = useState(false);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  // Responsive mobile detector
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return (
    <>
      <header
        className="lg-surface"
        style={{
          position: 'sticky',
          top: isMobile ? 0 : '0px',
          zIndex: 35,
          width: '100%',
          boxSizing: 'border-box',
          borderRadius: isMobile ? '0 0 22px 22px' : '9999px',
          marginBottom: isMobile ? '0' : '6px',
          flexShrink: 0,
        }}
      >
        {/* Main Bar */}
        <div
          style={{
            height: isMobile ? '56px' : '60px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: isMobile ? '0 12px' : '0 14px 0 12px',
            gap: isMobile ? '8px' : '12px',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          {/* Left: Sidebar Toggle + Brand */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
            <button
              onClick={onToggleSidebar}
              className="lg-icon-btn"
              style={{
                color: colors.textSecondary,
                width: '36px',
                height: '36px',
                borderRadius: '9999px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              title={isSidebarOpen ? 'Hide Sidebar' : 'Show Sidebar'}
            >
              <Menu size={17} />
            </button>

            {isMobile && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <div
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '9999px',
                    background: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)',
                    border: `1px solid ${colors.border}`,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: colors.accent,
                  }}
                >
                  <Layers size={14} />
                </div>
                <span
                  style={{
                    fontSize: '14.5px',
                    fontWeight: '700',
                    fontFamily: 'var(--font-heading)',
                    color: colors.text,
                    letterSpacing: '-0.02em',
                  }}
                >
                  LinkCollect
                </span>
              </div>
            )}
          </div>

          {/* Desktop Center: Pill Glass Omnibar */}
          {!isMobile && (
            <div
              style={{
                flex: 1,
                maxWidth: '480px',
                position: 'relative',
              }}
            >
              <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                <Search
                  size={15}
                  style={{
                    position: 'absolute',
                    left: '15px',
                    color: colors.textTertiary,
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="text"
                  placeholder="Search links, tags, domains, notes..."
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  className="lg-input"
                  style={{
                    width: '100%',
                    padding: '8.5px 68px 8.5px 40px',
                    borderRadius: '9999px',
                    color: colors.text,
                    fontSize: '13.5px',
                    outline: 'none',
                  }}
                />

                <div
                  style={{
                    position: 'absolute',
                    right: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  {searchQuery ? (
                    <button
                      onClick={() => onSearchChange('')}
                      style={{
                        background: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.08)',
                        border: 'none',
                        borderRadius: '9999px',
                        color: colors.textSecondary,
                        cursor: 'pointer',
                        width: '20px',
                        height: '20px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title="Clear search"
                    >
                      <X size={12} />
                    </button>
                  ) : (
                    <button
                      onClick={onOpenCommandPalette}
                      style={{
                        background: isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(15, 23, 42, 0.06)',
                        border: `1px solid ${colors.borderLight}`,
                        borderRadius: '9999px',
                        padding: '2.5px 8px',
                        fontSize: '10.5px',
                        fontWeight: '600',
                        color: colors.textTertiary,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '2px',
                      }}
                      title="Open Command Palette (Ctrl + K)"
                    >
                      <Command size={10} />
                      <span>K</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Right Action Cluster */}
          <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? '6px' : '8px', flexShrink: 0 }}>
            {/* Desktop View Mode Segmented Pill */}
            {!isMobile && (
              <div
                className="lg-input"
                style={{
                  display: 'flex',
                  padding: '3px',
                  borderRadius: '9999px',
                  gap: '2px',
                }}
              >
                {[
                  { id: 'grid', icon: LayoutGrid, label: 'Grid View' },
                  { id: 'list', icon: List, label: 'List View' },
                  { id: 'kanban', icon: Columns3, label: 'Kanban Board View' },
                ].map((item) => {
                  const active = viewMode === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => onChangeViewMode(item.id)}
                      className={active ? 'lg-pill-active' : undefined}
                      style={{
                        background: active ? undefined : 'transparent',
                        border: '1px solid transparent',
                        color: active ? (isDark ? '#4ADE80' : '#15803D') : colors.textTertiary,
                        padding: '5px 8.5px',
                        borderRadius: '9999px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        transition: 'all 0.18s ease',
                      }}
                      title={item.label}
                    >
                      {React.createElement(item.icon, { size: 14.5 })}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Desktop Sort Selector */}
            {!isMobile && (
              <select
                value={sortOption}
                onChange={(e) => onChangeSortOption(e.target.value)}
                className="lg-input"
                style={{
                  color: colors.textSecondary,
                  borderRadius: '9999px',
                  padding: '7px 12px',
                  fontSize: '12px',
                  fontWeight: '500',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                <option value="newest">Newest First</option>
                <option value="topRated">Top Rated ★</option>
                <option value="mostViewed">Most Viewed 👁</option>
                <option value="oldest">Oldest First</option>
                <option value="alphabetical">Title (A-Z)</option>
                <option value="domain">By Domain</option>
              </select>
            )}

            {/* + Add Link Glossy Chrome Pill Button */}
            <button
              onClick={onOpenAddModal}
              className="lg-btn-chrome"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                width: isMobile ? '34px' : undefined,
                height: isMobile ? '34px' : undefined,
                padding: isMobile ? 0 : '7.5px 15px',
                borderRadius: '9999px',
                fontSize: '12.5px',
                fontWeight: '600',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
              }}
              title="Add Link (N)"
            >
              <Plus size={15} strokeWidth={2.4} />
              {!isMobile && <span>New Link</span>}
            </button>

            {/* Surprise Me */}
            {onOpenSurpriseMe && (
              <button
                onClick={onOpenSurpriseMe}
                className="lg-icon-btn"
                style={{
                  color: isDark ? '#FFD60A' : '#CA8A04',
                  padding: isMobile ? '7px' : '7px 12px',
                  borderRadius: '9999px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '12px',
                  fontWeight: '600',
                }}
                title="Surprise Me • Pick What to Read Next"
              >
                <Sparkles size={14} />
                {!isMobile && <span>Surprise</span>}
              </button>
            )}

            {/* Personal Library AI Assistant */}
            {onOpenAssistant && (
              <button
                type="button"
                onClick={onOpenAssistant}
                className="lg-icon-btn"
                style={{
                  color: isDark ? '#4ADE80' : '#15803D',
                  padding: isMobile ? '7px' : '7px 12px',
                  borderRadius: '9999px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '12px',
                  fontWeight: '600',
                }}
                title="Open Library AI Assistant"
              >
                <Bot size={14} />
                {!isMobile && <span>Assistant</span>}
              </button>
            )}

            {/* Import / Export */}
            {onOpenImportExport && !isMobile && (
              <button
                onClick={onOpenImportExport}
                className="lg-icon-btn"
                style={{
                  color: colors.text,
                  width: '34px',
                  height: '34px',
                  borderRadius: '9999px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="Import & Export Bookmarks (HTML, CSV, JSON)"
              >
                <Upload size={14.5} />
              </button>
            )}

            {/* Theme Toggle */}
            <button
              onClick={onToggleTheme}
              className="lg-icon-btn"
              style={{
                color: colors.text,
                width: '34px',
                height: '34px',
                borderRadius: '9999px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            >
              {isDark ? <Sun size={14.5} /> : <Moon size={14.5} />}
            </button>

            {/* Profile Trigger */}
            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setShowUserDropdown(!showUserDropdown)}
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '9999px',
                  background: isDark
                    ? 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.08) 100%)'
                    : 'linear-gradient(180deg, #1E2128 0%, #090A0E 100%)',
                  border: `1px solid ${isDark ? 'rgba(255,255,255,0.32)' : 'rgba(255,255,255,0.22)'}`,
                  color: '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  fontWeight: '700',
                  fontSize: '12.5px',
                  boxShadow: isDark
                    ? 'inset 0 1px 0 rgba(255,255,255,0.38), 0 6px 16px -6px rgba(0,0,0,0.65)'
                    : '0 6px 14px -6px rgba(15,23,42,0.45)',
                  transition: 'transform 0.2s ease',
                }}
                title={user?.name || user?.username || 'Profile'}
              >
                {user?.username ? user.username.charAt(0).toUpperCase() : (user?.name ? user.name.charAt(0).toUpperCase() : 'U')}
              </button>

              {/* Profile Dropdown */}
              {showUserDropdown && (
                <div
                  className="lg-surface-elevated"
                  style={{
                    position: 'absolute',
                    right: 0,
                    top: '44px',
                    width: '220px',
                    borderRadius: '20px',
                    padding: '8px',
                    zIndex: 60,
                    animation: 'scaleUp 0.18s cubic-bezier(0.22, 1, 0.36, 1) forwards',
                  }}
                >
                  <div style={{ padding: '8px 10px', borderBottom: `1px solid ${colors.borderLight}`, marginBottom: '6px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div
                      style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '9999px',
                        background: isDark ? 'rgba(255,255,255,0.14)' : '#0B0D12',
                        border: `1px solid ${colors.border}`,
                        color: isDark ? '#4ADE80' : '#FFFFFF',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: '700',
                        fontSize: '12px',
                        flexShrink: 0,
                      }}
                    >
                      {user?.username ? user.username.charAt(0).toUpperCase() : (user?.name ? user.name.charAt(0).toUpperCase() : 'U')}
                    </div>
                    <div style={{ overflow: 'hidden' }}>
                      <p style={{ margin: 0, fontSize: '13px', fontWeight: '600', color: colors.text, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                        {user?.name || user?.username || 'LinkCollect User'}
                      </p>
                      <p style={{ margin: 0, fontSize: '11px', color: colors.textTertiary, whiteSpace: 'nowrap', textOverflow: 'ellipsis', overflow: 'hidden' }}>
                        @{user?.username || 'member'}
                      </p>
                    </div>
                  </div>

                  {onOpenEditProfile && (
                    <button
                      onClick={() => {
                        setShowUserDropdown(false);
                        onOpenEditProfile();
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: 'none',
                        background: 'none',
                        color: colors.text,
                        cursor: 'pointer',
                        fontSize: '12px',
                        fontWeight: '500',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = isDark ? '#272730' : '#f1f5f9')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <UserCog size={14} style={{ color: colors.accent }} />
                      <span>Edit Profile</span>
                    </button>
                  )}

                  {onOpenBookmarklet && (
                    <button
                      onClick={() => {
                        setShowUserDropdown(false);
                        onOpenBookmarklet();
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: 'none',
                        background: 'none',
                        color: colors.text,
                        cursor: 'pointer',
                        fontSize: '12px',
                        fontWeight: '500',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = isDark ? '#272730' : '#f1f5f9')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <BookmarkPlus size={14} style={{ color: colors.accent }} />
                      <span>Browser Bookmarklet</span>
                    </button>
                  )}

                  {onOpenImportExport && (
                    <button
                      onClick={() => {
                        setShowUserDropdown(false);
                        onOpenImportExport();
                      }}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        border: 'none',
                        background: 'none',
                        color: colors.text,
                        cursor: 'pointer',
                        fontSize: '12px',
                        fontWeight: '500',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = isDark ? '#272730' : '#f1f5f9')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <Upload size={14} style={{ color: colors.accent }} />
                      <span>Import / Export</span>
                    </button>
                  )}

                  <div style={{ height: '1px', backgroundColor: colors.borderLight, margin: '4px 0' }} />

                  <button
                    onClick={() => {
                      setShowUserDropdown(false);
                      setShowLogoutConfirm(true);
                    }}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      border: 'none',
                      background: 'none',
                      color: colors.danger,
                      cursor: 'pointer',
                      fontSize: '12.5px',
                      fontWeight: '500',
                    }}
                  >
                    <LogOut size={14} />
                    <span>Log out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Expandable Sub-bar: Search & Filters (Zero Horizontal Overflow) */}
        {isMobile && (
          <div
            style={{
              padding: '8px 12px 10px 12px',
              borderTop: `1px solid ${colors.borderLight}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              width: '100%',
              boxSizing: 'border-box',
            }}
          >
            {/* Search Input on Mobile */}
            <div style={{ position: 'relative', width: '100%', display: 'flex', alignItems: 'center' }}>
              <Search size={15} style={{ position: 'absolute', left: '12px', color: colors.textTertiary }} />
              <input
                type="text"
                placeholder="Search links, tags, domains..."
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                className="lg-input"
                style={{
                  width: '100%',
                  padding: '8px 34px 8px 34px',
                  borderRadius: '9999px',
                  color: colors.text,
                  fontSize: '13px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {searchQuery && (
                <button
                  onClick={() => onSearchChange('')}
                  style={{
                    position: 'absolute',
                    right: '10px',
                    background: 'none',
                    border: 'none',
                    color: colors.textTertiary,
                    cursor: 'pointer',
                    padding: '2px',
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Mobile View Switcher & Sort Strip */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
              {/* View Mode Toggle Buttons */}
              <div
                className="lg-input"
                style={{
                  display: 'flex',
                  padding: '2.5px',
                  borderRadius: '9999px',
                  gap: '2px',
                }}
              >
                {[
                  { id: 'grid', icon: LayoutGrid, title: 'Grid View' },
                  { id: 'list', icon: List, title: 'List View' },
                  { id: 'kanban', icon: Columns3, title: 'Kanban Board View' },
                ].map((item) => {
                  const active = viewMode === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => onChangeViewMode(item.id)}
                      className={active ? 'lg-pill-active' : undefined}
                      style={{
                        background: active ? undefined : 'transparent',
                        border: '1px solid transparent',
                        color: active ? (isDark ? '#4ADE80' : '#15803D') : colors.textTertiary,
                        padding: '5px 8px',
                        borderRadius: '9999px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                      }}
                      title={item.title}
                    >
                      {React.createElement(item.icon, { size: 14 })}
                    </button>
                  );
                })}
              </div>

              {/* Mobile Sort Dropdown */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <select
                  value={sortOption}
                  onChange={(e) => onChangeSortOption(e.target.value)}
                  className="lg-input"
                  style={{
                    color: colors.textSecondary,
                    borderRadius: '9999px',
                    padding: '5px 10px',
                    fontSize: '11.5px',
                    fontWeight: '500',
                    outline: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <option value="newest">Newest</option>
                  <option value="topRated">Top Rated ★</option>
                  <option value="mostViewed">Most Viewed 👁</option>
                  <option value="oldest">Oldest</option>
                  <option value="alphabetical">A-Z</option>
                  <option value="domain">Domain</option>
                </select>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Styled Logout Modal */}
      {showLogoutConfirm && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '16px',
          }}
        >
          <div
            className="lg-surface-elevated"
            style={{
              borderRadius: '26px',
              padding: '26px',
              maxWidth: '370px',
              width: '100%',
              animation: 'scaleUp 0.2s cubic-bezier(0.22, 1, 0.36, 1) forwards',
            }}
          >
            <h3 style={{ margin: '0 0 8px 0', fontSize: '18px', fontWeight: '600', color: colors.text }}>
              Log out of LinkCollect?
            </h3>
            <p style={{ margin: '0 0 20px 0', fontSize: '13px', color: colors.textSecondary, lineHeight: '1.5' }}>
              Your session will end. You can log back in at any time with your credentials.
            </p>
            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowLogoutConfirm(false)}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: 'transparent',
                  color: colors.textSecondary,
                  fontSize: '13px',
                  fontWeight: '500',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowLogoutConfirm(false);
                  onLogout();
                }}
                style={{
                  padding: '8px 16px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: colors.danger,
                  color: '#ffffff',
                  fontSize: '13px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                Log Out
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
