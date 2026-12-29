import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  MessageSquare,
  Send,
  Users,
  ChevronRight,
  Search,
  BookmarkPlus,
  ExternalLink,
  X,
  Check,
  CheckCheck,
  Loader2,
  Wifi,
  WifiOff,
  Link2
} from 'lucide-react';
import { themes } from '../utils/themes';
import { api } from '../utils/api';
import { toSafeHttpUrl, getDomainName, getFaviconUrl } from '../utils/linkUtils';

function formatMessageTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export const ChatComingSoonPage = ({
  onBack,
  onOpenFriends,
  currentUser,
  allLinks = [],
  initialFriend = null,
  hubConnection,
  hubStatus = 'disconnected',
  onSubscribeChatEvents,
  onUnreadCountChange,
  onShowToast,
  theme = 'dark',
}) => {
  const colors = themes[theme] || themes.dark;
  const isDark = theme === 'dark';

  const [conversations, setConversations] = useState([]);
  const [conversationsLoaded, setConversationsLoaded] = useState(false);
  const [conversationsError, setConversationsError] = useState('');
  const [selectedFriendId, setSelectedFriendId] = useState(() => initialFriend?.id ?? null);
  const [messages, setMessages] = useState([]);
  const [loadedThreadForId, setLoadedThreadForId] = useState(null);
  const [friendSearch, setFriendSearch] = useState('');
  const [composerText, setComposerText] = useState('');
  const [attachedLink, setAttachedLink] = useState(null);
  const [showLinkPicker, setShowLinkPicker] = useState(false);
  const [linkFilter, setLinkFilter] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [typingByFriend, setTypingByFriend] = useState({});

  const messagesEndRef = useRef(null);
  const selectedFriendIdRef = useRef(selectedFriendId);
  const typingTimerRef = useRef(null);

  useEffect(() => {
    selectedFriendIdRef.current = selectedFriendId;
  }, [selectedFriendId]);

  const recalcAndPublishUnread = (convList) => {
    const total = convList.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    onUnreadCountChange?.(total);
  };

  // Load confirmed friend conversations on mount (falling back cleanly to confirmed friends list if chat sync fails)
  useEffect(() => {
    let mounted = true;
    const mergeInitialFriend = (rows) => {
      if (!initialFriend?.id) return rows;
      if (rows.some((r) => r.friendId === initialFriend.id)) return rows;
      return [
        {
          friendId: initialFriend.id,
          username: initialFriend.username,
          name: initialFriend.name || initialFriend.username,
          avatarUrl: initialFriend.avatarUrl || null,
          unreadCount: 0,
          lastMessage: null,
          lastMessageAt: null,
          lastSenderId: null,
        },
        ...rows,
      ];
    };

    api.getChatConversations()
      .then((list) => {
        if (!mounted) return;
        const rows = mergeInitialFriend(Array.isArray(list) ? list : []);
        setConversations(rows);
        setConversationsError('');
        setConversationsLoaded(true);
        recalcAndPublishUnread(rows);
        if (rows.length > 0) {
          setSelectedFriendId((prev) => prev ?? initialFriend?.id ?? rows[0].friendId);
        }
      })
      .catch(async (err) => {
        if (!mounted) return;
        try {
          const fallbackFriends = await api.getFriends().catch(() => []);
          if (!mounted) return;
          const mapped = mergeInitialFriend(
            (Array.isArray(fallbackFriends) ? fallbackFriends : []).map((f) => ({
              friendId: f.id,
              username: f.username,
              name: f.name || f.username,
              avatarUrl: f.avatarUrl || null,
              unreadCount: 0,
              lastMessage: null,
              lastMessageAt: null,
              lastSenderId: null,
            }))
          );
          setConversations(mapped);
          setConversationsError(
            err?.message || 'Chat history endpoint unavailable. Restart LinkCollect server and refresh if messages do not load.'
          );
          if (mapped.length > 0) {
            setSelectedFriendId((prev) => prev ?? initialFriend?.id ?? mapped[0].friendId);
          }
        } finally {
          if (mounted) setConversationsLoaded(true);
        }
      });

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load messages for selected friend + mark unread messages as read
  useEffect(() => {
    if (!selectedFriendId) return;
    let mounted = true;

    api.getChatMessages(selectedFriendId, 60)
      .then(async (rows) => {
        if (!mounted) return;
        const list = Array.isArray(rows) ? rows : [];
        setMessages(list);
        setLoadedThreadForId(selectedFriendId);

        const hasUnreadIncoming = list.some(
          (m) => m.senderId === selectedFriendId && !m.isRead
        );
        if (hasUnreadIncoming) {
          try {
            if (hubConnection?.state === 'Connected') {
              await hubConnection.invoke('MarkAsRead', selectedFriendId);
            } else {
              await api.markChatRead(selectedFriendId);
            }
          } catch {
            // silent fallback
          }
          if (mounted) {
            setConversations((prev) => {
              const next = prev.map((c) =>
                c.friendId === selectedFriendId ? { ...c, unreadCount: 0 } : c
              );
              recalcAndPublishUnread(next);
              return next;
            });
          }
        }
      })
      .catch(() => {
        if (mounted) {
          setMessages([]);
          setLoadedThreadForId(selectedFriendId);
        }
      });

    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFriendId]);

  // Subscribe to real-time SignalR chat events via asynchronous callback registration
  useEffect(() => {
    if (!onSubscribeChatEvents) return undefined;

    return onSubscribeChatEvents((event) => {
      if (!event) return;
      if (event.type === 'message' && event.payload) {
        const msg = event.payload;
        const myId = currentUser?.id;
        const peerId = msg.senderId === myId ? msg.receiverId : msg.senderId;
        const activePeer = selectedFriendIdRef.current;

        if (peerId === activePeer) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          if (msg.senderId === peerId && hubConnection?.state === 'Connected') {
            hubConnection.invoke('MarkAsRead', peerId).catch(() => {});
          }
        }

        setConversations((prev) => {
          const preview = msg.content || msg.sharedTitle || msg.sharedUrl || '';
          let found = false;
          const next = prev.map((c) => {
            if (c.friendId !== peerId) return c;
            found = true;
            const shouldIncrementUnread = msg.senderId === peerId && activePeer !== peerId;
            return {
              ...c,
              lastMessage: preview,
              lastMessageAt: msg.createdAt,
              lastSenderId: msg.senderId,
              unreadCount: activePeer === peerId ? 0 : (c.unreadCount || 0) + (shouldIncrementUnread ? 1 : 0),
            };
          });
          if (!found) {
            next.unshift({
              friendId: peerId,
              username: msg.senderUsername || 'friend',
              name: msg.senderName || msg.senderUsername || 'Friend',
              avatarUrl: msg.senderAvatarUrl || null,
              lastMessage: preview,
              lastMessageAt: msg.createdAt,
              lastSenderId: msg.senderId,
              unreadCount: msg.senderId === peerId && activePeer !== peerId ? 1 : 0,
            });
          }
          next.sort((a, b) => new Date(b.lastMessageAt || 0) - new Date(a.lastMessageAt || 0));
          recalcAndPublishUnread(next);
          return next;
        });
      } else if (event.type === 'read' && event.payload) {
        const { readerId } = event.payload;
        if (readerId === selectedFriendIdRef.current) {
          setMessages((prev) => prev.map((m) => (m.receiverId === readerId ? { ...m, isRead: true } : m)));
        }
      } else if (event.type === 'typing' && event.payload) {
        const { userId, isTyping } = event.payload;
        setTypingByFriend((prev) => ({ ...prev, [userId]: Boolean(isTyping) }));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onSubscribeChatEvents, currentUser?.id, hubConnection]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, selectedFriendId]);

  const activeFriend = useMemo(
    () => conversations.find((c) => c.friendId === selectedFriendId) || null,
    [conversations, selectedFriendId]
  );

  const filteredConversations = useMemo(() => {
    const q = friendSearch.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        (c.name || '').toLowerCase().includes(q) ||
        (c.username || '').toLowerCase().includes(q)
    );
  }, [conversations, friendSearch]);

  const pickerLinks = useMemo(() => {
    const clean = allLinks.filter((l) => l && !l.isDeleted && l.url);
    const q = linkFilter.trim().toLowerCase();
    if (!q) return clean.slice(0, 8);
    return clean
      .filter(
        (l) =>
          (l.title || '').toLowerCase().includes(q) ||
          (l.domain || '').toLowerCase().includes(q) ||
          (l.url || '').toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [allLinks, linkFilter]);

  const handleComposerChange = (value) => {
    setComposerText(value);
    if (hubConnection?.state === 'Connected' && selectedFriendId) {
      hubConnection.invoke('SendTyping', selectedFriendId, value.length > 0).catch(() => {});
      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      if (value.length > 0) {
        typingTimerRef.current = setTimeout(() => {
          hubConnection.invoke('SendTyping', selectedFriendId, false).catch(() => {});
        }, 1800);
      }
    }
  };

  const handleSendMessage = async (e) => {
    e?.preventDefault();
    if (!selectedFriendId || isSending) return;
    const text = composerText.trim();
    if (!text && !attachedLink?.url) return;

    setIsSending(true);
    const payload = {
      receiverId: selectedFriendId,
      content: text,
      sharedLinkId: attachedLink?.id || null,
      sharedUrl: attachedLink?.url || null,
      sharedTitle: attachedLink?.title || null,
    };

    try {
      let sent;
      if (hubConnection?.state === 'Connected') {
        sent = await hubConnection.invoke('SendMessage', payload);
        hubConnection.invoke('SendTyping', selectedFriendId, false).catch(() => {});
      } else {
        sent = await api.sendChatMessage(payload);
      }

      if (sent) {
        setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
        setConversations((prev) =>
          prev.map((c) =>
            c.friendId === selectedFriendId
              ? {
                  ...c,
                  lastMessage: sent.content || sent.sharedTitle || sent.sharedUrl,
                  lastMessageAt: sent.createdAt,
                  lastSenderId: sent.senderId,
                }
              : c
          )
        );
      }
      setComposerText('');
      setAttachedLink(null);
      setShowLinkPicker(false);
    } catch (err) {
      onShowToast?.(err?.message || 'Unable to send message.', 'error');
    } finally {
      setIsSending(false);
    }
  };

  const isLoadingThread = Boolean(selectedFriendId) && loadedThreadForId !== selectedFriendId;

  return (
    <div
      data-testid="friend-chat-workspace"
      style={{
        flex: 1,
        minHeight: 0,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        padding: '20px 24px 24px 24px',
        backgroundColor: colors.bg,
        boxSizing: 'border-box',
        fontFamily: 'var(--font-sans)',
      }}
    >
      {/* Top Breadcrumb & Status Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '16px',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: colors.textSecondary, marginBottom: '4px' }}>
            <button
              type="button"
              onClick={onBack}
              style={{ background: 'none', border: 'none', padding: 0, color: colors.textSecondary, cursor: 'pointer', fontSize: 'inherit' }}
            >
              Workspace
            </button>
            <ChevronRight size={13} />
            <span style={{ color: colors.text, fontWeight: '600' }}>Friend Chat</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: '22px', fontWeight: '700', color: colors.text }}>
              Friend Chat &amp; Link Sharing
            </h1>
            <span
              data-testid="chat-hub-status"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '5px',
                fontSize: '11px',
                fontWeight: '700',
                padding: '3px 9px',
                borderRadius: '999px',
                backgroundColor: hubStatus === 'connected' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.14)',
                color: hubStatus === 'connected' ? '#10b981' : '#f59e0b',
                border: `1px solid ${hubStatus === 'connected' ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
              }}
            >
              {hubStatus === 'connected' ? <Wifi size={11} /> : <WifiOff size={11} />}
              <span>{hubStatus === 'connected' ? 'SignalR Live' : 'REST Sync'}</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenFriends}
          className="lg-icon-btn"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 15px',
            borderRadius: '9999px',
            color: colors.text,
            fontSize: '12.5px',
            fontWeight: '600',
            cursor: 'pointer',
          }}
        >
          <Users size={14} color={colors.accent} />
          <span>Manage Friends</span>
        </button>
      </div>

      {/* Main Split Liquid Glass Chat Container */}
      <div
        className="lg-surface"
        style={{
          flex: 1,
          minHeight: 0,
          display: 'grid',
          gridTemplateColumns: 'minmax(240px, 300px) 1fr',
          borderRadius: '28px',
          overflow: 'hidden',
        }}
      >
        {/* Left Pane: Friend Conversations */}
        <div
          style={{
            borderRight: `1px solid ${colors.borderLight}`,
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
            backgroundColor: isDark ? 'rgba(255,255,255,0.025)' : 'rgba(255,255,255,0.28)',
          }}
        >
          <div style={{ padding: '12px', borderBottom: `1px solid ${colors.borderLight}` }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={14} style={{ position: 'absolute', left: '12px', color: colors.textTertiary }} />
              <input
                type="text"
                placeholder="Search friends..."
                value={friendSearch}
                onChange={(e) => setFriendSearch(e.target.value)}
                className="lg-input"
                style={{
                  width: '100%',
                  padding: '8px 12px 8px 34px',
                  borderRadius: '9999px',
                  color: colors.text,
                  fontSize: '12.5px',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '8px' }}>
            {conversationsError && (
              <div
                style={{
                  marginBottom: '8px',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid rgba(245, 158, 11, 0.35)',
                  backgroundColor: 'rgba(245, 158, 11, 0.1)',
                  color: '#f59e0b',
                  fontSize: '11.5px',
                  lineHeight: '1.4',
                }}
              >
                {conversationsError}
              </div>
            )}
            {!conversationsLoaded ? (
              <div style={{ padding: '24px', textAlign: 'center', color: colors.textSecondary, fontSize: '12.5px' }}>
                Loading conversations...
              </div>
            ) : filteredConversations.length === 0 ? (
              <div style={{ padding: '28px 14px', textAlign: 'center' }}>
                <MessageSquare size={28} style={{ color: colors.textTertiary, margin: '0 auto 8px' }} />
                <p style={{ margin: '0 0 12px', fontSize: '12.5px', color: colors.textSecondary }}>
                  {conversations.length === 0
                    ? 'Add confirmed friends to start chatting and exchanging bookmarks in real time.'
                    : 'No friends matched your search.'}
                </p>
                {conversations.length === 0 && (
                  <button
                    type="button"
                    onClick={onOpenFriends}
                    className="lg-btn-emerald"
                    style={{
                      padding: '8px 16px',
                      borderRadius: '9999px',
                      fontSize: '12.5px',
                      fontWeight: '600',
                      cursor: 'pointer',
                    }}
                  >
                    Find Friends
                  </button>
                )}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const isSelected = conv.friendId === selectedFriendId;
                return (
                  <button
                    key={conv.friendId}
                    type="button"
                    data-testid={`chat-conv-${conv.username}`}
                    onClick={() => setSelectedFriendId(conv.friendId)}
                    className={isSelected ? 'lg-pill-active' : undefined}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '10px 12px',
                      marginBottom: '5px',
                      borderRadius: '16px',
                      border: '1px solid transparent',
                      backgroundColor: isSelected ? undefined : 'transparent',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '10px',
                      cursor: 'pointer',
                      transition: 'all 0.18s ease',
                    }}
                  >
                    <div
                      style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        background: isDark
                          ? 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.08) 100%)'
                          : 'linear-gradient(180deg, #1E2128 0%, #090A0E 100%)',
                        border: `1px solid ${isDark ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.2)'}`,
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: '700',
                        fontSize: '14px',
                        flexShrink: 0,
                      }}
                    >
                      {(conv.name || conv.username || 'F').charAt(0).toUpperCase()}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                        <span style={{ fontSize: '13px', fontWeight: '600', color: colors.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {conv.name || conv.username}
                        </span>
                        {conv.unreadCount > 0 && (
                          <span
                            data-testid="chat-conv-unread"
                            style={{
                              minWidth: '18px',
                              height: '18px',
                              borderRadius: '9px',
                              padding: '0 5px',
                              backgroundColor: '#ef4444',
                              color: '#ffffff',
                              fontSize: '10.5px',
                              fontWeight: '700',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {conv.unreadCount}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '11.5px', color: colors.textTertiary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {typingByFriend[conv.friendId]
                          ? 'Typing...'
                          : (conv.lastMessage || `@${conv.username}`)}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Pane: Active Message Thread */}
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
          {!activeFriend ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '32px', textAlign: 'center', color: colors.textSecondary }}>
              <MessageSquare size={36} style={{ color: colors.textTertiary, marginBottom: '10px' }} />
              <h3 style={{ margin: '0 0 6px', fontSize: '16px', color: colors.text }}>Select a friend to start chatting</h3>
              <p style={{ margin: 0, fontSize: '13px', maxWidth: '340px' }}>
                Direct messages stay private between confirmed friends, with instant SignalR delivery and bookmark sharing.
              </p>
            </div>
          ) : (
            <>
              {/* Active Thread Header */}
              <div
                style={{
                  padding: '12px 18px',
                  borderBottom: `1px solid ${colors.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: '14.5px', fontWeight: '700', color: colors.text }}>
                    {activeFriend.name || activeFriend.username}
                  </div>
                  <div style={{ fontSize: '11.5px', color: colors.textTertiary }}>
                    @{activeFriend.username}
                    {typingByFriend[activeFriend.friendId] && (
                      <span style={{ color: colors.accent, marginLeft: '8px', fontWeight: '600' }}>
                        typing...
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Scrollable Messages */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {isLoadingThread ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: colors.textSecondary, fontSize: '12.5px' }}>
                    <Loader2 size={16} className="animate-spin" style={{ margin: '0 auto 6px' }} />
                    <span>Loading messages...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div style={{ margin: 'auto', textAlign: 'center', color: colors.textTertiary, fontSize: '13px', maxWidth: '320px' }}>
                    No messages yet with @{activeFriend.username}. Say hello or attach a saved bookmark below!
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMine = msg.senderId === currentUser?.id;
                    const safeSharedHref = toSafeHttpUrl(msg.sharedUrl);
                    const sharedDomain = safeSharedHref ? getDomainName(safeSharedHref) : '';
                    const sharedFavicon = safeSharedHref ? getFaviconUrl(safeSharedHref) : null;

                    return (
                      <div
                        key={msg.id}
                        data-testid="chat-message-item"
                        style={{
                          alignSelf: isMine ? 'flex-end' : 'flex-start',
                          maxWidth: '72%',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: isMine ? 'flex-end' : 'flex-start',
                          gap: '4px',
                        }}
                      >
                        <div
                          style={{
                            padding: '10px 14px',
                            borderRadius: isMine ? '20px 20px 6px 20px' : '20px 20px 20px 6px',
                            background: isMine
                              ? (isDark
                                  ? 'linear-gradient(180deg, rgba(52, 211, 153, 0.94) 0%, rgba(34, 197, 94, 0.88) 100%)'
                                  : 'linear-gradient(180deg, #22C55E 0%, #16A34A 100%)')
                              : (isDark ? 'rgba(255,255,255,0.09)' : 'rgba(255,255,255,0.78)'),
                            color: isMine ? (isDark ? '#052010' : '#ffffff') : colors.text,
                            fontSize: '13.5px',
                            fontWeight: isMine ? '500' : '400',
                            lineHeight: '1.45',
                            border: isMine
                              ? '1px solid rgba(167, 243, 208, 0.65)'
                              : `1px solid ${colors.border}`,
                            boxShadow: isMine
                              ? 'inset 0 1px 0 rgba(255,255,255,0.45), 0 6px 18px -6px rgba(48, 209, 88, 0.45)'
                              : (isDark ? 'inset 0 1px 0 rgba(255,255,255,0.14)' : 'inset 0 1px 0 rgba(255,255,255,0.9)'),
                          }}
                        >
                          {msg.content && <div>{msg.content}</div>}
                          {safeSharedHref && (
                            <a
                              href={safeSharedHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                marginTop: msg.content ? '8px' : '0',
                                padding: '8px 10px',
                                borderRadius: '9px',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '8px',
                                textDecoration: 'none',
                                backgroundColor: isDark ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.9)',
                                color: isMine && isDark ? '#ffffff' : colors.text,
                                border: `1px solid ${colors.border}`,
                              }}
                            >
                              {sharedFavicon ? (
                                <img src={sharedFavicon} alt="" style={{ width: '16px', height: '16px', borderRadius: '4px', flexShrink: 0 }} />
                              ) : (
                                <Link2 size={14} />
                              )}
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ fontSize: '12px', fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {msg.sharedTitle || sharedDomain}
                                </div>
                                <div style={{ fontSize: '10.5px', opacity: 0.8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {sharedDomain}
                                </div>
                              </div>
                              <ExternalLink size={12} />
                            </a>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10.5px', color: colors.textTertiary }}>
                          <span>{formatMessageTime(msg.createdAt)}</span>
                          {isMine && (
                            msg.isRead ? <CheckCheck size={12} color={colors.accent} /> : <Check size={12} />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Inline Shared Link Preview & Library Picker */}
              {attachedLink && (
                <div
                  style={{
                    margin: '0 16px 8px',
                    padding: '8px 12px',
                    borderRadius: '10px',
                    border: `1px solid ${colors.border}`,
                    backgroundColor: isDark ? 'rgba(99,102,241,0.12)' : '#eef2ff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    fontSize: '12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0, color: colors.text }}>
                    <Link2 size={14} color={colors.accent} />
                    <span style={{ fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Sharing: {attachedLink.title || attachedLink.url}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAttachedLink(null)}
                    aria-label="Remove attached bookmark"
                    style={{ background: 'none', border: 'none', color: colors.textTertiary, cursor: 'pointer' }}
                  >
                    <X size={14} />
                  </button>
                </div>
              )}

              {showLinkPicker && (
                <div
                  data-testid="chat-link-picker"
                  className="lg-surface-elevated"
                  style={{
                    margin: '0 16px 8px',
                    padding: '10px',
                    borderRadius: '20px',
                    maxHeight: '190px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <input
                      type="text"
                      placeholder="Filter your saved bookmarks to share..."
                      value={linkFilter}
                      onChange={(e) => setLinkFilter(e.target.value)}
                      className="lg-input"
                      style={{
                        flex: 1,
                        padding: '6px 12px',
                        borderRadius: '9999px',
                        color: colors.text,
                        fontSize: '12px',
                        outline: 'none',
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowLinkPicker(false)}
                      style={{ background: 'none', border: 'none', color: colors.textTertiary, cursor: 'pointer' }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                  <div style={{ overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {pickerLinks.length === 0 ? (
                      <div style={{ fontSize: '11.5px', color: colors.textTertiary, padding: '6px' }}>
                        No saved links match that filter.
                      </div>
                    ) : (
                      pickerLinks.map((lnk) => (
                        <button
                          key={lnk.id || lnk.url}
                          type="button"
                          onClick={() => {
                            setAttachedLink(lnk);
                            setShowLinkPicker(false);
                          }}
                          style={{
                            textAlign: 'left',
                            padding: '6px 8px',
                            borderRadius: '7px',
                            border: 'none',
                            backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#ffffff',
                            color: colors.text,
                            fontSize: '12px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                          }}
                        >
                          <span style={{ fontWeight: '600', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {lnk.title || lnk.url}
                          </span>
                          <span style={{ fontSize: '11px', color: colors.textTertiary, flexShrink: 0 }}>
                            {lnk.domain || getDomainName(lnk.url)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={handleSendMessage}
                style={{
                  padding: '12px 16px',
                  borderTop: `1px solid ${colors.borderLight}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.38)',
                }}
              >
                <button
                  type="button"
                  data-testid="chat-attach-link-btn"
                  title="Attach a saved bookmark"
                  onClick={() => setShowLinkPicker((v) => !v)}
                  className={showLinkPicker || attachedLink ? 'lg-pill-active' : 'lg-icon-btn'}
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '9999px',
                    color: showLinkPicker || attachedLink ? colors.accent : colors.textSecondary,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <BookmarkPlus size={16} />
                </button>
                <input
                  type="text"
                  data-testid="chat-composer-input"
                  placeholder={`Message @${activeFriend.username}...`}
                  value={composerText}
                  onChange={(e) => handleComposerChange(e.target.value)}
                  className="lg-input"
                  style={{
                    flex: 1,
                    padding: '10px 16px',
                    borderRadius: '9999px',
                    color: colors.text,
                    fontSize: '13.5px',
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  data-testid="chat-send-btn"
                  disabled={isSending || (!composerText.trim() && !attachedLink)}
                  className="lg-btn-emerald"
                  style={{
                    padding: '10px 18px',
                    borderRadius: '9999px',
                    fontSize: '13px',
                    fontWeight: '600',
                    cursor: isSending || (!composerText.trim() && !attachedLink) ? 'not-allowed' : 'pointer',
                    opacity: isSending || (!composerText.trim() && !attachedLink) ? 0.5 : 1,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Send size={14} />
                  <span>Send</span>
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
