import React, { useState, useEffect, useMemo, useRef, useCallback, lazy, Suspense } from 'react';
import {
  FolderPlus,
  Layers,
  Sparkles,
  Search,
  Filter,
  ArrowUpDown,
  Plus,
  BookOpen,
  Heart,
  Clock,
  Archive,
  ExternalLink,
  Tag,
  CheckCircle2,
  Folder,
  X,
  Globe,
  Lock,
  Users,
  User,
  Star,
  Share2,
  Activity,
  AlertTriangle,
  ArrowLeft,
  Loader2,
  Trash2,
  RotateCcw
} from 'lucide-react';
import { themes } from '../utils/themes';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { LinkCard } from './LinkCard';
import { KanbanView } from './KanbanView';
import { LinkDetailDrawer } from './LinkDetailDrawer';
import { AddLinkModal } from './AddLinkModal';
import { CommandPalette } from './CommandPalette';
import { Toast } from './Toast';
import { Pagination } from './Pagination';
import { ImportExportModal } from './ImportExportModal';
import { QrCodeModal } from './QrCodeModal';
import { SurpriseMeModal } from './SurpriseMeModal';
import { BookmarkletModal } from './BookmarkletModal';
import { BulkActionBar } from './BulkActionBar';
import { FilterPopover } from './FilterPopover';
import { FriendsModal } from './FriendsModal';
import { SaveToCollectionModal } from './SaveToCollectionModal';
import { LibraryAssistantModal } from './LibraryAssistantModal';
import { StarRating } from './StarRating';
import { INITIAL_FILTERS, countActiveFilters } from '../utils/filterUtils';
import {
  getDomainName,
  getPageTitle,
  detectMediaType,
  parseSmartSearchQuery,
  matchesSmartSearch,
  getSmartQuerySummaryPills,
  buildCollectionTreeList
} from '../utils/linkUtils';
import { api } from '../utils/api';
import { createChatHubConnection } from '../utils/chatHub';

const EditProfilePage = lazy(() => import('./EditProfilePage').then((m) => ({ default: m.EditProfilePage })));
const ChatComingSoonPage = lazy(() => import('./ChatComingSoonPage').then((m) => ({ default: m.ChatComingSoonPage })));
const CollectionsPage = lazy(() => import('./CollectionsPage').then((m) => ({ default: m.CollectionsPage })));
const TagsPage = lazy(() => import('./TagsPage').then((m) => ({ default: m.TagsPage })));
const InsightsPage = lazy(() => import('./InsightsPage').then((m) => ({ default: m.InsightsPage })));

