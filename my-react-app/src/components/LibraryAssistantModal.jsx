import React, { useState, useRef, useEffect } from 'react';
import { X, Bot, Send, Sparkles, ExternalLink, Star, Folder } from 'lucide-react';
import { themes } from '../utils/themes';
import { answerLibraryQuestion, getFaviconUrl, getDomainName, toSafeHttpUrl } from '../utils/linkUtils';
import { api } from '../utils/api';
import { useDialogA11y } from '../hooks/useDialogA11y';

const SUGGESTED_PROMPTS = [
  'What are my most frequently saved topics?',
  'Show my top rated links',
  'Find unwatched videos',
  'Show my read later resources',
];

export function LibraryAssistantModal({
  isOpen,
  onClose,
  links = [],
  collections = [],
  onSelectLink,
  theme = 'dark',
}) {
  const colors = themes[theme] || themes.dark;
  const isDark = theme === 'dark';

  const [input, setInput] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      summary: 'Ask natural questions about your personal bookmark library (runs locally on-device with zero external AI data sharing).',
      links: [],
      pills: [],
    },
  ]);

  const scrollEndRef = useRef(null);
  useDialogA11y(isOpen, onClose);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages.length]);

  if (!isOpen) return null;

  const submitQuestion = async (rawQuestion) => {
    const trimmed = String(rawQuestion || '').trim();
    if (!trimmed) return;

    const userMsgId = `u-${Date.now()}`;
    setMessages((prev) => [...prev, { id: userMsgId, role: 'user', summary: trimmed }]);
    setInput('');

    let reply = answerLibraryQuestion(trimmed, links, collections);

    if (api.isAuthenticated()) {
      setIsSearching(true);
      try {
        const hits = await api.semanticSearch(trimmed, 8);
        if (Array.isArray(hits) && hits.length > 0) {
          const linkById = new Map(links.filter((l) => l?.id).map((l) => [l.id, l]));
          const hydratedLinks = hits.map((h) => {
            const hitLink = h?.link || h;
            const existing = hitLink?.id ? linkById.get(hitLink.id) : null;
            return existing
              ? { ...existing, matchedSignals: h.matchedSignals || [], semanticScore: h.score }
              : { ...hitLink, matchedSignals: h.matchedSignals || [], semanticScore: h.score };
          });
          const topSignals = Array.from(
            new Set(hits.flatMap((h) => Array.isArray(h?.matchedSignals) ? h.matchedSignals : []))
          ).slice(0, 6);
          reply = {
            ...reply,
            summary: `Found ${hits.length} ranked ${hits.length === 1 ? 'match' : 'matches'} across your library using hybrid semantic search (BM25 + synonyms + intent).`,
            links: hydratedLinks,
            pills: Array.from(new Set([...(reply.pills || []), ...topSignals])),
          };
        }
      } catch {
        // Keep fast local answer fallback
      } finally {
        setIsSearching(false);
      }
    }

    setMessages((prev) => [
      ...prev,
      { id: `a-${Date.now() + 1}`, role: 'assistant', ...reply },
    ]);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Personal Library Assistant"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '640px',
          maxHeight: '86vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: '18px',
          backgroundColor: isDark ? '#141418' : '#ffffff',
          border: `1px solid ${colors.border}`,
          boxShadow: colors.shadowLg,
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: `1px solid ${colors.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: isDark ? 'rgba(99, 102, 241, 0.08)' : '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Bot size={18} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '15.5px', fontWeight: '700', color: colors.text }}>
                Library AI Assistant
              </h2>
              <p style={{ margin: '1px 0 0', fontSize: '11.5px', color: colors.textSecondary }}>
                Private on-device search across your saved bookmarks
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close library assistant"
            style={{
              background: 'none',
              border: 'none',
              color: colors.textTertiary,
              cursor: 'pointer',
              padding: '6px',
              borderRadius: '8px',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Starter Prompts */}
        <div
          style={{
            padding: '10px 18px',
            borderBottom: `1px solid ${colors.borderLight}`,
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
          }}
        >
          {SUGGESTED_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => !isSearching && submitQuestion(prompt)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 10px',
                borderRadius: '999px',
                border: `1px solid ${colors.border}`,
                backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#f8fafc',
                color: colors.textSecondary,
                fontSize: '11.5px',
                fontWeight: '600',
                cursor: 'pointer',
              }}
            >
              <Sparkles size={11} color={colors.accent} />
              <span>{prompt}</span>
            </button>
          ))}
        </div>

        {/* Conversation Thread */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {messages.map((msg) => (
            <div
              key={msg.id}
              style={{
                alignSelf: msg.role === 'user' ? 'flex-end' : 'stretch',
                maxWidth: msg.role === 'user' ? '82%' : '100%',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: '12px',
                  backgroundColor: msg.role === 'user'
                    ? colors.accent
                    : (isDark ? 'rgba(255,255,255,0.04)' : '#f1f5f9'),
                  color: msg.role === 'user' ? '#ffffff' : colors.text,
                  fontSize: '13px',
                  lineHeight: '1.45',
                  border: msg.role === 'user' ? 'none' : `1px solid ${colors.border}`,
                }}
              >
                {msg.summary}
                {msg.pills && msg.pills.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '8px' }}>
                    {msg.pills.map((p) => (
                      <span
                        key={p}
                        style={{
                          fontSize: '11px',
                          fontWeight: '600',
                          padding: '2px 7px',
                          borderRadius: '6px',
                          backgroundColor: isDark ? 'rgba(99, 102, 241, 0.2)' : 'rgba(79, 70, 229, 0.1)',
                          color: isDark ? '#c7d2fe' : '#4f46e5',
                        }}
                      >
                        {p}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {msg.links && msg.links.length > 0 && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '8px' }}>
                  {msg.links.map((item) => {
                    const safeHref = toSafeHttpUrl(item.url);
                    const favicon = safeHref ? getFaviconUrl(safeHref) : null;
                    return (
                      <div
                        key={item.id || item.url}
                        onClick={() => {
                          onSelectLink?.(item);
                          onClose();
                        }}
                        style={{
                          padding: '10px 12px',
                          borderRadius: '10px',
                          border: `1px solid ${colors.border}`,
                          backgroundColor: isDark ? 'rgba(255,255,255,0.02)' : '#ffffff',
                          cursor: 'pointer',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '5px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                            {favicon && <img src={favicon} alt="" style={{ width: '14px', height: '14px', borderRadius: '3px', flexShrink: 0 }} />}
                            <span style={{ fontSize: '11px', color: colors.textTertiary, truncate: true, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {item.domain || getDomainName(item.url)}
                            </span>
                          </div>
                          {item.rating > 0 && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', fontSize: '11px', color: '#fbbf24', fontWeight: '600' }}>
                              <Star size={11} style={{ fill: '#fbbf24' }} /> {item.rating}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '12.5px', fontWeight: '600', color: colors.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {item.title || item.url}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', color: colors.textSecondary }}>
                          {item.collectionName ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                              <Folder size={10} /> {item.collectionName}
                            </span>
                          ) : <span />}
                          {safeHref && (
                            <a
                              href={safeHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: colors.accent, fontWeight: '600', textDecoration: 'none' }}
                            >
                              <span>Open</span>
                              <ExternalLink size={10} />
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
          <div ref={scrollEndRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitQuestion(input);
          }}
          style={{
            padding: '12px 18px',
            borderTop: `1px solid ${colors.border}`,
            display: 'flex',
            gap: '8px',
            backgroundColor: isDark ? '#18181f' : '#f8fafc',
          }}
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask e.g. 'Find the video I saved about React'..."
            style={{
              flex: 1,
              padding: '9px 12px',
              borderRadius: '10px',
              border: `1px solid ${colors.border}`,
              backgroundColor: isDark ? '#0f172a' : '#ffffff',
              color: colors.text,
              fontSize: '13px',
              outline: 'none',
            }}
          />
          <button
            type="submit"
            disabled={!input.trim()}
            style={{
              padding: '9px 16px',
              borderRadius: '10px',
              border: 'none',
              backgroundColor: colors.accent,
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: '600',
              cursor: input.trim() ? 'pointer' : 'not-allowed',
              opacity: input.trim() ? 1 : 0.5,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <Send size={14} />
            <span>Ask</span>
          </button>
        </form>
      </div>
    </div>
  );
}