export default function LinkCollectionsApp({ data, onLogout, theme: initialTheme, onThemeChange }) {
  // Theme state
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('linkapp-theme') || initialTheme || 'dark';
  });

  // Backend links & loading state
  const [dbLinks, setDbLinks] = useState(null);
  const [trashLinks, setTrashLinks] = useState([]);
  const [confirmEmptyTrash, setConfirmEmptyTrash] = useState(false);
  const [isLoadingApi, setIsLoadingApi] = useState(true);
  const toastTimerRef = useRef(null);

  // Collections state (initialized with local additions, never global sample data)
  const [collections, setCollections] = useState(() => {
    const saved = localStorage.getItem('linkapp-custom-collections');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        // fallback
      }
    }
    return [];
  });

  // Current logged in user info
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('linkapp-user');
      if (saved) return JSON.parse(saved);
    } catch {
      /* ignore malformed cached user */
    }
    return {
      username: data?.username || '',
      name: data?.name || '',
      email: data?.email || ''
    };
  });

  // Hydrate full user profile on mount
  useEffect(() => {
    api.getProfile()
      .then((profile) => {
        if (profile) {
          setCurrentUser((prev) => ({ ...prev, ...profile }));
        }
      })
      .catch(() => {});
  }, []);

  // Fetch collections and links from ASP.NET Core API on mount
  useEffect(() => {
    let isMounted = true;
    const loadApiData = async () => {
      setIsLoadingApi(true);
      try {
        const [apiCols, apiLinks, apiTrash, apiReqs, apiUnread] = await Promise.all([
          api.getCollections().catch(() => null),
          api.getLinks({ view: 'everything' }).catch(() => null),
          api.getTrashLinks().catch(() => null),
          api.getPendingFriendRequests().catch(() => null),
          api.getChatUnreadCount().catch(() => null),
        ]);

        if (isMounted) {
          if (apiCols && Array.isArray(apiCols)) {
            setCollections(apiCols);
          } else {
            setCollections([]);
          }
          if (apiLinks && Array.isArray(apiLinks)) {
            setDbLinks(apiLinks);
            const initialStatus = {};
            apiLinks.forEach((l) => {
              if (l?.id && l.isAlive !== null && l.isAlive !== undefined) {
                initialStatus[l.id] = {
                  linkId: l.id,
                  url: l.url,
                  statusCode: l.lastHttpStatus ?? (l.isAlive ? 200 : 0),
                  isAlive: l.isAlive,
                  responseTimeMs: 0,
                  statusText: l.isAlive
                    ? 'Active'
                    : (l.lastHttpStatus ? `HTTP ${l.lastHttpStatus}` : 'Unreachable'),
                };
              }
            });
            setLinkStatusMap(initialStatus);
          } else {
            setDbLinks([]);
          }
          if (apiTrash && Array.isArray(apiTrash)) {
            setTrashLinks(apiTrash);
          } else {
            setTrashLinks([]);
          }
          if (apiReqs && Array.isArray(apiReqs)) {
            setPendingRequestsCount(apiReqs.length);
          }
          if (apiUnread && typeof apiUnread.count === 'number') {
            setUnreadChatCount(apiUnread.count);
          }
        }
      } catch (err) {
        console.warn('API sync initial notice:', err.message);
        if (isMounted) {
          setDbLinks([]);
          setCollections([]);
        }
      } finally {
        if (isMounted) {
          setIsLoadingApi(false);
        }
      }
    };

    loadApiData();
    return () => { isMounted = false; };
  }, []);

  // Persist collections when changed
  const saveCollections = (newCols) => {
    setCollections(newCols);
    try {
      localStorage.setItem('linkapp-custom-collections', JSON.stringify(newCols));
    } catch {
      // ignore
    }
  };

  // View state: 'all' | 'favorites' | 'readLater' | 'archive' | 'collection'
  const [activeView, setActiveView] = useState('all');
  const [activeCollectionId, setActiveCollectionId] = useState(0);

  // View Mode: 'grid' | 'list' | 'kanban'
  const [viewMode, setViewMode] = useState(() => {
    return localStorage.getItem('linkapp-view-mode') || 'grid';
  });

  // Sorting: 'newest' | 'oldest' | 'alphabetical' | 'domain'
  const [sortOption, setSortOption] = useState('newest');

  // Screen responsiveness & Sidebar visibility
  const [isMobile, setIsMobile] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  const [isSidebarOpen, setIsSidebarOpen] = useState(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth >= 768;
    }
    return true;
  });

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Search & Filter state (debounce filtered query while keeping input responsive)
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState(null);

  useEffect(() => {
    if (!searchInput.trim()) {
      setSearchQuery('');
      return;
    }
    const timer = setTimeout(() => {
      setSearchQuery(searchInput);
    }, 180);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // New Filter Popover state
  const [filters, setFilters] = useState(INITIAL_FILTERS);

  const activeFilterCount = useMemo(() => {
    return countActiveFilters(filters, activeView === 'all');
  }, [filters, activeView]);

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setCurrentPage(1);
  };

  const removeFilterItem = (key, value) => {
    setFilters((prev) => {
      if (key === 'mediaType') {
        return { ...prev, mediaTypes: prev.mediaTypes.filter((t) => t !== value) };
      }
      if (key === 'collection') {
        return { ...prev, collectionIds: prev.collectionIds.filter((c) => c !== value) };
      }
      if (key === 'rating') {
        return { ...prev, rating: null };
      }
      if (key === 'dateAdded') {
        return { ...prev, dateAdded: 'all' };
      }
      if (key === 'unwatched') {
        return { ...prev, unwatchedOnly: false };
      }
      if (key === 'favorited') {
        return { ...prev, favoritedOnly: false };
      }
      return prev;
    });
    setCurrentPage(1);
  };

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(() => {
    return Number(localStorage.getItem('linkapp-items-per-page')) || 12;
  });
  const mainContentRef = useRef(null);
  const mainFrameRef = useRef(null);

  // Reset pagination on navigation or filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeView, activeCollectionId, searchQuery, selectedTag, sortOption, itemsPerPage]);

  // Reset filters when navigating between views or collections
  useEffect(() => {
    setFilters(INITIAL_FILTERS);
    setHealthFilter('all');
  }, [activeView, activeCollectionId]);

  const handlePageChange = (newPage) => {
    setCurrentPage(newPage);
    mainFrameRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    mainContentRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleItemsPerPageChange = (newSize) => {
    setItemsPerPage(newSize);
    setCurrentPage(1);
    localStorage.setItem('linkapp-items-per-page', String(newSize));
  };

  // Favorites, Read Later, and Archive stored in localStorage
  const [favorites, setFavorites] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('linkapp-favorites')) || [];
    } catch {
      return [];
    }
  });

  const [readLater, setReadLater] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('linkapp-readlater')) || [];
    } catch {
      return [];
    }
  });

  const [archive] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('linkapp-archive')) || [];
    } catch {
      return [];
    }
  });

  // Custom metadata (notes, custom tags, edited titles)
  const [linkMetadata, setLinkMetadata] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('linkapp-link-metadata')) || {};
    } catch {
      return {};
    }
  });

  // Modals & Drawers
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isAddCollectionModalOpen, setIsAddCollectionModalOpen] = useState(false);
  const [newCollectionName, setNewCollectionName] = useState('');
  const [newCollectionDesc, setNewCollectionDesc] = useState('');
  const [newCollectionParentId, setNewCollectionParentId] = useState('');
  const [isNewCollectionPublic, setIsNewCollectionPublic] = useState(false);
  const [drawerItem, setDrawerItem] = useState(null);
  const [toast, setToast] = useState(null);

  // Social & Friendship States
  const [isFriendsModalOpen, setIsFriendsModalOpen] = useState(false);
  const [pendingRequestsCount, setPendingRequestsCount] = useState(0);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [chatTargetFriend, setChatTargetFriend] = useState(null);
  const [chatSessionNonce, setChatSessionNonce] = useState(0);
  const [chatHubConnection, setChatHubConnection] = useState(null);
  const [hubStatus, setHubStatus] = useState('disconnected');
  const chatSubscribersRef = useRef(new Set());
  const activeViewRef = useRef(activeView);
  const currentUserRef = useRef(currentUser);

  const subscribeToChatEvents = useCallback((listener) => {
    chatSubscribersRef.current.add(listener);
    return () => {
      chatSubscribersRef.current.delete(listener);
    };
  }, []);

  useEffect(() => {
    activeViewRef.current = activeView;
  }, [activeView]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  useEffect(() => {
    if (!api.isAuthenticated()) return undefined;
    let isCancelled = false;

    const emitEvent = (evt) => {
      chatSubscribersRef.current.forEach((fn) => {
        try {
          fn(evt);
        } catch {
          // isolate subscriber failures
        }
      });
    };

    const conn = createChatHubConnection({
      onReceiveMessage: (msg) => {
        emitEvent({ type: 'message', payload: msg });
        if (msg && msg.senderId !== currentUserRef.current?.id && activeViewRef.current !== 'chat') {
          setUnreadChatCount((prev) => prev + 1);
          setToast({
            id: Date.now(),
            message: `New message from ${msg.senderName || msg.senderUsername || 'a friend'}`,
            type: 'info',
            actionLabel: null,
            onAction: null,
          });
        }
      },
      onMessagesRead: (payload) => {
        emitEvent({ type: 'read', payload });
        if (payload?.readerId === currentUserRef.current?.id) {
          api.getChatUnreadCount()
            .then((res) => {
              if (!isCancelled && typeof res?.count === 'number') {
                setUnreadChatCount(res.count);
              }
            })
            .catch(() => {});
        }
      },
      onUserTyping: (payload) => {
        emitEvent({ type: 'typing', payload });
      },
      onStateChange: (nextState) => {
        if (!isCancelled) setHubStatus(nextState);
      },
    });

    let retryTimer = null;
    let attempt = 0;

    const startConnection = () => {
      conn.start()
        .then(() => {
          if (!isCancelled) {
            setHubStatus('connected');
            setChatHubConnection(conn);
          } else {
            conn.stop().catch(() => {});
          }
        })
        .catch(() => {
          if (isCancelled) return;
          setHubStatus('disconnected');
          if (attempt < 5) {
            attempt += 1;
            retryTimer = setTimeout(startConnection, 3000 * attempt);
          }
        });
    };

    startConnection();

    return () => {
      isCancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      setChatHubConnection(null);
      conn.stop().catch(() => {});
    };
  }, []);
  const [selectedFriend, setSelectedFriend] = useState(null);
  const [friendPublicCollections, setFriendPublicCollections] = useState([]);
  const [activeFriendCol, setActiveFriendCol] = useState(null);
  const [friendLinks, setFriendLinks] = useState([]);
  const [friendCollectionRatings, setFriendCollectionRatings] = useState([]);
  const [collectionReviewDraft, setCollectionReviewDraft] = useState('');
  const [isSubmittingCollectionRating, setIsSubmittingCollectionRating] = useState(false);
  const [isLoadingFriendData, setIsLoadingFriendData] = useState(false);
  const [saveModalItem, setSaveModalItem] = useState(null);

  // Broken-Link Health Checker States
  const [linkStatusMap, setLinkStatusMap] = useState({});
  const [isCheckingLinks, setIsCheckingLinks] = useState(false);
  const [linkCheckProgress, setLinkCheckProgress] = useState({ checked: 0, total: 0 });
  const [healthFilter, setHealthFilter] = useState('all'); // 'all' | 'broken' | 'alive'

  // Extended Feature Modals & States
  const [bookmarkletPrefill, setBookmarkletPrefill] = useState({ url: '', title: '' });
  const [isImportExportOpen, setIsImportExportOpen] = useState(false);
  const [isSurpriseMeOpen, setIsSurpriseMeOpen] = useState(false);
  const [isAssistantOpen, setIsAssistantOpen] = useState(false);
  const [isBookmarkletOpen, setIsBookmarkletOpen] = useState(false);
  const [qrModalItem, setQrModalItem] = useState(null);
  const [selectedLinkIds, setSelectedLinkIds] = useState([]);
  const [isBulkExecuting, setIsBulkExecuting] = useState(false);

  // Bookmarklet and query-param handling: ?addUrl=...&addTitle=...
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const addUrl = params.get('addUrl');
      const addTitle = params.get('addTitle');
      if (addUrl) {
        setBookmarkletPrefill({ url: addUrl, title: addTitle || '' });
        setIsAddModalOpen(true);
      }
    }
  }, []);

  const colors = themes[theme] || themes.dark;
  const isDark = theme === 'dark';

  // Show Toast Helper (supports optional Undo action)
  const showToast = (message, type = 'success', actionOptions = null) => {
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    setToast({
      message,
      type,
      actionLabel: actionOptions?.actionLabel || null,
      onAction: actionOptions?.onAction || null,
    });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, actionOptions?.onAction ? 6000 : 3200);
  };

  // Sync theme
  const handleToggleTheme = () => {
    const nextTheme = theme === 'light' ? 'dark' : 'light';
    setTheme(nextTheme);
    localStorage.setItem('linkapp-theme', nextTheme);
    if (onThemeChange) onThemeChange(nextTheme);
  };

  const handleViewModeChange = (mode) => {
    setViewMode(mode);
    localStorage.setItem('linkapp-view-mode', mode);
  };

  // Keyboard Shortcuts (Ctrl+K for search, N for new link, Esc for cancel)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if (e.key === 'n' && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        e.preventDefault();
        setIsAddModalOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Share Collection Handler
  const handleShareCollection = (collection) => {
    if (!collection?.id) {
      showToast('This collection is only saved locally. Sync with account to share.', 'warning');
      return;
    }
    if (!collection.isPublic) {
      showToast(`"${collection.collectionName || collection.name}" is private. Set it to Public to share.`, 'warning');
      return;
    }
    if (!collection.shareSlug) {
      showToast('Share link unavailable. Refresh collections and try again.', 'warning');
      return;
    }
    const shareUrl = `${window.location.origin}/?share=${encodeURIComponent(collection.shareSlug)}`;
    navigator.clipboard?.writeText(shareUrl);
    showToast(`Public link for "${collection.collectionName || collection.name}" copied to clipboard!`, 'success');
  };

  // Bulk Actions Handler
  const handleBulkAction = async ({ action, targetCollectionId, tag }) => {
    if (!selectedLinkIds.length) return;
    const currentSelectedIds = [...selectedLinkIds];
    setIsBulkExecuting(true);
    try {
      // Optimistic updates for instant UI responsiveness
      if (action === 'makePublic') {
        setDbLinks((prev) => (prev || []).map((l) => currentSelectedIds.includes(l.id) ? { ...l, isPublic: true } : l));
      } else if (action === 'makePrivate') {
        setDbLinks((prev) => (prev || []).map((l) => currentSelectedIds.includes(l.id) ? { ...l, isPublic: false } : l));
      } else if (action === 'delete') {
        setDbLinks((prev) => (prev || []).filter((l) => !currentSelectedIds.includes(l.id)));
      } else if (action === 'archive') {
        setDbLinks((prev) => (prev || []).map((l) => currentSelectedIds.includes(l.id) ? { ...l, isArchived: true } : l));
      } else if (action === 'unarchive') {
        setDbLinks((prev) => (prev || []).map((l) => currentSelectedIds.includes(l.id) ? { ...l, isArchived: false } : l));
      } else if (action === 'favorite') {
        setDbLinks((prev) => (prev || []).map((l) => currentSelectedIds.includes(l.id) ? { ...l, isFavorite: true } : l));
      } else if (action === 'unfavorite') {
        setDbLinks((prev) => (prev || []).map((l) => currentSelectedIds.includes(l.id) ? { ...l, isFavorite: false } : l));
      } else if (action === 'readLater') {
        setDbLinks((prev) => (prev || []).map((l) => currentSelectedIds.includes(l.id) ? { ...l, isReadLater: true } : l));
      } else if (action === 'unreadLater') {
        setDbLinks((prev) => (prev || []).map((l) => currentSelectedIds.includes(l.id) ? { ...l, isReadLater: false } : l));
      } else if (action === 'removeTag' && tag) {
        const tagLower = tag.trim().toLowerCase();
        setDbLinks((prev) =>
          (prev || []).map((l) =>
            currentSelectedIds.includes(l.id)
              ? { ...l, customTags: (l.customTags || []).filter((t) => String(t).toLowerCase() !== tagLower) }
              : l
          )
        );
      }

      const res = await api.executeBulkAction({
        linkIds: currentSelectedIds,
        action,
        targetCollectionId,
        tag
      });

      // Reload fresh links from DB
      const freshLinks = await api.getLinks({ view: 'everything' });
      if (freshLinks && Array.isArray(freshLinks)) {
        setDbLinks(freshLinks);
      }

      // Refresh collections and trash when visibility, collection, or deletion state changed
      if (['makePublic', 'makePrivate', 'move', 'delete', 'archive', 'unarchive'].includes(action)) {
        const [refreshedCols, refreshedTrash] = await Promise.all([
          api.getCollections().catch(() => null),
          action === 'delete' ? api.getTrashLinks().catch(() => null) : Promise.resolve(null),
        ]);
        if (refreshedCols && Array.isArray(refreshedCols)) {
          setCollections(refreshedCols);
        }
        if (refreshedTrash && Array.isArray(refreshedTrash)) {
          setTrashLinks(refreshedTrash);
        }
      }

      const fallbackMsg = action === 'makePublic'
        ? `Successfully made ${currentSelectedIds.length} link(s) public.`
        : action === 'makePrivate'
        ? `Successfully made ${currentSelectedIds.length} link(s) private.`
        : 'Bulk operation completed!';

      if (action === 'delete') {
        showToast(res?.message || `Moved ${currentSelectedIds.length} link(s) to Trash.`, 'info', {
          actionLabel: 'Undo',
          onAction: () => handleRestoreLinksBatch(currentSelectedIds),
        });
      } else {
        showToast(res?.message || fallbackMsg, 'success');
      }
      setSelectedLinkIds([]);
    } catch (err) {
      showToast(err.message || 'Bulk operation failed.', 'error');
      // Revert / resync state on error
      const rollbackLinks = await api.getLinks({ view: 'everything' }).catch(() => null);
      if (rollbackLinks && Array.isArray(rollbackLinks)) {
        setDbLinks(rollbackLinks);
      }
    } finally {
      setIsBulkExecuting(false);
    }
  };

  const handleDropLinkToCollection = async (draggedLink, targetCollection) => {
    if (!draggedLink?.id || !targetCollection?.id) return;
    if ((draggedLink.collectionName || '').trim().toLowerCase() === (targetCollection.collectionName || '').trim().toLowerCase()) {
      return;
    }

    try {
      await api.executeBulkAction({
        linkIds: [draggedLink.id],
        action: 'move',
        targetCollectionId: targetCollection.id,
      });

      const [freshLinks, freshCols] = await Promise.all([
        api.getLinks({ view: 'everything' }).catch(() => null),
        api.getCollections().catch(() => null),
      ]);
      if (Array.isArray(freshLinks)) setDbLinks(freshLinks);
      if (Array.isArray(freshCols)) setCollections(freshCols);
      showToast(`Moved "${draggedLink.title || 'link'}" to "${targetCollection.collectionName}"`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to move link to collection', 'error');
    }
  };

  const handleKanbanDropToColumn = async (draggedLink, targetColumnId, targetColumnTitle) => {
    if (!draggedLink?.id) return;
    const existing = allLinks.find((l) => l.id === draggedLink.id);
    if (!existing) return;

    const patchByColumn = {
      favorites: existing.isFavorite ? null : { isFavorite: true },
      readLater: existing.isReadLater ? null : { isReadLater: true },
      watched: existing.watched ? null : { watched: true, watchCount: Math.max(1, existing.watchCount || 0) },
      rewatch: existing.rewatchWorthy ? null : { rewatchWorthy: true },
      topRated: (existing.rating || 0) >= 4 ? null : { rating: 4, rewatchWorthy: true },
      inbox: (existing.isFavorite || existing.isReadLater) ? { isFavorite: false, isReadLater: false } : null,
    };

    const payload = patchByColumn[targetColumnId];
    if (!payload) return;

    setDbLinks((prev) =>
      (prev || []).map((l) => (l.id === existing.id ? { ...l, ...payload } : l))
    );

    try {
      const updated = await api.updateLink(existing.id, payload);
      if (updated) {
        setDbLinks((prev) =>
          (prev || []).map((l) => (l.id === existing.id ? updated : l))
        );
      }
      showToast(`Moved "${draggedLink.title || 'bookmark'}" to ${targetColumnTitle}`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to update Kanban status', 'error');
      const freshLinks = await api.getLinks({ view: 'everything' }).catch(() => null);
      if (Array.isArray(freshLinks)) setDbLinks(freshLinks);
    }
  };

  // Sync favorites, readLater, archive, metadata to localStorage
  useEffect(() => {
    localStorage.setItem('linkapp-favorites', JSON.stringify(favorites));
  }, [favorites]);

  useEffect(() => {
    localStorage.setItem('linkapp-readlater', JSON.stringify(readLater));
  }, [readLater]);

  useEffect(() => {
    localStorage.setItem('linkapp-archive', JSON.stringify(archive));
  }, [archive]);

  useEffect(() => {
    localStorage.setItem('linkapp-link-metadata', JSON.stringify(linkMetadata));
  }, [linkMetadata]);

  // Aggregate all links with ratings, watched state, and reviews
  const allLinks = useMemo(() => {
    // 1. If backend links have been loaded (or empty array), use them directly
    if (dbLinks !== null) {
      return dbLinks.map((l, index) => ({
        id: l.id,
        link: l.url,
        url: l.url,
        collectionName: l.collectionName,
        collectionId: l.collectionId,
        title: l.title || getPageTitle(l.url),
        domain: l.domain || getDomainName(l.url),
        customTags: l.customTags || [],
        notes: l.notes || '',
        thumbnailUrl: l.thumbnailUrl ?? null,
        isPublic: Boolean(l.isPublic),
        isFavorite: Boolean(l.isFavorite),
        isReadLater: Boolean(l.isReadLater),
        isArchived: Boolean(l.isArchived),
        rating: l.rating || 0,
        review: l.review || '',
        watched: Boolean(l.watched || (l.watchCount && l.watchCount > 0)),
        watchCount: l.watchCount || 0,
        rewatchWorthy: Boolean(l.rewatchWorthy),
        summary: l.summary || '',
        keyTopics: Array.isArray(l.keyTopics) ? l.keyTopics : [],
        summarizedAt: l.summarizedAt || null,
        isAlive: l.isAlive ?? null,
        lastHttpStatus: l.lastHttpStatus ?? null,
        lastCheckedAt: l.lastCheckedAt || null,
        safetyStatus: l.safetyStatus || 'Safe',
        safetyNotes: l.safetyNotes || '',
        createdAt: l.createdAt,
        updatedAt: l.updatedAt,
        _origIndex: index,
      }));
    }

    // 2. While initial API is loading, return empty array to prevent data leakage
    if (isLoadingApi) {
      return [];
    }

    let origIdx = 0;
    return collections.flatMap((col) =>
      (col.links || []).map((link) => {
        origIdx++;
        const url = typeof link === 'string' ? link : link.url;
        const meta = linkMetadata[url] || {};
        return {
          link: url,
          url,
          collectionName: col.collectionName,
          title: meta.title || getPageTitle(url),
          domain: getDomainName(url),
          customTags: meta.customTags || [],
          notes: meta.notes || '',
          thumbnailUrl: meta.thumbnailUrl ?? null,
          isPublic: Boolean(meta.isPublic),
          isFavorite: favorites.includes(url),
          isReadLater: readLater.includes(url),
          isArchived: archive.includes(url),
          rating: meta.rating || 0,
          review: meta.review || '',
          watched: Boolean(meta.watched || (meta.watchCount && meta.watchCount > 0)),
          watchCount: meta.watchCount || 0,
          rewatchWorthy: Boolean(meta.rewatchWorthy),
          createdAt: meta.createdAt || null,
          _origIndex: origIdx,
        };
      })
    );
  }, [dbLinks, isLoadingApi, collections, linkMetadata, favorites, readLater, archive]);

  // Dynamic link count per collection based on current allLinks
  const collectionCounts = useMemo(() => {
    const map = {};
    allLinks.forEach((item) => {
      if (!item.isArchived) {
        if (item.collectionId) {
          map[`id_${item.collectionId}`] = (map[`id_${item.collectionId}`] || 0) + 1;
        }
        if (item.collectionName) {
          const key = item.collectionName.trim().toLowerCase();
          map[key] = (map[key] || 0) + 1;
        }
      }
    });
    return map;
  }, [allLinks]);

  // Derived counts for sidebar and quick filters (single source of truth from allLinks)
  const activeBookmarkCount = useMemo(() => allLinks.filter((item) => !item.isArchived).length, [allLinks]);
  const favoriteCount = useMemo(() => allLinks.filter((item) => item.isFavorite && !item.isArchived).length, [allLinks]);
  const readLaterCount = useMemo(() => allLinks.filter((item) => item.isReadLater && !item.isArchived).length, [allLinks]);
  const archiveCount = useMemo(() => allLinks.filter((item) => item.isArchived).length, [allLinks]);
  const topRatedCount = useMemo(() => allLinks.filter((item) => item.rating >= 4 && !item.isArchived).length, [allLinks]);
  const rewatchCount = useMemo(() => allLinks.filter((item) => item.rewatchWorthy && !item.isArchived).length, [allLinks]);
  const watchedCount = useMemo(() => allLinks.filter((item) => item.watched && !item.isArchived).length, [allLinks]);

  // Extract all unique tags
  const allTags = useMemo(() => {
    const tagSet = new Set();
    allLinks.forEach((item) => {
      (item.customTags || []).forEach((t) => tagSet.add(t));
    });
    return Array.from(tagSet).sort();
  }, [allLinks]);

  // Direct card rating handler
  const handleRate = async (url, newRating) => {
    const targetItem = allLinks.find((l) => l.url === url);
    if (targetItem?.id) {
      try {
        const updated = await api.rateLink(targetItem.id, newRating);
        if (updated) {
          setDbLinks((prev) =>
            (prev || []).map((l) => (l.id === targetItem.id ? updated : l))
          );
        }
      } catch (err) {
        console.warn('API rate notice:', err);
      }
    }

    setLinkMetadata((prev) => {
      const existing = prev[url] || {};
      const shouldRewatch = newRating >= 4 ? true : Boolean(existing.rewatchWorthy);
      return {
        ...prev,
        [url]: {
          ...existing,
          rating: newRating,
          rewatchWorthy: shouldRewatch,
        },
      };
    });
    if (newRating >= 4) {
      showToast(`Rated ${newRating}★ — Flagged as Rewatch Worthy! 🔥`, 'success');
    } else if (newRating > 0) {
      showToast(`Rated ${newRating}★ — Review unlocked!`, 'info');
    }
  };

  // Direct card watched toggle handler
  const handleToggleWatched = async (url) => {
    const targetItem = allLinks.find((l) => l.url === url);
    if (targetItem?.id) {
      try {
        const updated = await api.toggleWatched(targetItem.id);
        if (updated) {
          setDbLinks((prev) =>
            (prev || []).map((l) => (l.id === targetItem.id ? updated : l))
          );
        }
      } catch (err) {
        console.warn('API toggle watched notice:', err);
      }
    }

    setLinkMetadata((prev) => {
      const existing = prev[url] || {};
      const nextWatched = !existing.watched;
      const nextCount = nextWatched && (!existing.watchCount || existing.watchCount === 0) ? 1 : (existing.watchCount || 0);
      showToast(nextWatched ? 'Marked as Watched ✓' : 'Marked as Unwatched', 'info');
      return {
        ...prev,
        [url]: {
          ...existing,
          watched: nextWatched,
          watchCount: nextCount,
        },
      };
    });
  };

  // Favorite toggle handler
  const handleToggleFavorite = (url) => {
    const targetItem = allLinks.find((l) => l.url === url);
    if (targetItem?.id) {
      api.toggleFavorite(targetItem.id).catch((err) => console.warn(err));
      setDbLinks((prev) =>
        (prev || []).map((l) => (l.id === targetItem.id ? { ...l, isFavorite: !l.isFavorite } : l))
      );
    }

    setFavorites((prev) => {
      const exists = prev.includes(url);
      const updated = exists ? prev.filter((u) => u !== url) : [...prev, url];
      showToast(exists ? 'Removed from Favorites' : 'Added to Favorites!', 'info');
      return updated;
    });
  };

  // Read Later toggle handler
  const handleToggleReadLater = (url) => {
    const targetItem = allLinks.find((l) => l.url === url);
    if (targetItem?.id) {
      api.toggleReadLater(targetItem.id).catch((err) => console.warn(err));
      setDbLinks((prev) =>
        (prev || []).map((l) => (l.id === targetItem.id ? { ...l, isReadLater: !l.isReadLater } : l))
      );
    }

    setReadLater((prev) => {
      const exists = prev.includes(url);
      const updated = exists ? prev.filter((u) => u !== url) : [...prev, url];
      showToast(exists ? 'Removed from Reading List' : 'Added to Reading List!', 'info');
      return updated;
    });
  };

  // Add Link
  const handleAddLink = async (newLinkData) => {
    const {
      url,
      title,
      collectionName,
      customTags,
      notes,
      thumbnailUrl,
      isPublic,
      isFavorite,
      isReadLater,
      watched,
      watchCount,
      rewatchWorthy,
    } = newLinkData;

    try {
      const created = await api.createLink({
        url,
        title,
        collectionName,
        customTags,
        notes,
        thumbnailUrl,
        isPublic,
        isFavorite,
        isReadLater,
        watched: Boolean(watched),
        watchCount: watchCount || 0,
        rewatchWorthy: Boolean(rewatchWorthy),
      });

      if (created) {
        setDbLinks((prev) => [created, ...(prev || [])]);
      }
    } catch (err) {
      console.warn('API link creation notice:', err.message);
    }

    // Update collection locally
    const updatedCollections = collections.map((col) => {
      if (col.collectionName === collectionName) {
        return {
          ...col,
          links: [url, ...(col.links || [])],
          totalLinks: (col.totalLinks || 0) + 1,
        };
      }
      return col;
    });

    saveCollections(updatedCollections);

    // Save metadata locally
    setLinkMetadata((prev) => ({
      ...prev,
      [url]: { title, notes, customTags, collectionName, thumbnailUrl: thumbnailUrl ?? null },
    }));

    if (isFavorite && !favorites.includes(url)) {
      setFavorites((prev) => [...prev, url]);
    }
    if (isReadLater && !readLater.includes(url)) {
      setReadLater((prev) => [...prev, url]);
    }
  };

  // Silently persist lazily-resolved OpenGraph thumbnails for legacy links
  const handleBackfillThumbnail = async (linkId, nextThumbnailUrl) => {
    if (!linkId || nextThumbnailUrl === null || nextThumbnailUrl === undefined) return;
    setDbLinks((prev) =>
      (prev || []).map((l) => (l.id === linkId ? { ...l, thumbnailUrl: nextThumbnailUrl } : l))
    );
    try {
      await api.updateLink(linkId, { thumbnailUrl: nextThumbnailUrl });
    } catch {
      // non-fatal background cache sync
    }
  };

  // Update existing link from drawer
  const handleUpdateLink = async ({
    originalUrl,
    url,
    title,
    collectionName,
    notes,
    thumbnailUrl,
    customTags,
    isPublic,
    isFavorite,
    isReadLater,
    rating,
    review,
    watched,
    watchCount,
    rewatchWorthy,
  }) => {
    const targetItem = allLinks.find((l) => l.url === originalUrl || l.url === url);
    if (targetItem?.id) {
      try {
        const updatePayload = {
          url,
          title,
          collectionName,
          notes,
          customTags,
          isPublic,
          isFavorite,
          isReadLater,
          rating,
          review,
          watched,
          watchCount,
          rewatchWorthy,
        };
        if (thumbnailUrl !== undefined) {
          updatePayload.thumbnailUrl = thumbnailUrl;
        }
        const updated = await api.updateLink(targetItem.id, updatePayload);

        if (updated) {
          setDbLinks((prev) => (prev || []).map((l) => (l.id === targetItem.id ? updated : l)));
        }
      } catch (err) {
        console.warn('API update link notice:', err.message);
        throw err;
      }
    }

    setLinkMetadata((prev) => ({
      ...prev,
      [url]: {
        ...(prev[url] || {}),
        title,
        notes,
        thumbnailUrl: thumbnailUrl !== undefined ? thumbnailUrl : (prev[url]?.thumbnailUrl ?? null),
        customTags,
        collectionName,
        isPublic: isPublic !== undefined ? isPublic : (prev[url]?.isPublic || false),
        rating: rating !== undefined ? rating : (prev[url]?.rating || 0),
        review: review !== undefined ? review : (prev[url]?.review || ''),
        watched: watched !== undefined ? watched : (prev[url]?.watched || false),
        watchCount: watchCount !== undefined ? watchCount : (prev[url]?.watchCount || 0),
        rewatchWorthy: rewatchWorthy !== undefined ? rewatchWorthy : (prev[url]?.rewatchWorthy || false),
      },
    }));

    // If collection changed, migrate link
    const currentMeta = linkMetadata[originalUrl];
    const prevCollection = currentMeta?.collectionName;
    if (prevCollection && prevCollection !== collectionName) {
      const updated = collections.map((col) => {
        if (col.collectionName === prevCollection) {
          return { ...col, links: (col.links || []).filter((l) => l !== originalUrl) };
        }
        if (col.collectionName === collectionName) {
          return { ...col, links: [...(col.links || []), url] };
        }
        return col;
      });
      saveCollections(updated);
    }

    if (isFavorite && !favorites.includes(url)) {
      setFavorites((prev) => [...prev, url]);
    } else if (!isFavorite && favorites.includes(url)) {
      setFavorites((prev) => prev.filter((u) => u !== url));
    }

    if (isReadLater && !readLater.includes(url)) {
      setReadLater((prev) => [...prev, url]);
    } else if (!isReadLater && readLater.includes(url)) {
      setReadLater((prev) => prev.filter((u) => u !== url));
    }
  };

  // Restore & Trash Management
  const handleRestoreLink = async (linkId) => {
    try {
      await api.restoreLink(linkId);
      setTrashLinks((prev) => prev.filter((l) => l.id !== linkId));
      const [freshLinks, freshCols] = await Promise.all([
        api.getLinks({ view: 'everything' }).catch(() => null),
        api.getCollections().catch(() => null),
      ]);
      if (Array.isArray(freshLinks)) setDbLinks(freshLinks);
      if (Array.isArray(freshCols)) setCollections(freshCols);
      showToast('Restored bookmark from Trash!', 'success');
    } catch (err) {
      showToast(err.message || 'Failed to restore bookmark', 'error');
    }
  };

  const handleRestoreLinksBatch = async (linkIds) => {
    if (!Array.isArray(linkIds) || linkIds.length === 0) return;
    try {
      await api.executeBulkAction({ linkIds, action: 'restore' });
      const [freshLinks, freshCols, freshTrash] = await Promise.all([
        api.getLinks({ view: 'everything' }).catch(() => null),
        api.getCollections().catch(() => null),
        api.getTrashLinks().catch(() => null),
      ]);
      if (Array.isArray(freshLinks)) setDbLinks(freshLinks);
      if (Array.isArray(freshCols)) setCollections(freshCols);
      if (Array.isArray(freshTrash)) setTrashLinks(freshTrash);
      showToast(`Restored ${linkIds.length} bookmark${linkIds.length === 1 ? '' : 's'} from Trash!`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to restore bookmarks', 'error');
    }
  };

  const handlePermanentDeleteLink = async (linkId) => {
    try {
      await api.permanentDeleteLink(linkId);
      setTrashLinks((prev) => prev.filter((l) => l.id !== linkId));
      showToast('Permanently deleted bookmark', 'info');
    } catch (err) {
      showToast(err.message || 'Failed to delete bookmark permanently', 'error');
    }
  };

  const handleEmptyTrash = async () => {
    try {
      await api.emptyTrash();
      setTrashLinks([]);
      setConfirmEmptyTrash(false);
      showToast('Emptied Trash', 'info');
    } catch (err) {
      showToast(err.message || 'Failed to empty Trash', 'error');
    }
  };

  // Delete Link (Soft Delete to Trash with Undo Toast)
  const handleDeleteLink = async (urlToDelete, colName) => {
    const targetItem = allLinks.find((l) => l.url === urlToDelete);
    if (targetItem?.id) {
      setDbLinks((prev) => (prev || []).filter((l) => l.id !== targetItem.id));
      setTrashLinks((prev) => [{ ...targetItem, isDeleted: true, deletedAt: new Date().toISOString() }, ...prev]);
      try {
        await api.deleteLink(targetItem.id);
        const [freshCols, freshTrash] = await Promise.all([
          api.getCollections().catch(() => null),
          api.getTrashLinks().catch(() => null),
        ]);
        if (Array.isArray(freshCols)) setCollections(freshCols);
        if (Array.isArray(freshTrash)) setTrashLinks(freshTrash);
        showToast(`Moved "${targetItem.title || 'bookmark'}" to Trash`, 'info', {
          actionLabel: 'Undo',
          onAction: () => handleRestoreLink(targetItem.id),
        });
      } catch (err) {
        console.warn(err);
        showToast(err.message || 'Failed to delete bookmark', 'error');
      }
    } else {
      const updated = collections.map((col) => {
        if (col.collectionName === colName) {
          return {
            ...col,
            links: (col.links || []).filter((l) => l !== urlToDelete),
            totalLinks: Math.max(0, (col.totalLinks || (col.links ? col.links.length : 0)) - 1),
          };
        }
        return col;
      });
      saveCollections(updated);
      setFavorites((prev) => prev.filter((u) => u !== urlToDelete));
      setReadLater((prev) => prev.filter((u) => u !== urlToDelete));
    }
  };

  // Visibility toggle for individual links
  const handleToggleLinkPublic = async (url) => {
    const targetItem = allLinks.find((l) => l.url === url);
    if (!targetItem?.id) return;
    try {
      const nextPublic = !targetItem.isPublic;
      const updated = await api.updateLink(targetItem.id, {
        isPublic: nextPublic
      });
      if (updated) {
        setDbLinks((prev) =>
          (prev || []).map((l) => (l.id === targetItem.id ? { ...l, isPublic: updated.isPublic } : l))
        );
      }
      showToast(nextPublic ? 'Link is now Public to friends 🌐' : 'Link is now Private 🔒', 'info');
    } catch (err) {
      showToast(err.message || 'Failed to update visibility', 'error');
    }
  };

  // Visibility toggle for collections
  const handleToggleCollectionPublic = async (col) => {
    if (!col?.id) return;
    try {
      const nextPublic = !col.isPublic;
      const updatedCol = await api.updateCollection(col.id, {
        collectionName: col.collectionName || col.name,
        description: col.description,
        isPublic: nextPublic
      });
      setCollections((prev) =>
        prev.map((c) => (c.id === col.id ? { ...c, ...updatedCol, isPublic: nextPublic } : c))
      );
      showToast(nextPublic ? 'Collection is now Public 🌐' : 'Collection is now Private 🔒', 'info');
    } catch (err) {
      showToast(err.message || 'Failed to update collection visibility', 'error');
    }
  };

  const handleUpdateCollection = async (collectionId, updateData) => {
    try {
      const updatedCol = await api.updateCollection(collectionId, updateData);
      setCollections((prev) =>
        prev.map((c) => {
          if (c.id === collectionId) return { ...c, ...updatedCol };
          if (c.parentCollectionId === collectionId && updatedCol?.collectionName) {
            return { ...c, parentCollectionName: updatedCol.collectionName };
          }
          return c;
        })
      );
      if (updatedCol?.collectionName) {
        setDbLinks((prev) =>
          (prev || []).map((l) =>
            l.collectionId === collectionId
              ? { ...l, collectionName: updatedCol.collectionName }
              : l
          )
        );
      }
      showToast(`Updated collection "${updatedCol?.collectionName || updateData.collectionName}"`, 'success');
      return updatedCol;
    } catch (err) {
      showToast(err.message || 'Failed to update collection', 'error');
      throw err;
    }
  };

  const handleDeleteCollection = async (collectionId) => {
    try {
      const target = collections.find((c) => c.id === collectionId);
      await api.deleteCollection(collectionId);

      const remaining = collections
        .filter((c) => c.id !== collectionId)
        .map((c) =>
          c.parentCollectionId === collectionId
            ? {
                ...c,
                parentCollectionId: target?.parentCollectionId ?? null,
                parentCollectionName: target?.parentCollectionName ?? null,
              }
            : c
        );
      saveCollections(remaining);

      setDbLinks((prev) =>
        (prev || []).filter((l) => l.collectionId !== collectionId)
      );

      if (activeView === 'collection') {
        const current = collections[activeCollectionId];
        if (current?.id === collectionId) {
          setActiveCollectionId(0);
          setActiveView(remaining.length > 0 ? 'collections' : 'all');
        } else if (current) {
          const nextIdx = remaining.findIndex((c) => c.id === current.id);
          setActiveCollectionId(nextIdx >= 0 ? nextIdx : 0);
        }
      }

      showToast(`Deleted collection "${target?.collectionName || target?.name || 'Collection'}"`, 'info');
    } catch (err) {
      showToast(err.message || 'Failed to delete collection', 'error');
      throw err;
    }
  };

  const handleRenameOrMergeTag = async (sourceTag, targetTag) => {
    try {
      const res = await api.renameOrMergeTag(sourceTag, targetTag);
      const sourceLower = sourceTag.trim().toLowerCase();
      const resolvedTarget = res?.targetTag || targetTag.trim();
      const targetLower = resolvedTarget.toLowerCase();

      setDbLinks((prev) =>
        (prev || []).map((l) => {
          const tags = Array.isArray(l.customTags) ? l.customTags : [];
          if (!tags.some((t) => String(t).toLowerCase() === sourceLower)) return l;
          const nextTags = [];
          const seen = new Set();
          for (const raw of tags) {
            const cleaned = String(raw).toLowerCase() === sourceLower ? resolvedTarget : raw;
            const key = cleaned.toLowerCase();
            if (!seen.has(key)) {
              seen.add(key);
              nextTags.push(cleaned);
            }
          }
          return { ...l, customTags: nextTags };
        })
      );

      if (selectedTag && selectedTag.toLowerCase() === sourceLower) {
        setSelectedTag(resolvedTarget);
      } else if (selectedTag && selectedTag.toLowerCase() === targetLower && res?.mergedIntoExisting) {
        setSelectedTag(resolvedTarget);
      }

      showToast(
        res?.mergedIntoExisting
          ? `Merged #${sourceTag} into #${resolvedTarget} (${res.affectedLinksCount} link(s))`
          : `Renamed #${sourceTag} to #${resolvedTarget}`,
        'success'
      );
      return res;
    } catch (err) {
      showToast(err.message || 'Failed to rename tag', 'error');
      throw err;
    }
  };

  const handleDeleteTag = async (tagName) => {
    try {
      const res = await api.deleteTag(tagName);
      const targetLower = tagName.trim().toLowerCase();

      setDbLinks((prev) =>
        (prev || []).map((l) => ({
          ...l,
          customTags: (l.customTags || []).filter((t) => String(t).toLowerCase() !== targetLower),
        }))
      );

      if (selectedTag && selectedTag.toLowerCase() === targetLower) {
        setSelectedTag(null);
      }

      showToast(`Deleted tag #${tagName}`, 'info');
      return res;
    } catch (err) {
      showToast(err.message || 'Failed to delete tag', 'error');
      throw err;
    }
  };

  // Friend navigation handlers
  const handleSelectFriend = async (friend) => {
    setSelectedFriend(friend);
    setActiveView('friendProfile');
    setIsLoadingFriendData(true);
    try {
      const cols = await api.getFriendPublicCollections(friend.id);
      setFriendPublicCollections(cols || []);
    } catch (err) {
      showToast(err.message || 'Failed to load friend collections', 'error');
    } finally {
      setIsLoadingFriendData(false);
    }
  };

  const handleSelectFriendCollection = async (col) => {
    setActiveFriendCol(col);
    setActiveView('friendCollection');
    setIsLoadingFriendData(true);
    setCollectionReviewDraft('');
    try {
      const [details, links, ratings] = await Promise.all([
        api.getPublicCollectionDetails(col.id).catch(() => col),
        api.getPublicCollectionLinks(col.id).catch(() => []),
        api.getCollectionRatings(col.id).catch(() => [])
      ]);
      setActiveFriendCol(details || col);
      setFriendLinks(links || []);
      setFriendCollectionRatings(Array.isArray(ratings) ? ratings : []);
    } catch (err) {
      showToast(err.message || 'Failed to load friend collection links', 'error');
    } finally {
      setIsLoadingFriendData(false);
    }
  };

  const handleRateFriendCollection = async (collectionId, score, review = '') => {
    if (!score || score < 1 || score > 5) {
      showToast('Select 1 to 5 stars to rate this collection.', 'info');
      return;
    }
    setIsSubmittingCollectionRating(true);
    try {
      const res = await api.rateCollection(collectionId, score, review);
      const nextAvg = res?.averageRating ?? activeFriendCol?.averageRating ?? 0;
      const nextTotal = res?.totalRatings ?? activeFriendCol?.totalRatings ?? 0;
      setActiveFriendCol((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          averageRating: nextAvg,
          totalRatings: nextTotal,
          ratingsCount: nextTotal,
          currentUserRating: res.score,
          userRating: res.score
        };
      });
      setFriendPublicCollections((prev) =>
        prev.map((c) => (c.id === collectionId ? {
          ...c,
          averageRating: nextAvg,
          totalRatings: nextTotal,
          ratingsCount: nextTotal,
          currentUserRating: res.score,
          userRating: res.score
        } : c))
      );
      const refreshedRatings = await api.getCollectionRatings(collectionId).catch(() => null);
      if (Array.isArray(refreshedRatings)) {
        setFriendCollectionRatings(refreshedRatings);
      }
      if (review) setCollectionReviewDraft('');
      showToast(`Collection rated ${score}★!`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to rate collection', 'error');
    } finally {
      setIsSubmittingCollectionRating(false);
    }
  };

  // Batch Workspace Broken-Link Health Checker
  const handleCheckWorkspaceLinks = async () => {
    if (isCheckingLinks) return;
    const targets = displayedLinks.filter((item) => item?.id && item?.url && !item.isReadOnly).slice(0, 30);
    if (targets.length === 0) {
      showToast('No checkable links in this view.', 'info');
      return;
    }

    setIsCheckingLinks(true);
    setLinkCheckProgress({ checked: 0, total: targets.length });

    try {
      if (api.isAuthenticated()) {
        const targetColId = activeView === 'collection' ? (collections[activeCollectionId]?.id ?? null) : null;
        const scanRes = await api.runHealthScan(targetColId, 25);
        if (scanRes && Array.isArray(scanRes.results)) {
          const byId = {};
          scanRes.results.forEach((r) => {
            if (r?.linkId) byId[r.linkId] = r;
          });
          setLinkStatusMap((prev) => ({ ...prev, ...byId }));
          setDbLinks((prev) => (prev || []).map((l) => (
            byId[l.id]
              ? {
                  ...l,
                  isAlive: byId[l.id].isAlive,
                  lastHttpStatus: byId[l.id].statusCode,
                  lastCheckedAt: byId[l.id].checkedAt || new Date().toISOString(),
                }
              : l
          )));
          setLinkCheckProgress({ checked: scanRes.checkedCount, total: scanRes.checkedCount });
          showToast(
            `Checked ${scanRes.checkedCount} link${scanRes.checkedCount === 1 ? '' : 's'}: ${scanRes.aliveCount} online, ${scanRes.brokenCount} broken.`,
            scanRes.brokenCount > 0 ? 'info' : 'success'
          );
          return;
        }
      }

      let aliveCount = 0;
      let brokenCount = 0;
      let cursor = 0;

      const runWorker = async () => {
        while (cursor < targets.length) {
          const current = targets[cursor++];
          let statusRes;
          try {
            statusRes = await api.checkLinkStatus(current.url, current.id);
          } catch {
            statusRes = { linkId: current.id, url: current.url, statusCode: 0, isAlive: false, responseTimeMs: 0, statusText: 'Check Failed' };
          }
          if (statusRes?.isAlive) aliveCount += 1;
          else brokenCount += 1;

          setLinkStatusMap((prev) => ({ ...prev, [current.id]: statusRes }));
          setLinkCheckProgress((prev) => ({ checked: Math.min(prev.checked + 1, targets.length), total: targets.length }));
        }
      };

      await Promise.all(Array.from({ length: Math.min(3, targets.length) }, () => runWorker()));
      showToast(
        `Checked ${targets.length} link${targets.length === 1 ? '' : 's'}: ${aliveCount} online, ${brokenCount} broken.`,
        brokenCount > 0 ? 'info' : 'success'
      );
    } finally {
      setIsCheckingLinks(false);
    }
  };

  // Save friend link to my collection
  const handleSaveToMyCollection = (item) => {
    setSaveModalItem(item);
  };

  const handleExecuteSaveToCollection = async (saveData) => {
    try {
      const created = await api.createLink(saveData);
      if (created) {
        setDbLinks((prev) => (prev ? [created, ...prev] : [created]));
        const refreshedCols = await api.getCollections().catch(() => null);
        if (refreshedCols && Array.isArray(refreshedCols)) {
          setCollections(refreshedCols);
        }
      }
      showToast(`Saved "${saveData.title}" to your collection!`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to save link to collection', 'error');
      throw err;
    }
  };

  // Add new collection
  const handleCreateCollection = async (e) => {
    e.preventDefault();
    if (!newCollectionName.trim()) return;
    const trimmed = newCollectionName.trim();
    if (collections.some((c) => (c.collectionName || '').toLowerCase() === trimmed.toLowerCase())) {
      showToast('A collection with this name already exists', 'error');
      return;
    }

    try {
      const parsedParentId = newCollectionParentId ? Number(newCollectionParentId) : null;
      const createdCol = await api.createCollection({
        collectionName: trimmed,
        description: newCollectionDesc.trim() || undefined,
        parentCollectionId: parsedParentId && parsedParentId > 0 ? parsedParentId : undefined,
        isPublic: isNewCollectionPublic
      });
      const newCol = createdCol || {
        collectionName: trimmed,
        description: newCollectionDesc.trim() || '',
        parentCollectionId: parsedParentId && parsedParentId > 0 ? parsedParentId : null,
        isPublic: isNewCollectionPublic,
        totalLinks: 0,
        links: [],
      };
      const updated = [...collections, newCol];
      saveCollections(updated);
      setNewCollectionName('');
      setNewCollectionDesc('');
      setNewCollectionParentId('');
      setIsNewCollectionPublic(false);
      setIsAddCollectionModalOpen(false);
      setActiveView('collection');
      setActiveCollectionId(updated.length - 1);
      showToast(`Created collection "${trimmed}"!`);
    } catch (err) {
      console.error('Failed to create collection:', err);
      showToast(err.message || 'Failed to save collection to database', 'error');
    }
  };

  const parsedSearch = useMemo(() => parseSmartSearchQuery(searchQuery), [searchQuery]);
  const smartSearchPills = useMemo(() => getSmartQuerySummaryPills(parsedSearch), [parsedSearch]);

  // Filter links based on active view, search, and tags
  const displayedLinks = useMemo(() => {
    let list = [];

    // Step 1: Filter by Navigation View
    if (activeView === 'all') {
      list = allLinks.filter((item) => !item.isArchived);
    } else if (activeView === 'favorites') {
      list = allLinks.filter((item) => item.isFavorite && !item.isArchived);
    } else if (activeView === 'topRated') {
      list = allLinks.filter((item) => item.rating >= 4 && !item.isArchived);
    } else if (activeView === 'rewatchWorthy') {
      list = allLinks.filter((item) => item.rewatchWorthy && !item.isArchived);
    } else if (activeView === 'watched') {
      list = allLinks.filter((item) => item.watched && !item.isArchived);
    } else if (activeView === 'readLater') {
      list = allLinks.filter((item) => item.isReadLater && !item.isArchived);
    } else if (activeView === 'archive') {
      list = allLinks.filter((item) => item.isArchived);
    } else if (activeView === 'trash') {
      list = trashLinks.map((l, index) => ({
        id: l.id,
        link: l.url,
        url: l.url,
        collectionName: l.collectionName || '',
        collectionId: l.collectionId,
        title: l.title || getPageTitle(l.url),
        domain: l.domain || getDomainName(l.url),
        customTags: l.customTags || [],
        notes: l.notes || '',
        thumbnailUrl: l.thumbnailUrl ?? null,
        isDeleted: true,
        deletedAt: l.deletedAt,
        createdAt: l.createdAt,
        _origIndex: index,
      }));
    } else if (activeView === 'collection') {
      const activeCol = collections[activeCollectionId];
      if (activeCol) {
        list = allLinks.filter((item) => {
          if (item.isArchived) return false;
          if (activeCol.id && item.collectionId && item.collectionId === activeCol.id) return true;
          return item.collectionName && activeCol.collectionName &&
            item.collectionName.trim().toLowerCase() === activeCol.collectionName.trim().toLowerCase();
        });
      }
    } else if (activeView === 'friendCollection') {
      list = (friendLinks || []).map((l, index) => ({
        id: l.id,
        link: l.url,
        url: l.url,
        title: l.title || getPageTitle(l.url),
        domain: l.domain || getDomainName(l.url),
        customTags: l.customTags || [],
        notes: l.notes || '',
        thumbnailUrl: l.thumbnailUrl ?? null,
        collectionName: activeFriendCol?.collectionName || 'Friend Collection',
        isPublic: true,
        isReadOnly: true,
        rating: l.rating || 0,
        review: l.review || '',
        watched: false,
        createdAt: l.createdAt,
        _origIndex: index,
      }));
    }

    // Step 2: Collection Filter (Multi-select in 'All Bookmarks' view)
    if (activeView === 'all' && filters.collectionIds && filters.collectionIds.length > 0) {
      const allowedColNames = collections
        .filter((c) => filters.collectionIds.includes(c.id))
        .map((c) => (c.collectionName || '').trim().toLowerCase());

      list = list.filter((item) => {
        if (item.collectionId && filters.collectionIds.includes(item.collectionId)) return true;
        if (item.collectionName && allowedColNames.includes(item.collectionName.trim().toLowerCase())) return true;
        return false;
      });
    }

    // Step 3: Media Type Filter (Videos, Articles, Portals, Tools)
    if (filters.mediaTypes && filters.mediaTypes.length > 0) {
      list = list.filter((item) => {
        const type = detectMediaType(item.url, item.title, item.customTags);
        return filters.mediaTypes.includes(type);
      });
    }

    // Step 4: Rating Filter (★ 4+, ★ 3+, Unrated)
    if (filters.rating !== null && filters.rating !== undefined) {
      if (filters.rating === -1) {
        list = list.filter((item) => !item.rating || item.rating === 0);
      } else {
        list = list.filter((item) => (item.rating || 0) >= filters.rating);
      }
    }

    // Step 5: Date Added Filter (Last 7d, Past month, Any time)
    if (filters.dateAdded && filters.dateAdded !== 'all') {
      const now = Date.now();
      const days = filters.dateAdded === '7d' ? 7 : 30;
      const cutoff = now - days * 24 * 60 * 60 * 1000;
      list = list.filter((item) => {
        if (!item.createdAt) return false;
        const itemTime = new Date(item.createdAt).getTime();
        return itemTime >= cutoff;
      });
    }

    // Step 6: Status Filter (Unwatched, Favorited) - only for personal views
    if (activeView !== 'friendCollection' && activeView !== 'friendProfile') {
      if (filters.unwatchedOnly) {
        list = list.filter((item) => !item.watched && (!item.watchCount || item.watchCount === 0));
      }
      if (filters.favoritedOnly) {
        list = list.filter((item) => Boolean(item.isFavorite));
      }
    }

    // Step 7: Filter by Tag
    if (selectedTag) {
      list = list.filter((item) => (item.customTags || []).includes(selectedTag));
    }

    // Step 3: Natural-Language / Keyword Search Query across intents, title, domain, URL, notes, and collection
    if (searchQuery.trim()) {
      list = list.filter((item) => matchesSmartSearch(item, parsedSearch));
    }

    // Step 3.5: Health Check Filter
    if (healthFilter === 'broken') {
      list = list.filter((item) => item.id && linkStatusMap[item.id] && !linkStatusMap[item.id].isAlive);
    } else if (healthFilter === 'alive') {
      list = list.filter((item) => item.id && linkStatusMap[item.id]?.isAlive);
    }

    // Step 4: Sort
    const sorted = [...list];
    if (sortOption === 'topRated') {
      sorted.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    } else if (sortOption === 'mostViewed') {
      sorted.sort((a, b) => (b.watchCount || 0) - (a.watchCount || 0));
    } else if (sortOption === 'alphabetical') {
      sorted.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    } else if (sortOption === 'domain') {
      sorted.sort((a, b) => (a.domain || '').localeCompare(b.domain || ''));
    } else if (sortOption === 'oldest') {
      sorted.sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (timeA && timeB && timeA !== timeB) return timeA - timeB;
        if (a.id && b.id) return a.id - b.id;
        return (a._origIndex ?? 0) - (b._origIndex ?? 0);
      });
    } else {
      // Default: newest first
      sorted.sort((a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        if (timeA && timeB && timeA !== timeB) return timeB - timeA;
        if (a.id && b.id) return b.id - a.id;
        return (b._origIndex ?? 0) - (a._origIndex ?? 0);
      });
    }

    return sorted;
  }, [allLinks, trashLinks, activeView, activeCollectionId, collections, selectedTag, searchQuery, parsedSearch, sortOption, filters, friendLinks, activeFriendCol, healthFilter, linkStatusMap]);

  // Paginated links for Grid and List views
  const paginatedLinks = useMemo(() => {
    if (viewMode === 'kanban') return displayedLinks;
    const startIndex = (currentPage - 1) * itemsPerPage;
    return displayedLinks.slice(startIndex, startIndex + itemsPerPage);
  }, [displayedLinks, viewMode, currentPage, itemsPerPage]);

  // Current view title & description
  const viewInfo = useMemo(() => {
    if (searchQuery.trim()) {
      return {
        title: `Search Results (${displayedLinks.length})`,
        subtitle: `Matching query "${searchQuery}"`,
      };
    }
    if (selectedTag) {
      return {
        title: `#${selectedTag} (${displayedLinks.length})`,
        subtitle: `Links tagged with #${selectedTag}`,
      };
    }
    if (activeView === 'all') {
      return {
        title: 'All Bookmarks',
        subtitle: isLoadingApi
          ? 'Loading your bookmarks...'
          : `${activeBookmarkCount} total saved links across ${collections.length} collections`,
      };
    }
    if (activeView === 'favorites') {
      return {
        title: 'Favorites',
        subtitle: `${favoriteCount} starred bookmarks for quick access`,
      };
    }
    if (activeView === 'topRated') {
      return {
        title: 'Top Rated Bookmarks',
        subtitle: `${topRatedCount} resources rated 4-5 stars`,
      };
    }
    if (activeView === 'rewatchWorthy') {
      return {
        title: 'Rewatch Worthy Gems 🔥',
        subtitle: `${rewatchCount} essential bookmarks worth watching again`,
      };
    }
    if (activeView === 'watched') {
      return {
        title: 'Already Watched / Completed ✓',
        subtitle: `${watchedCount} links and videos marked as watched`,
      };
    }
    if (activeView === 'readLater') {
      return {
        title: 'Read Later',
        subtitle: `${readLaterCount} saved articles and resources to review`,
      };
    }
    if (activeView === 'archive') {
      return {
        title: 'Archive',
        subtitle: `${archiveCount} archived bookmarks`,
      };
    }
    if (activeView === 'trash') {
      return {
        title: 'Trash',
        subtitle: `${trashLinks.length} deleted bookmark${trashLinks.length === 1 ? '' : 's'} — restore items or permanently remove them`,
      };
    }
    if (activeView === 'chat') {
      return {
        title: 'Chat & Collaboration',
        subtitle: 'Private real-time messaging & bookmark sharing with confirmed friends',
      };
    }
    if (activeView === 'collections') {
      return {
        title: 'All Collections',
        subtitle: `${collections.length} collections in your workspace`,
      };
    }
    if (activeView === 'tags') {
      return {
        title: 'All Tags',
        subtitle: `${allTags.length} tags across your bookmarks`,
      };
    }
    if (activeView === 'collection') {
      const col = collections[activeCollectionId];
      const nameKey = (col?.collectionName || '').trim().toLowerCase();
      const count = (col?.id ? collectionCounts[`id_${col.id}`] : undefined)
        ?? collectionCounts[nameKey]
        ?? col?.totalLinks
        ?? (col?.links?.length || 0);
      return {
        title: col?.collectionName || 'Collection',
        subtitle: `${count} links saved in this collection`,
      };
    }
    if (activeView === 'friendProfile') {
      return {
        title: `${selectedFriend?.name || selectedFriend?.username || 'Friend'}'s Shared Space`,
        subtitle: `@${selectedFriend?.username || 'friend'} • Public Collections & Resources`,
      };
    }
    if (activeView === 'friendCollection') {
      return {
        title: activeFriendCol?.collectionName || 'Friend Collection',
        subtitle: `Shared by ${selectedFriend?.name || selectedFriend?.username || 'Friend'} • ${friendLinks.length} public links`,
      };
    }
    return { title: 'Bookmarks', subtitle: '' };
  }, [activeView, activeCollectionId, collections, collectionCounts, searchQuery, selectedTag, displayedLinks.length, activeBookmarkCount, favoriteCount, readLaterCount, archiveCount, trashLinks.length, topRatedCount, rewatchCount, watchedCount, allTags.length, isLoadingApi, selectedFriend, activeFriendCol, friendLinks.length]);

  return (
    <div
      style={{
        height: '100vh',
        maxHeight: '100vh',
        width: '100vw',
        maxWidth: '100vw',
        overflow: 'hidden',
        backgroundColor: colors.bg,
        color: colors.text,
        display: 'flex',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {/* Collapsible Sidebar */}
      <Sidebar
        collections={collections}
        activeView={activeView}
        onSelectView={(view) => {
          setActiveView(view);
          setSelectedTag(null);
          setFilters(INITIAL_FILTERS);
        }}
        activeCollectionId={activeCollectionId}
        onSelectCollection={(idx) => {
          setActiveView('collection');
          setActiveCollectionId(idx);
          setSelectedTag(null);
          setFilters(INITIAL_FILTERS);
        }}
        favoriteCount={favoriteCount}
        readLaterCount={readLaterCount}
        archiveCount={archiveCount}
        trashCount={trashLinks.length}
        topRatedCount={topRatedCount}
        rewatchCount={rewatchCount}
        watchedCount={watchedCount}
        totalLinkCount={activeBookmarkCount}
        collectionCounts={collectionCounts}
        selectedTag={selectedTag}
        onSelectTag={(tag) => {
          setSelectedTag(tag);
          if (tag && ['tags', 'collections', 'editProfile', 'chat'].includes(activeView)) {
            setActiveView('all');
            setFilters(INITIAL_FILTERS);
          }
        }}
        allTags={allTags}
        theme={theme}
        isOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
        onOpenAddCollection={() => setIsAddCollectionModalOpen(true)}
        user={{
          username: currentUser?.username || currentUser?.name || 'Lionel Mahi',
          name: currentUser?.name || currentUser?.username || 'Lionel Mahi',
          email: currentUser?.email,
          avatarUrl: currentUser?.avatarUrl,
        }}
        onShareCollection={handleShareCollection}
        isLoading={isLoadingApi}
        onOpenFriendsModal={() => setIsFriendsModalOpen(true)}
        pendingRequestsCount={pendingRequestsCount}
        unreadChatCount={unreadChatCount}
        onOpenEditProfile={() => setActiveView('editProfile')}
        onOpenChat={() => {
          setActiveView('chat');
          setToast(null);
        }}
        onOpenAllCollections={() => {
          setActiveView('collections');
          setSelectedTag(null);
          setFilters(INITIAL_FILTERS);
        }}
        onOpenAllTags={() => {
          setActiveView('tags');
          setSelectedTag(null);
          setFilters(INITIAL_FILTERS);
        }}
        onDropLinkToCollection={handleDropLinkToCollection}
      />

      {/* Main Workspace Frame */}
      <div
        ref={mainFrameRef}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
          height: '100vh',
          maxHeight: '100vh',
          overflowY: ['editProfile', 'chat', 'collections', 'tags'].includes(activeView) ? 'hidden' : 'auto',
          overflowX: 'hidden',
        }}
      >
        {/* Top Omnibar Header */}
        <Header
          searchQuery={searchInput}
          onSearchChange={setSearchInput}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          viewMode={viewMode}
          onChangeViewMode={handleViewModeChange}
          sortOption={sortOption}
          onChangeSortOption={setSortOption}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onOpenAddModal={() => setIsAddModalOpen(true)}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          isSidebarOpen={isSidebarOpen}
          user={{ username: currentUser?.username || currentUser?.name || 'Lionel Mahi', name: currentUser?.name || currentUser?.username || 'Lionel Mahi', email: currentUser?.email }}
          onLogout={onLogout}
          onOpenSurpriseMe={() => setIsSurpriseMeOpen(true)}
          onOpenAssistant={() => setIsAssistantOpen(true)}
          onOpenImportExport={() => setIsImportExportOpen(true)}
          onOpenBookmarklet={() => setIsBookmarkletOpen(true)}
          onOpenEditProfile={() => setActiveView('editProfile')}
        />

        {/* Content Canvas */}
        {['editProfile', 'chat', 'collections', 'tags', 'insights'].includes(activeView) ? (
          <Suspense
            fallback={
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', color: colors.textSecondary, fontSize: '13.5px' }}>
                Loading view...
              </div>
            }
          >
            {activeView === 'editProfile' ? (
              <EditProfilePage
                user={currentUser}
                collections={collections}
                links={allLinks}
                onUpdateUser={(updated) => {
                  setCurrentUser((prev) => ({ ...prev, ...updated }));
                  showToast('Profile updated successfully!', 'success');
                }}
                onBack={() => setActiveView('all')}
                onDeleteAccount={onLogout}
                onOpenCollection={(col) => {
                  const idx = collections.findIndex((c) => c.id === col.id);
                  if (idx !== -1) {
                    setActiveView('collection');
                    setActiveCollectionId(idx);
                  } else {
                    setActiveView('all');
                  }
                }}
                onOpenChat={(friend) => {
                  setChatTargetFriend(friend || null);
                  setChatSessionNonce((n) => n + 1);
                  setActiveView('chat');
                  setToast(null);
                }}
                theme={theme}
              />
            ) : activeView === 'chat' ? (
              <ChatComingSoonPage
                key={`chat-${chatSessionNonce}`}
                onBack={() => setActiveView('all')}
                onOpenFriends={() => setIsFriendsModalOpen(true)}
                currentUser={currentUser}
                allLinks={allLinks}
                initialFriend={chatTargetFriend}
                hubConnection={chatHubConnection}
                hubStatus={hubStatus}
                onSubscribeChatEvents={subscribeToChatEvents}
                onUnreadCountChange={setUnreadChatCount}
                onShowToast={showToast}
                theme={theme}
              />
            ) : activeView === 'collections' ? (
              <CollectionsPage
                collections={collections}
                links={allLinks}
                collectionCounts={collectionCounts}
                onSelectCollection={(colIndex) => {
                  setActiveCollectionId(colIndex);
                  setActiveView('collection');
                }}
                onOpenCreateCollection={() => setIsAddCollectionModalOpen(true)}
                onUpdateCollection={handleUpdateCollection}
                onDeleteCollection={handleDeleteCollection}
                onTogglePublic={handleToggleCollectionPublic}
                onShareCollection={handleShareCollection}
                onBack={() => setActiveView('all')}
                theme={theme}
              />
            ) : activeView === 'tags' ? (
              <TagsPage
                links={allLinks}
                onSelectTag={(tag) => {
                  setSelectedTag(tag);
                  setFilters(INITIAL_FILTERS);
                  setActiveView('all');
                }}
                onRenameOrMergeTag={handleRenameOrMergeTag}
                onDeleteTag={handleDeleteTag}
                onBack={() => setActiveView('all')}
                theme={theme}
              />
            ) : (
              <InsightsPage
                links={allLinks}
                collections={collections}
                onBack={() => setActiveView('all')}
                onSelectView={(view) => {
                  setActiveView(view);
                  setSelectedTag(null);
                }}
                onSelectTag={(tag) => {
                  setSelectedTag(tag);
                  setFilters(INITIAL_FILTERS);
                  setActiveView('all');
                }}
                onSearchDomain={(domain) => {
                  setSearchInput(domain);
                  setSearchQuery(domain);
                  setActiveView('all');
                }}
                onFilterMediaType={(mediaType) => {
                  setFilters({ ...INITIAL_FILTERS, mediaTypes: [mediaType] });
                  setActiveView('all');
                }}
                theme={theme}
              />
            )}
          </Suspense>
        ) : (
          <main
            ref={mainContentRef}
            style={{
              flex: 1,
              padding: isMobile ? '16px 14px' : '28px 32px',
              maxWidth: '1440px',
              width: '100%',
              margin: '0 auto',
              boxSizing: 'border-box',
            }}
          >
          {/* View Title Bar */}
          {(activeView === 'friendProfile' || activeView === 'friendCollection') && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => setActiveView('all')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  padding: '5px 10px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#ffffff',
                  color: colors.textSecondary,
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer',
                }}
              >
                <ArrowLeft size={13} />
                <span>All Bookmarks</span>
              </button>
              {activeView === 'friendCollection' && selectedFriend && (
                <button
                  type="button"
                  onClick={() => handleSelectFriend(selectedFriend)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '5px 10px',
                    borderRadius: '8px',
                    border: `1px solid ${colors.border}`,
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#ffffff',
                    color: colors.accent,
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  <ArrowLeft size={13} />
                  <span>Back to {selectedFriend.name || selectedFriend.username}'s Collections</span>
                </button>
              )}
            </div>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              justifyContent: 'space-between',
              marginBottom: '24px',
              flexWrap: 'wrap',
              gap: '12px',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <h1
                  style={{
                    fontSize: '24px',
                    fontWeight: '700',
                    margin: 0,
                    letterSpacing: '-0.02em',
                    fontFamily: 'var(--font-heading)',
                    color: colors.text,
                  }}
                >
                  {viewInfo.title}
                </h1>
                {activeView === 'collection' && collections[activeCollectionId]?.parentCollectionId && (
                  (() => {
                    const parentIdx = collections.findIndex(
                      (c) => c.id === collections[activeCollectionId].parentCollectionId
                    );
                    const parentName =
                      collections[activeCollectionId].parentCollectionName ||
                      collections[parentIdx]?.collectionName ||
                      collections[parentIdx]?.name;
                    if (!parentName) return null;
                    return (
                      <button
                        type="button"
                        data-testid="collection-parent-breadcrumb"
                        onClick={() => {
                          if (parentIdx >= 0) {
                            setActiveCollectionId(parentIdx);
                            setActiveView('collection');
                          }
                        }}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '3px 10px',
                          borderRadius: '6px',
                          fontSize: '11.5px',
                          fontWeight: '600',
                          cursor: parentIdx >= 0 ? 'pointer' : 'default',
                          backgroundColor: isDark ? 'rgba(99, 102, 241, 0.14)' : 'rgba(79, 70, 229, 0.08)',
                          color: colors.accent,
                          border: `1px solid ${colors.border}`,
                        }}
                        title={`Navigate to parent folder "${parentName}"`}
                      >
                        <Folder size={12} />
                        <span>in {parentName}</span>
                      </button>
                    );
                  })()
                )}
                {activeView === 'collection' && collections[activeCollectionId] && (
                  <button
                    onClick={() => handleToggleCollectionPublic(collections[activeCollectionId])}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '3px 10px',
                      borderRadius: '6px',
                      fontSize: '11.5px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      backgroundColor: collections[activeCollectionId].isPublic ? 'rgba(16, 185, 129, 0.15)' : 'rgba(100, 116, 139, 0.15)',
                      color: collections[activeCollectionId].isPublic ? '#10b981' : colors.textTertiary,
                      border: `1px solid ${collections[activeCollectionId].isPublic ? 'rgba(16, 185, 129, 0.3)' : colors.border}`,
                      transition: 'all 0.15s ease',
                    }}
                    title="Click to toggle Public / Private visibility"
                  >
                    {collections[activeCollectionId].isPublic ? <Globe size={12} /> : <Lock size={12} />}
                    <span>{collections[activeCollectionId].isPublic ? 'Public to Friends' : 'Private'}</span>
                  </button>
                )}
                {activeView === 'friendCollection' && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '3px 10px',
                      borderRadius: '6px',
                      fontSize: '11.5px',
                      fontWeight: '600',
                      backgroundColor: 'rgba(16, 185, 129, 0.15)',
                      color: '#10b981',
                      border: '1px solid rgba(16, 185, 129, 0.3)',
                    }}
                  >
                    <Globe size={12} />
                    <span>Public</span>
                  </span>
                )}
                {selectedTag && (
                  <>
                    <button
                      onClick={() => setSelectedTag(null)}
                      style={{
                        background: 'none',
                        border: `1px solid ${colors.border}`,
                        color: colors.textTertiary,
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        cursor: 'pointer',
                      }}
                    >
                      Clear Filter
                    </button>
                    <button
                      onClick={() => {
                        setSelectedTag(null);
                        setFilters(INITIAL_FILTERS);
                        setActiveView('tags');
                      }}
                      style={{
                        background: 'none',
                        border: `1px solid ${colors.border}`,
                        color: colors.accent,
                        padding: '2px 8px',
                        borderRadius: '6px',
                        fontSize: '11px',
                        fontWeight: '600',
                        cursor: 'pointer',
                      }}
                    >
                      ← All Tags
                    </button>
                  </>
                )}
              </div>
              <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: colors.textSecondary }}>
                {viewInfo.subtitle}
              </p>
            </div>

            {/* Action Buttons: Add to Collection, Health Check & Filters (or Empty Trash) */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              {activeView === 'trash' ? (
                trashLinks.length > 0 && (
                  confirmEmptyTrash ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <button
                        type="button"
                        data-testid="confirm-empty-trash-btn"
                        onClick={handleEmptyTrash}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          padding: '8px 14px',
                          borderRadius: '8px',
                          backgroundColor: '#ef4444',
                          color: '#ffffff',
                          border: 'none',
                          fontSize: '12.5px',
                          fontWeight: '600',
                          cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={14} />
                        <span>Confirm Empty Trash ({trashLinks.length})</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmEmptyTrash(false)}
                        style={{
                          padding: '8px 12px',
                          borderRadius: '8px',
                          border: `1px solid ${colors.border}`,
                          backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#ffffff',
                          color: colors.textSecondary,
                          fontSize: '12.5px',
                          fontWeight: '600',
                          cursor: 'pointer',
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      data-testid="empty-trash-btn"
                      onClick={() => setConfirmEmptyTrash(true)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        backgroundColor: 'rgba(239, 68, 68, 0.12)',
                        color: '#ef4444',
                        border: '1px solid rgba(239, 68, 68, 0.35)',
                        fontSize: '12.5px',
                        fontWeight: '600',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={14} />
                      <span>Empty Trash</span>
                    </button>
                  )
                )
              ) : activeView !== 'friendProfile' && activeView !== 'friendCollection' && (
                <>
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(true)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      borderRadius: '8px',
                      backgroundColor: colors.accentLight,
                      color: colors.accent,
                      border: `1px solid ${colors.borderActive}30`,
                      fontSize: '12.5px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <Plus size={15} />
                    <span>Add to {activeView === 'collection' ? (collections[activeCollectionId]?.collectionName || collections[activeCollectionId]?.name || 'Collection') : 'Collection'}</span>
                  </button>

                  {displayedLinks.length > 0 && (
                    <button
                      type="button"
                      onClick={handleCheckWorkspaceLinks}
                      disabled={isCheckingLinks}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 12px',
                        borderRadius: '8px',
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#ffffff',
                        color: colors.textSecondary,
                        border: `1px solid ${colors.border}`,
                        fontSize: '12.5px',
                        fontWeight: '600',
                        cursor: isCheckingLinks ? 'wait' : 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                      title="Run live HTTP health checks across links in this view"
                    >
                      {isCheckingLinks ? <Loader2 size={14} className="animate-spin" /> : <Activity size={14} />}
                      <span>
                        {isCheckingLinks
                          ? `Checking ${linkCheckProgress.checked}/${linkCheckProgress.total}...`
                          : 'Check Links'}
                      </span>
                    </button>
                  )}
                </>
              )}

              {/* Filter Popover Component */}
              <FilterPopover
                filters={filters}
                onApplyFilters={(newFilters) => {
                  setFilters(newFilters);
                  setCurrentPage(1);
                }}
                onResetFilters={() => {
                  setFilters(INITIAL_FILTERS);
                  setCurrentPage(1);
                }}
                collections={collections}
                isAllView={activeView === 'all'}
                theme={theme}
              />
            </div>
          </div>

          {/* Active Filter Chips Bar */}
          {activeFilterCount > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '6px',
                marginTop: '-12px',
                marginBottom: '20px',
                padding: '6px 0',
              }}
            >
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: '700',
                  color: colors.textTertiary,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  marginRight: '4px',
                }}
              >
                Active Filters:
              </span>

              {/* Collections chips (All Bookmarks View) */}
              {activeView === 'all' &&
                filters.collectionIds?.map((colId) => {
                  const col = collections.find((c) => c.id === colId);
                  if (!col) return null;
                  return (
                    <span
                      key={`col-${colId}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '4px 9px',
                        borderRadius: '6px',
                        fontSize: '11.5px',
                        fontWeight: '600',
                        backgroundColor: isDark ? 'rgba(99, 102, 241, 0.18)' : 'rgba(79, 70, 229, 0.08)',
                        color: isDark ? '#c7d2fe' : '#4f46e5',
                        border: `1px solid ${isDark ? 'rgba(99, 102, 241, 0.3)' : 'rgba(79, 70, 229, 0.2)'}`,
                      }}
                    >
                      <Folder size={11} style={{ color: '#818cf8' }} />
                      <span>{col.collectionName}</span>
                      <button
                        type="button"
                        onClick={() => removeFilterItem('collection', colId)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          color: 'inherit',
                          display: 'flex',
                          alignItems: 'center',
                        }}
                      >
                        <X size={11} strokeWidth={2.5} />
                      </button>
                    </span>
                  );
                })}

              {/* Media type chips */}
              {filters.mediaTypes?.map((mt) => (
                <span
                  key={`mt-${mt}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 9px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: '600',
                    backgroundColor: isDark ? 'rgba(99, 102, 241, 0.18)' : 'rgba(79, 70, 229, 0.08)',
                    color: isDark ? '#c7d2fe' : '#4f46e5',
                    border: `1px solid ${isDark ? 'rgba(99, 102, 241, 0.3)' : 'rgba(79, 70, 229, 0.2)'}`,
                    textTransform: 'capitalize',
                  }}
                >
                  <span>{mt}</span>
                  <button
                    type="button"
                    onClick={() => removeFilterItem('mediaType', mt)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: 'inherit',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <X size={11} strokeWidth={2.5} />
                  </button>
                </span>
              ))}

              {/* Rating chip */}
              {filters.rating !== null && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 9px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: '600',
                    backgroundColor: 'rgba(234, 179, 8, 0.14)',
                    color: '#facc15',
                    border: '1px solid rgba(234, 179, 8, 0.3)',
                  }}
                >
                  <span>{filters.rating === -1 ? 'Unrated' : `★ ${filters.rating}+`}</span>
                  <button
                    type="button"
                    onClick={() => removeFilterItem('rating')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: 'inherit',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <X size={11} strokeWidth={2.5} />
                  </button>
                </span>
              )}

              {/* Date chip */}
              {filters.dateAdded !== 'all' && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 9px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: '600',
                    backgroundColor: isDark ? 'rgba(99, 102, 241, 0.18)' : 'rgba(79, 70, 229, 0.08)',
                    color: isDark ? '#c7d2fe' : '#4f46e5',
                    border: `1px solid ${isDark ? 'rgba(99, 102, 241, 0.3)' : 'rgba(79, 70, 229, 0.2)'}`,
                  }}
                >
                  <span>{filters.dateAdded === '7d' ? 'Last 7 days' : 'Past month'}</span>
                  <button
                    type="button"
                    onClick={() => removeFilterItem('dateAdded')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: 'inherit',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <X size={11} strokeWidth={2.5} />
                  </button>
                </span>
              )}

              {/* Status chips */}
              {filters.unwatchedOnly && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 9px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: '600',
                    backgroundColor: isDark ? 'rgba(99, 102, 241, 0.18)' : 'rgba(79, 70, 229, 0.08)',
                    color: isDark ? '#c7d2fe' : '#4f46e5',
                    border: `1px solid ${isDark ? 'rgba(99, 102, 241, 0.3)' : 'rgba(79, 70, 229, 0.2)'}`,
                  }}
                >
                  <span>Unwatched</span>
                  <button
                    type="button"
                    onClick={() => removeFilterItem('unwatched')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: 'inherit',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <X size={11} strokeWidth={2.5} />
                  </button>
                </span>
              )}

              {filters.favoritedOnly && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 9px',
                    borderRadius: '6px',
                    fontSize: '11.5px',
                    fontWeight: '600',
                    backgroundColor: 'rgba(244, 63, 94, 0.15)',
                    color: '#fb7185',
                    border: '1px solid rgba(244, 63, 94, 0.3)',
                  }}
                >
                  <span>Favorited</span>
                  <button
                    type="button"
                    onClick={() => removeFilterItem('favorited')}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      color: 'inherit',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <X size={11} strokeWidth={2.5} />
                  </button>
                </span>
              )}

              {/* Clear All Button */}
              <button
                type="button"
                onClick={handleResetFilters}
                style={{
                  background: 'none',
                  border: 'none',
                  color: colors.textTertiary,
                  fontSize: '11.5px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  marginLeft: '4px',
                  textDecoration: 'underline',
                  padding: '2px 4px',
                }}
              >
                Clear all filters
              </button>
            </div>
          )}

          {/* Smart Natural-Language Query Summary */}
          {smartSearchPills.length > 0 && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '6px',
                marginBottom: '16px',
                padding: '8px 12px',
                borderRadius: '10px',
                backgroundColor: isDark ? 'rgba(99, 102, 241, 0.1)' : 'rgba(79, 70, 229, 0.06)',
                border: `1px solid ${isDark ? 'rgba(99, 102, 241, 0.25)' : 'rgba(79, 70, 229, 0.18)'}`,
              }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '11.5px', fontWeight: '700', color: colors.accent }}>
                <Sparkles size={13} />
                <span>Smart Query:</span>
              </span>
              {smartSearchPills.map((pill) => (
                <span
                  key={pill}
                  style={{
                    fontSize: '11.5px',
                    fontWeight: '600',
                    padding: '2px 8px',
                    borderRadius: '6px',
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#ffffff',
                    color: colors.text,
                    border: `1px solid ${colors.border}`,
                  }}
                >
                  {pill}
                </span>
              ))}
            </div>
          )}

          {/* Broken-Link Health Summary Bar */}
          {activeView !== 'friendProfile' && activeView !== 'friendCollection' && Object.keys(linkStatusMap).length > 0 && (() => {
            const entries = Object.values(linkStatusMap);
            const aliveCount = entries.filter((s) => s?.isAlive).length;
            const brokenCount = entries.length - aliveCount;
            return (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                  marginBottom: '18px',
                  padding: '10px 14px',
                  borderRadius: '12px',
                  border: `1px solid ${brokenCount > 0 ? 'rgba(239, 68, 68, 0.3)' : 'rgba(16, 185, 129, 0.3)'}`,
                  backgroundColor: brokenCount > 0
                    ? (isDark ? 'rgba(239, 68, 68, 0.08)' : 'rgba(254, 242, 242, 0.9)')
                    : (isDark ? 'rgba(16, 185, 129, 0.08)' : 'rgba(236, 253, 245, 0.9)'),
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', fontWeight: '600', color: colors.text }}>
                  {brokenCount > 0 ? <AlertTriangle size={15} color="#ef4444" /> : <Activity size={15} color="#10b981" />}
                  <span>
                    Health Scan: {entries.length} checked • {aliveCount} online • {brokenCount} broken
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                  {['all', 'broken', 'alive'].map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setHealthFilter(mode);
                        setCurrentPage(1);
                      }}
                      style={{
                        padding: '4px 9px',
                        borderRadius: '7px',
                        border: `1px solid ${healthFilter === mode ? colors.accent : colors.border}`,
                        backgroundColor: healthFilter === mode ? colors.accentLight : 'transparent',
                        color: healthFilter === mode ? colors.accent : colors.textSecondary,
                        fontSize: '11.5px',
                        fontWeight: '600',
                        cursor: 'pointer',
                      }}
                    >
                      {mode === 'all' ? 'All Links' : mode === 'broken' ? `Broken (${brokenCount})` : `Online (${aliveCount})`}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setLinkStatusMap({});
                      setHealthFilter('all');
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: colors.textTertiary,
                      fontSize: '11.5px',
                      fontWeight: '600',
                      cursor: 'pointer',
                      padding: '4px 6px',
                    }}
                  >
                    Clear
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Friend Public Collection Interactive Rating & Reviews Bar */}
          {activeView === 'friendCollection' && activeFriendCol && (
            <div
              style={{
                marginBottom: '22px',
                padding: '16px 18px',
                borderRadius: '14px',
                border: `1px solid ${colors.border}`,
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : '#ffffff',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Star size={16} style={{ color: '#fbbf24', fill: '#fbbf24' }} />
                    <span style={{ fontSize: '15px', fontWeight: '700', color: colors.text }}>
                      {activeFriendCol.averageRating > 0 ? Number(activeFriendCol.averageRating).toFixed(1) : 'Unrated'}
                    </span>
                    <span style={{ fontSize: '12px', color: colors.textSecondary }}>
                      ({activeFriendCol.totalRatings ?? activeFriendCol.ratingsCount ?? friendCollectionRatings.length} ratings)
                    </span>
                  </div>
                </div>

                {activeFriendCol.ownerId !== currentUser?.id && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '12px', fontWeight: '600', color: colors.textSecondary }}>
                      Your Rating:
                    </span>
                    <StarRating
                      rating={activeFriendCol.currentUserRating ?? activeFriendCol.userRating ?? 0}
                      onRate={(score) => {
                        if (score >= 1) {
                          handleRateFriendCollection(activeFriendCol.id, score, collectionReviewDraft);
                        }
                      }}
                      size={16}
                      showScore={Boolean(activeFriendCol.currentUserRating ?? activeFriendCol.userRating)}
                      theme={theme}
                    />
                  </div>
                )}
              </div>

              {activeFriendCol.ownerId !== currentUser?.id && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const score = activeFriendCol.currentUserRating ?? activeFriendCol.userRating ?? 5;
                    handleRateFriendCollection(activeFriendCol.id, score, collectionReviewDraft);
                  }}
                  style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}
                >
                  <input
                    type="text"
                    value={collectionReviewDraft}
                    onChange={(e) => setCollectionReviewDraft(e.target.value)}
                    placeholder="Write an optional review note for this friend's collection..."
                    maxLength={500}
                    style={{
                      flex: 1,
                      minWidth: '220px',
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: `1px solid ${colors.border}`,
                      backgroundColor: isDark ? 'rgba(0, 0, 0, 0.25)' : '#f8fafc',
                      color: colors.text,
                      fontSize: '12.5px',
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={isSubmittingCollectionRating}
                    style={{
                      padding: '8px 14px',
                      borderRadius: '8px',
                      border: 'none',
                      backgroundColor: colors.accent,
                      color: '#ffffff',
                      fontSize: '12px',
                      fontWeight: '600',
                      cursor: isSubmittingCollectionRating ? 'wait' : 'pointer',
                    }}
                  >
                    {isSubmittingCollectionRating ? 'Saving...' : 'Submit Review'}
                  </button>
                </form>
              )}

              {friendCollectionRatings.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '8px', borderTop: `1px solid ${colors.border}` }}>
                  {friendCollectionRatings.slice(0, 5).map((r) => (
                    <div key={r.id} style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', fontSize: '12px', flexWrap: 'wrap' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span style={{ fontWeight: '600', color: '#818cf8' }}>@{r.username || 'friend'}</span>
                        <span style={{ color: '#fbbf24', fontWeight: '700' }}>{r.score}★</span>
                        {r.review && <span style={{ color: colors.textSecondary }}>"{r.review}"</span>}
                      </div>
                      <span style={{ fontSize: '11px', color: colors.textTertiary }}>
                        {r.createdAt ? new Date(r.createdAt).toLocaleDateString() : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Links Render Area */}
          {isLoadingApi ? (
            /* Skeleton Loading Grid */
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile
                  ? '1fr'
                  : 'repeat(auto-fill, minmax(280px, 1fr))',
                gap: isMobile ? '14px' : '18px',
              }}
            >
              {[1, 2, 3, 4, 5, 6].map((idx) => (
                <div
                  key={idx}
                  className="animate-pulse"
                  style={{
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#ffffff',
                    border: `1px solid ${colors.border}`,
                    borderRadius: '16px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '14px',
                    minHeight: '175px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '8px',
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
                        }}
                      />
                      <div
                        style={{
                          width: '90px',
                          height: '14px',
                          borderRadius: '4px',
                          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
                        }}
                      />
                    </div>
                    <div
                      style={{
                        width: '24px',
                        height: '24px',
                        borderRadius: '6px',
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#f1f5f9',
                      }}
                    />
                  </div>
                  <div
                    style={{
                      width: '85%',
                      height: '16px',
                      borderRadius: '4px',
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#e2e8f0',
                    }}
                  />
                  <div
                    style={{
                      width: '60%',
                      height: '12px',
                      borderRadius: '4px',
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : '#f1f5f9',
                    }}
                  />
                  <div style={{ marginTop: 'auto', display: 'flex', gap: '8px' }}>
                    <div
                      style={{
                        width: '56px',
                        height: '20px',
                        borderRadius: '10px',
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#e2e8f0',
                      }}
                    />
                    <div
                      style={{
                        width: '46px',
                        height: '20px',
                        borderRadius: '10px',
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#e2e8f0',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : activeView === 'friendProfile' ? (
            <div>
              {isLoadingFriendData ? (
                <div style={{ textAlign: 'center', padding: '60px', color: colors.textSecondary }}>
                  Loading {selectedFriend?.name || selectedFriend?.username}'s public collections...
                </div>
              ) : friendPublicCollections.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '64px 20px', borderRadius: '16px', border: `1px dashed ${colors.border}`, backgroundColor: isDark ? 'rgba(24, 24, 27, 0.4)' : '#fafafa', maxWidth: '480px', margin: '40px auto' }}>
                  <Folder size={38} style={{ color: colors.textTertiary, margin: '0 auto 12px' }} />
                  <h3 style={{ margin: '0 0 6px 0', fontSize: '16px', color: colors.text }}>No Public Collections</h3>
                  <p style={{ margin: 0, fontSize: '13px', color: colors.textSecondary }}>
                    {selectedFriend?.name || selectedFriend?.username} hasn't shared any public collections yet.
                  </p>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '16px' }}>
                  {friendPublicCollections.map((col) => (
                    <div
                      key={col.id}
                      onClick={() => handleSelectFriendCollection(col)}
                      style={{
                        padding: '20px',
                        borderRadius: '14px',
                        backgroundColor: isDark ? colors.bgSecondary : '#ffffff',
                        border: `1px solid ${colors.border}`,
                        cursor: 'pointer',
                        transition: 'all 0.18s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = colors.accent;
                        e.currentTarget.style.transform = 'translateY(-2px)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = colors.border;
                        e.currentTarget.style.transform = 'translateY(0)';
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <Folder size={18} style={{ color: colors.accent }} />
                          <h4 style={{ margin: 0, fontSize: '15px', fontWeight: '600', color: colors.text }}>
                            {col.collectionName}
                          </h4>
                        </div>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontSize: '11px', color: '#10b981', backgroundColor: 'rgba(16, 185, 129, 0.12)', padding: '2px 8px', borderRadius: '4px', fontWeight: '600' }}>
                          <Globe size={11} /> Public
                        </span>
                      </div>
                      {col.description && (
                        <p style={{ margin: '0 0 14px 0', fontSize: '13px', color: colors.textSecondary, lineHeight: '1.4' }}>
                          {col.description}
                        </p>
                      )}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '14px', paddingTop: '10px', borderTop: `1px solid ${colors.border}`, fontSize: '12px', color: colors.textTertiary }}>
                        <span>{col.totalLinks || 0} links</span>
                        {col.averageRating ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: '#fbbf24', fontWeight: '600' }}>
                            <Star size={12} style={{ fill: '#fbbf24' }} /> {col.averageRating.toFixed(1)} ({col.totalRatings ?? col.ratingsCount ?? 0})
                          </span>
                        ) : (
                          <span>Unrated</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : activeView === 'friendCollection' && isLoadingFriendData ? (
            <div style={{ textAlign: 'center', padding: '64px 20px', color: colors.textSecondary }}>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  border: `3px solid ${colors.border}`,
                  borderTopColor: colors.accent,
                  animation: 'spin 0.8s linear infinite',
                  margin: '0 auto 16px',
                }}
              />
              Loading {selectedFriend?.name || selectedFriend?.username}'s public links...
            </div>
          ) : displayedLinks.length === 0 ? (
            /* Elegant Empty State */
            <div
              style={{
                textAlign: 'center',
                padding: '64px 20px',
                borderRadius: '16px',
                border: `1px dashed ${colors.border}`,
                backgroundColor: isDark ? 'rgba(24, 24, 27, 0.4)' : '#fafafa',
                maxWidth: '480px',
                margin: '40px auto',
              }}
            >
              <div
                style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: '14px',
                  backgroundColor: colors.accentLight,
                  color: colors.accent,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 16px auto',
                }}
              >
                <BookOpen size={24} />
              </div>
              <h3 style={{ margin: '0 0 6px 0', fontSize: '17px', fontWeight: '600', color: colors.text }}>
                {activeView === 'friendCollection'
                  ? 'No public links in this collection'
                  : searchQuery
                  ? 'No matching bookmarks'
                  : activeFilterCount > 0
                  ? 'No bookmarks match your filters'
                  : 'No links saved here yet'}
              </h3>
              <p style={{ margin: '0 0 20px 0', fontSize: '13px', color: colors.textSecondary, lineHeight: '1.5' }}>
                {activeView === 'friendCollection'
                  ? `${selectedFriend?.name || selectedFriend?.username || 'Your friend'} has not added any public links to this collection yet.`
                  : searchQuery
                  ? `Try checking your spelling or search by another keyword or tag.`
                  : activeFilterCount > 0
                  ? `Try adjusting your filter criteria or click below to reset active filters.`
                  : `Start collecting links, articles, and websites to keep your workspace organized.`}
              </p>
              {activeView !== 'friendCollection' && activeView !== 'trash' && (
                <button
                  onClick={() => {
                    if (searchInput || searchQuery) {
                      setSearchInput('');
                      setSearchQuery('');
                    } else if (activeFilterCount > 0) handleResetFilters();
                    else setIsAddModalOpen(true);
                  }}
                  style={{
                    padding: '9px 18px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'linear-gradient(135deg, #6661f1 0%, #793fed 100%)',
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: 'pointer',
                    boxShadow: '0 2px 10px rgba(102, 97, 241, 0.35)',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.transform = 'translateY(-1px)';
                    e.currentTarget.style.boxShadow = '0 4px 14px rgba(102, 97, 241, 0.55)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.transform = 'translateY(0)';
                    e.currentTarget.style.boxShadow = '0 2px 10px rgba(102, 97, 241, 0.35)';
                  }}
                >
                  {searchQuery
                    ? 'Clear Search'
                    : activeFilterCount > 0
                    ? 'Reset All Filters'
                    : '+ Add First Link'}
                </button>
              )}
            </div>
          ) : activeView === 'trash' ? (
            /* Soft-Deleted Trash Recovery View */
            <div data-testid="trash-view-list" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {paginatedLinks.map((item) => (
                <div
                  key={item.id}
                  data-testid={`trash-item-${item.id}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '12px',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    backgroundColor: colors.cardBg,
                    border: `1px solid ${colors.border}`,
                  }}
                >
                  <div style={{ minWidth: 0, flex: '1 1 280px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '4px' }}>
                      <span style={{ fontSize: '14px', fontWeight: '600', color: colors.text }}>
                        {item.title || item.url}
                      </span>
                      {item.collectionName && (
                        <span
                          style={{
                            fontSize: '11px',
                            padding: '2px 8px',
                            borderRadius: '999px',
                            backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9',
                            color: colors.textSecondary,
                          }}
                        >
                          {item.collectionName}
                        </span>
                      )}
                    </div>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '12px',
                        color: colors.textTertiary,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.domain} • Deleted {item.deletedAt ? new Date(item.deletedAt).toLocaleString() : 'recently'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                    <button
                      type="button"
                      data-testid={`trash-restore-btn-${item.id}`}
                      onClick={() => handleRestoreLink(item.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '7px 12px',
                        borderRadius: '8px',
                        border: `1px solid ${colors.border}`,
                        backgroundColor: colors.accentLight,
                        color: colors.accent,
                        fontSize: '12px',
                        fontWeight: '600',
                        cursor: 'pointer',
                      }}
                    >
                      <RotateCcw size={13} />
                      <span>Restore</span>
                    </button>
                    <button
                      type="button"
                      data-testid={`trash-perm-delete-btn-${item.id}`}
                      onClick={() => handlePermanentDeleteLink(item.id)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px',
                        padding: '7px 12px',
                        borderRadius: '8px',
                        border: '1px solid rgba(239, 68, 68, 0.35)',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        color: '#ef4444',
                        fontSize: '12px',
                        fontWeight: '600',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} />
                      <span>Delete Forever</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : viewMode === 'kanban' ? (
            /* Kanban Board Mode */
            <KanbanView
              links={displayedLinks}
              theme={theme}
              favorites={favorites}
              readLater={readLater}
              archive={archive}
              onToggleFavorite={handleToggleFavorite}
              onToggleReadLater={handleToggleReadLater}
              onToggleWatched={handleToggleWatched}
              onBackfillThumbnail={handleBackfillThumbnail}
              onRate={handleRate}
              onInspect={(item) => setDrawerItem(item)}
              onCopySuccess={() => showToast('Link copied to clipboard!')}
              onDropToColumn={handleKanbanDropToColumn}
            />
          ) : viewMode === 'list' ? (
            /* Dense Compact List View */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {paginatedLinks.map((item, idx) => (
                <LinkCard
                  key={item.id || idx}
                  id={item.id}
                  link={item.url}
                  thumbnailUrl={item.thumbnailUrl}
                  onBackfillThumbnail={handleBackfillThumbnail}
                  theme={theme}
                  viewMode="list"
                  isFavorite={item.isFavorite}
                  isReadLater={item.isReadLater}
                  rating={item.rating || 0}
                  review={item.review || ''}
                  watched={item.watched || false}
                  watchCount={item.watchCount || 0}
                  rewatchWorthy={item.rewatchWorthy || false}
                  customTitle={item.title}
                  customTags={item.customTags}
                  notes={item.notes}
                  collectionName={item.collectionName}
                  isSelected={item.id ? selectedLinkIds.includes(item.id) : false}
                  onToggleSelect={item.id ? () => setSelectedLinkIds(prev => prev.includes(item.id) ? prev.filter(x => x !== item.id) : [...prev, item.id]) : undefined}
                  onShowQr={(it) => setQrModalItem(it)}
                  linkStatus={item.id ? linkStatusMap[item.id] : undefined}
                  safetyStatus={item.safetyStatus}
                  safetyNotes={item.safetyNotes}
                  summary={item.summary}
                  keyTopics={item.keyTopics}
                  summarizedAt={item.summarizedAt}
                  isAlive={item.isAlive}
                  lastHttpStatus={item.lastHttpStatus}
                  onToggleFavorite={handleToggleFavorite}
                  onToggleReadLater={handleToggleReadLater}
                  onToggleWatched={() => handleToggleWatched(item.url)}
                  onRate={handleRate}
                  onInspect={(it) => setDrawerItem(it)}
                  onCopySuccess={() => showToast('Link copied to clipboard!')}
                  onSelectTag={setSelectedTag}
                  isPublic={item.isPublic}
                  onTogglePublic={!item.isReadOnly ? () => handleToggleLinkPublic(item.url) : undefined}
                  isReadOnly={Boolean(item.isReadOnly)}
                  onSaveToMyCollection={handleSaveToMyCollection}
                />
              ))}
            </div>
          ) : (
            /* Visual Responsive Grid View */
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile
                  ? '1fr'
                  : 'repeat(auto-fill, minmax(280px, 1fr))',
                gap: isMobile ? '14px' : '18px',
              }}
            >
              {paginatedLinks.map((item, idx) => (
                <LinkCard
                  key={item.id || idx}
                  id={item.id}
                  link={item.url}
                  thumbnailUrl={item.thumbnailUrl}
                  onBackfillThumbnail={handleBackfillThumbnail}
                  theme={theme}
                  viewMode="grid"
                  isFavorite={item.isFavorite}
                  isReadLater={item.isReadLater}
                  rating={item.rating || 0}
                  review={item.review || ''}
                  watched={item.watched || false}
                  watchCount={item.watchCount || 0}
                  rewatchWorthy={item.rewatchWorthy || false}
                  customTitle={item.title}
                  customTags={item.customTags}
                  notes={item.notes}
                  collectionName={item.collectionName}
                  isSelected={item.id ? selectedLinkIds.includes(item.id) : false}
                  onToggleSelect={item.id ? () => setSelectedLinkIds(prev => prev.includes(item.id) ? prev.filter(x => x !== item.id) : [...prev, item.id]) : undefined}
                  onShowQr={(it) => setQrModalItem(it)}
                  linkStatus={item.id ? linkStatusMap[item.id] : undefined}
                  safetyStatus={item.safetyStatus}
                  safetyNotes={item.safetyNotes}
                  summary={item.summary}
                  keyTopics={item.keyTopics}
                  summarizedAt={item.summarizedAt}
                  isAlive={item.isAlive}
                  lastHttpStatus={item.lastHttpStatus}
                  onToggleFavorite={handleToggleFavorite}
                  onToggleReadLater={handleToggleReadLater}
                  onToggleWatched={() => handleToggleWatched(item.url)}
                  onRate={handleRate}
                  onInspect={(it) => setDrawerItem(it)}
                  onCopySuccess={() => showToast('Link copied to clipboard!')}
                  onSelectTag={setSelectedTag}
                  isPublic={item.isPublic}
                  onTogglePublic={!item.isReadOnly ? () => handleToggleLinkPublic(item.url) : undefined}
                  isReadOnly={Boolean(item.isReadOnly)}
                  onSaveToMyCollection={handleSaveToMyCollection}
                />
              ))}
            </div>
          )}

          {/* Pagination Controls */}
          {viewMode !== 'kanban' && displayedLinks.length > 0 && (
            <Pagination
              currentPage={currentPage}
              totalItems={displayedLinks.length}
              itemsPerPage={itemsPerPage}
              onPageChange={handlePageChange}
              onItemsPerPageChange={handleItemsPerPageChange}
              theme={theme}
            />
          )}
        </main>
      )}
      </div>

      {/* Slide-over Inspector Drawer */}
      <LinkDetailDrawer
        item={drawerItem}
        isOpen={Boolean(drawerItem)}
        onClose={() => setDrawerItem(null)}
        collections={collections}
        allLinks={allLinks}
        onSelectLink={(relatedItem) => setDrawerItem(relatedItem)}
        onUpdateItem={handleUpdateLink}
        onDeleteItem={handleDeleteLink}
        theme={theme}
        onShowToast={showToast}
        onShowQr={(it) => setQrModalItem(it)}
        onStatusChecked={(linkId, statusRes) => {
          if (linkId) {
            setLinkStatusMap((prev) => ({ ...prev, [linkId]: statusRes }));
            setDbLinks((prev) => (prev || []).map((l) => (
              l.id === linkId
                ? {
                    ...l,
                    isAlive: statusRes?.isAlive ?? null,
                    lastHttpStatus: statusRes?.statusCode ?? null,
                    lastCheckedAt: new Date().toISOString(),
                  }
                : l
            )));
          }
        }}
        onSummaryGenerated={(linkId, summaryRes) => {
          if (!linkId || !summaryRes) return;
          setDbLinks((prev) => (prev || []).map((l) => (
            l.id === linkId
              ? {
                  ...l,
                  summary: summaryRes.summary || '',
                  keyTopics: Array.isArray(summaryRes.keyTopics) ? summaryRes.keyTopics : [],
                  summarizedAt: summaryRes.summarizedAt || new Date().toISOString(),
                }
              : l
          )));
          setDrawerItem((prev) => (
            prev?.id === linkId
              ? {
                  ...prev,
                  summary: summaryRes.summary || '',
                  keyTopics: Array.isArray(summaryRes.keyTopics) ? summaryRes.keyTopics : [],
                  summarizedAt: summaryRes.summarizedAt || new Date().toISOString(),
                }
              : prev
          ));
        }}
      />

      {/* Quick Add Link Modal */}
      <AddLinkModal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setBookmarkletPrefill({ url: '', title: '' });
        }}
        collections={collections}
        activeCollectionIndex={activeCollectionId}
        onAddLink={handleAddLink}
        theme={theme}
        onShowToast={showToast}
        initialUrl={bookmarkletPrefill.url}
        initialTitle={bookmarkletPrefill.title}
      />

      {/* Command Palette (Ctrl+K) */}
      <CommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        allLinks={allLinks}
        collections={collections}
        onSelectLink={(item) => setDrawerItem(item)}
        onSelectView={(view) => {
          setActiveView(view);
          setFilters(INITIAL_FILTERS);
        }}
        onSelectCollection={(idx) => {
          setActiveView('collection');
          setActiveCollectionId(idx);
          setFilters(INITIAL_FILTERS);
        }}
        onOpenAddModal={() => setIsAddModalOpen(true)}
        onToggleTheme={handleToggleTheme}
        theme={theme}
      />

      {/* Add New Collection Modal */}
      {isAddCollectionModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.6)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 110,
          }}
          onClick={() => setIsAddCollectionModalOpen(false)}
        >
          <div
            style={{
              backgroundColor: isDark ? colors.bgSecondary : '#ffffff',
              border: `1px solid ${colors.border}`,
              borderRadius: '16px',
              padding: '24px',
              maxWidth: '380px',
              width: '90%',
              boxShadow: colors.shadowLg,
              animation: 'scaleUp 0.15s cubic-bezier(0.16, 1, 0.3, 1) forwards',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
              <FolderPlus size={18} style={{ color: colors.accent }} />
              <h3 style={{ margin: 0, fontSize: '16px', fontWeight: '600', color: colors.text }}>
                New Collection
              </h3>
            </div>
            <form onSubmit={handleCreateCollection}>
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
                  Collection Name *
                </label>
                <input
                  type="text"
                  autoFocus
                  placeholder="e.g. Design Inspiration, AI Tools..."
                  value={newCollectionName}
                  onChange={(e) => setNewCollectionName(e.target.value)}
                  required
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                    border: `1px solid ${colors.border}`,
                    color: colors.text,
                    fontSize: '13.5px',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
                  Description (optional)
                </label>
                <input
                  type="text"
                  placeholder="Brief summary of what goes in here..."
                  value={newCollectionDesc}
                  onChange={(e) => setNewCollectionDesc(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                    border: `1px solid ${colors.border}`,
                    color: colors.text,
                    fontSize: '13px',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              <div style={{ marginBottom: '14px' }}>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
                  Parent Folder (optional)
                </label>
                <select
                  data-testid="new-collection-parent-select"
                  value={newCollectionParentId}
                  onChange={(e) => setNewCollectionParentId(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                    border: `1px solid ${colors.border}`,
                    color: colors.text,
                    fontSize: '13px',
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                >
                  <option value="">None (Top-level folder)</option>
                  {buildCollectionTreeList(collections)
                    .filter((item) => Boolean(item.collection?.id))
                    .map(({ collection: col, depth }) => (
                      <option key={col.id} value={String(col.id)}>
                        {`${depth > 0 ? `${'— '.repeat(Math.min(depth, 4))}` : ''}${col.collectionName || col.name}`}
                      </option>
                    ))}
                </select>
              </div>

              <div style={{ marginBottom: '18px', padding: '10px 12px', borderRadius: '8px', backgroundColor: isDark ? colors.bgTertiary : '#f8fafc', border: `1px solid ${colors.border}` }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: '600', color: colors.text }}>
                  <input
                    type="checkbox"
                    checked={isNewCollectionPublic}
                    onChange={(e) => setIsNewCollectionPublic(e.target.checked)}
                    style={{ accentColor: colors.accent, width: '16px', height: '16px', cursor: 'pointer' }}
                  />
                  <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {isNewCollectionPublic ? <Globe size={15} style={{ color: '#10b981' }} /> : <Lock size={15} style={{ color: colors.textTertiary }} />}
                    Public to approved friends
                  </span>
                </label>
                <p style={{ margin: '4px 0 0 24px', fontSize: '11px', color: colors.textTertiary, lineHeight: '1.4' }}>
                  {isNewCollectionPublic
                    ? 'Friends can view links in this collection that are also marked as public.'
                    : 'Private: Only visible to you. Friends cannot see this collection.'}
                </p>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button
                  type="button"
                  onClick={() => setIsAddCollectionModalOpen(false)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    border: `1px solid ${colors.border}`,
                    background: 'transparent',
                    color: colors.textSecondary,
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  style={{
                    padding: '8px 18px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: colors.accent,
                    color: '#ffffff',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Bulk Action Bar */}
      <BulkActionBar
        selectedIds={selectedLinkIds}
        allIds={displayedLinks.map(l => l.id).filter(Boolean)}
        links={displayedLinks}
        collections={collections}
        onSelectAll={() => setSelectedLinkIds(displayedLinks.map(l => l.id).filter(Boolean))}
        onClearSelection={() => setSelectedLinkIds([])}
        onExecuteAction={handleBulkAction}
        isLoading={isBulkExecuting}
      />

      {/* Mobile QR Code Modal */}
      <QrCodeModal
        isOpen={Boolean(qrModalItem)}
        onClose={() => setQrModalItem(null)}
        link={qrModalItem}
      />

      {/* Surprise Me / What to Read Next */}
      <SurpriseMeModal
        isOpen={isSurpriseMeOpen}
        onClose={() => setIsSurpriseMeOpen(false)}
        links={allLinks}
        onMarkRead={handleToggleWatched}
        onOpenDetail={(it) => setDrawerItem(it)}
        onBackfillThumbnail={handleBackfillThumbnail}
      />

      {/* 1-Click Bookmarklet Instructions */}
      <BookmarkletModal
        isOpen={isBookmarkletOpen}
        onClose={() => setIsBookmarkletOpen(false)}
      />

      {/* Import & Export Bookmarks Modal */}
      <ImportExportModal
        isOpen={isImportExportOpen}
        onClose={() => setIsImportExportOpen(false)}
        currentLinks={allLinks}
        collections={collections}
        theme={theme}
        onNotify={showToast}
        onImportComplete={async () => {
          try {
            const [cols, links] = await Promise.all([
              api.getCollections().catch(() => null),
              api.getLinks({ view: 'everything' }).catch(() => null)
            ]);
            if (cols) setCollections(cols);
            if (links) setDbLinks(links);
          } catch (err) {
            console.warn(err);
          }
        }}
      />

      {/* Friends & Social Sharing Modal */}
      <FriendsModal
        isOpen={isFriendsModalOpen}
        onClose={() => setIsFriendsModalOpen(false)}
        onSelectFriend={(friend) => {
          setIsFriendsModalOpen(false);
          handleSelectFriend(friend);
        }}
        onChatFriend={(friend) => {
          setIsFriendsModalOpen(false);
          setChatTargetFriend(friend || null);
          setChatSessionNonce((n) => n + 1);
          setActiveView('chat');
          setToast(null);
        }}
        onSaveFeedLink={(item) => {
          setIsFriendsModalOpen(false);
          handleSaveToMyCollection(item);
        }}
        theme={theme}
        onToast={showToast}
      />

      {/* Save to My Collection Modal */}
      <SaveToCollectionModal
        isOpen={Boolean(saveModalItem)}
        onClose={() => setSaveModalItem(null)}
        linkItem={saveModalItem}
        collections={collections}
        onSave={handleExecuteSaveToCollection}
        theme={theme}
      />

      {/* Personal Library AI Assistant Modal */}
      <LibraryAssistantModal
        isOpen={isAssistantOpen}
        onClose={() => setIsAssistantOpen(false)}
        links={allLinks}
        collections={collections}
        onSelectLink={(selected) => setDrawerItem(selected)}
        theme={theme}
      />

      {/* Toast Notification Container */}
      <Toast
        toast={toast}
        onClose={() => {
          if (toastTimerRef.current) {
            clearTimeout(toastTimerRef.current);
            toastTimerRef.current = null;
          }
          setToast(null);
        }}
        theme={theme}
      />
    </div>
  );
}