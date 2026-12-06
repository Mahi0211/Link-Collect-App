import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  ExternalLink,
  Copy,
  Check,
  Heart,
  Clock,
  Archive,
  Trash2,
  Tag,
  BookOpen,
  Calendar,
  Layers,
  Sparkles,
  Star,
  CheckCircle,
  Eye,
  Flame,
  Globe,
  Lock,
  Unlock,
  Plus,
  Minus,
  RotateCcw,
  QrCode,
  Activity,
  FileText,
  Loader2,
  AlertTriangle
} from 'lucide-react';
import { themes } from '../utils/themes';
import { getFaviconUrl, getDomainName, getLinkPreviewData, getRelatedSavedLinks, toSafeHttpUrl } from '../utils/linkUtils';
import { useDialogA11y } from '../hooks/useDialogA11y';
import { StarRating } from './StarRating';
import { api } from '../utils/api';

export const LinkDetailDrawer = ({
  item,
  isOpen,
  onClose,
  collections = [],
  allLinks = [],
  onSelectLink,
  onUpdateItem,
  onDeleteItem,
  theme = 'dark',
  onShowToast,
  onShowQr,
  onStatusChecked,
  onSummaryGenerated
}) => {
  const colors = themes[theme] || themes.dark;
  const isDark = theme === 'dark';

  const [title, setTitle] = useState(item?.title || '');
  const [url, setUrl] = useState(item?.url || '');
  const [collectionName, setCollectionName] = useState(item?.collectionName || '');
  const [notes, setNotes] = useState(item?.notes || '');
  const [tags, setTags] = useState(item?.customTags || []);
  const [tagInput, setTagInput] = useState('');
  const [isFavorite, setIsFavorite] = useState(item?.isFavorite || false);
  const [isReadLater, setIsReadLater] = useState(item?.isReadLater || false);
  const [isPublic, setIsPublic] = useState(item?.isPublic || false);
  const [copied, setCopied] = useState(false);

  // New Rating, Watched & Review States
  const [rating, setRating] = useState(item?.rating || 0);
  const [review, setReview] = useState(item?.review || '');
  const [watched, setWatched] = useState(item?.watched || false);
  const [watchCount, setWatchCount] = useState(item?.watchCount || (item?.watched ? 1 : 0));
  const [rewatchWorthy, setRewatchWorthy] = useState(item?.rewatchWorthy || false);

  // Health check, Summarization, Markdown preview, and delete confirmation states
  const [healthStatus, setHealthStatus] = useState(null);
  const [isCheckingHealth, setIsCheckingHealth] = useState(false);
  const [summaryText, setSummaryText] = useState(item?.summary || '');
  const [keyTopics, setKeyTopics] = useState(Array.isArray(item?.keyTopics) ? item.keyTopics : []);
  const [summarizedAt, setSummarizedAt] = useState(item?.summarizedAt || null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [isMarkdownPreview, setIsMarkdownPreview] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const generateSummary = async (refresh = false) => {
    if (!item?.id || isSummarizing) return;
    setIsSummarizing(true);
    try {
      const res = await api.summarizeLink(item.id, refresh);
      if (res) {
        setSummaryText(res.summary || '');
        setKeyTopics(Array.isArray(res.keyTopics) ? res.keyTopics : []);
        setSummarizedAt(res.summarizedAt || new Date().toISOString());
        if (onSummaryGenerated) onSummaryGenerated(item.id, res);
        if (onShowToast) onShowToast(res.fromCache ? 'Loaded cached summary' : 'Extractive summary generated!');
      }
    } catch (err) {
      if (onShowToast) onShowToast(err?.message || 'Unable to summarize this page right now.');
    } finally {
      setIsSummarizing(false);
    }
  };

  useDialogA11y(isOpen && Boolean(item), onClose);

  const relatedLinks = useMemo(
    () => getRelatedSavedLinks(item, allLinks, 4),
    [item, allLinks]
  );

  const checkHealth = async () => {
    if (!url) return;
    setIsCheckingHealth(true);
    try {
      const res = await api.checkLinkStatus(url, item?.id || 0);
      setHealthStatus(res);
      if (item?.id && onStatusChecked) onStatusChecked(item.id, res);
      if (onShowToast) onShowToast(res.isAlive ? `Link is Active (${res.statusCode})` : `Link returned ${res.statusText}`);
    } catch {
      const fallback = { isAlive: false, statusText: 'Check Failed' };
      setHealthStatus(fallback);
      if (item?.id && onStatusChecked) onStatusChecked(item.id, fallback);
    } finally {
      setIsCheckingHealth(false);
    }
  };

  const renderSimpleMarkdown = (text) => {
    if (!text) return <span style={{ color: colors.textTertiary, fontStyle: 'italic' }}>No notes provided.</span>;
    const lines = text.split('\n');
    return lines.map((line, idx) => {
      if (line.startsWith('# ')) return <h4 key={idx} style={{ fontSize: '14px', fontWeight: 'bold', margin: '4px 0', color: colors.text }}>{line.slice(2)}</h4>;
      if (line.startsWith('## ')) return <h5 key={idx} style={{ fontSize: '13px', fontWeight: 'bold', margin: '3px 0', color: colors.text }}>{line.slice(3)}</h5>;
      if (line.startsWith('- ') || line.startsWith('* ')) {
        return (
          <div key={idx} style={{ display: 'flex', gap: '6px', alignItems: 'flex-start', margin: '2px 0' }}>
            <span style={{ color: colors.accent, fontWeight: 'bold' }}>•</span>
            <span>{line.slice(2)}</span>
          </div>
        );
      }
      return <p key={idx} style={{ margin: '2px 0', minHeight: '18px' }}>{line || '\u00A0'}</p>;
    });
  };

  useEffect(() => {
    if (item && isOpen) {
      setTitle(item.title || '');
      setUrl(item.url || '');
      setCollectionName(item.collectionName || '');
      setNotes(item.notes || '');
      setTags(item.customTags || []);
      setIsFavorite(item.isFavorite || false);
      setIsReadLater(item.isReadLater || false);
      setIsPublic(item.isPublic || false);
      setRating(item.rating || 0);
      setReview(item.review || '');
      setWatched(item.watched || false);
      setWatchCount(item.watchCount || (item.watched ? 1 : 0));
      setRewatchWorthy(item.rewatchWorthy || false);
      setHealthStatus(
        item.isAlive !== null && item.isAlive !== undefined
          ? {
              linkId: item.id,
              url: item.url,
              isAlive: item.isAlive,
              statusCode: item.lastHttpStatus ?? (item.isAlive ? 200 : 0),
              statusText: item.isAlive
                ? 'Active'
                : (item.lastHttpStatus ? `HTTP ${item.lastHttpStatus}` : 'Unreachable'),
            }
          : null
      );
      setSummaryText(item.summary || '');
      setKeyTopics(Array.isArray(item.keyTopics) ? item.keyTopics : []);
      setSummarizedAt(item.summarizedAt || null);
      setConfirmDelete(false);
    }
  }, [item, isOpen]);

  const safeHref = toSafeHttpUrl(url);
  const domain = getDomainName(url);
  const faviconUrl = getFaviconUrl(url);
  const preview = getLinkPreviewData(url, item?.thumbnailUrl);
  const [bannerImgSrc, setBannerImgSrc] = useState(preview.thumbnailUrl);
  const [bannerImgError, setBannerImgError] = useState(false);

  useEffect(() => {
    setBannerImgSrc(preview.thumbnailUrl);
    setBannerImgError(false);
  }, [preview.thumbnailUrl]);

  if (!isOpen || !item) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(url);
    setCopied(true);
    if (onShowToast) onShowToast('Link copied to clipboard!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAddTag = (e) => {
    if ((e.key === 'Enter' || e.key === ',') && tagInput.trim()) {
      e.preventDefault();
      const newTag = tagInput.trim().replace(/^#/, '');
      if (!tags.includes(newTag)) {
        setTags([...tags, newTag]);
      }
      setTagInput('');
    }
  };

  const handleRemoveTag = (tagToRemove) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const handleRate = (newRating) => {
    setRating(newRating);
    if (newRating >= 4 && !rewatchWorthy) {
      // Intelligently suggest rewatch worthy for 4-5 stars
      setRewatchWorthy(true);
      if (onShowToast) onShowToast(`Rated ${newRating}★! Marked as Rewatch Worthy 🔥`);
    } else if (newRating > 0) {
      if (onShowToast) onShowToast(`Rated ${newRating}★ — Review field unlocked!`);
    }
  };

  const handleToggleWatched = () => {
    const nextWatched = !watched;
    setWatched(nextWatched);
    if (nextWatched && watchCount === 0) {
      setWatchCount(1);
    }
    if (onShowToast) onShowToast(nextWatched ? 'Marked as Watched ✓' : 'Marked as Unwatched');
  };

  const handleIncrementWatch = () => {
    const nextCount = watchCount + 1;
    setWatchCount(nextCount);
    setWatched(true);
    if (onShowToast) onShowToast(`Watch count updated to ${nextCount}x!`);
  };

  const handleDecrementWatch = () => {
    if (watchCount > 0) {
      const nextCount = watchCount - 1;
      setWatchCount(nextCount);
      if (nextCount === 0) setWatched(false);
    }
  };

  const handleSave = async () => {
    const rawUrl = (url || '').trim();
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawUrl);
    const safeNextUrl = toSafeHttpUrl(hasScheme ? rawUrl : `https://${rawUrl}`);
    if (!safeNextUrl) {
      if (onShowToast) onShowToast('Please enter a valid http:// or https:// URL', 'error');
      return;
    }

    if (onUpdateItem) {
      const urlUnchanged = safeNextUrl === (item.url || '').trim();
      try {
        await onUpdateItem({
          originalUrl: item.url,
          url: safeNextUrl,
          title,
          collectionName,
          notes,
          thumbnailUrl: urlUnchanged ? item.thumbnailUrl : undefined,
          customTags: tags,
          isPublic,
          isFavorite,
          isReadLater,
          rating,
          review,
          watched: watched || watchCount > 0,
          watchCount,
          rewatchWorthy,
        });
      } catch (err) {
        if (onShowToast) onShowToast(err?.message || 'Failed to update link', 'error');
        return;
      }
    }
    if (onShowToast) onShowToast('Link updated successfully!');
    onClose();
  };

  const handleDelete = () => {
    if (onDeleteItem) {
      onDeleteItem(item.url, collectionName);
    }
    if (onShowToast) onShowToast('Link removed from collection');
    onClose();
  };

  // Rating descriptor
  const ratingLabels = [
    'Rate to unlock review',
    '★ 1.0 - Poor / Did not finish',
    '★★ 2.0 - Below average',
    '★★★ 3.0 - Good / Informative',
    '★★★★ 4.0 - Great resource',
    '★★★★★ 5.0 - Masterpiece / Essential'
  ];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0, 0, 0, 0.55)',
        backdropFilter: 'blur(4px)',
        zIndex: 100,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Link Details"
        style={{
          width: '100%',
          maxWidth: '460px',
          height: '100%',
          backgroundColor: isDark ? colors.bgSecondary : '#ffffff',
          borderLeft: `1px solid ${colors.border}`,
          boxShadow: colors.shadowLg,
          display: 'flex',
          flexDirection: 'column',
          overflowY: 'auto',
          animation: 'slideInRight 0.25s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: `1px solid ${colors.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '8px',
                backgroundColor: isDark ? '#272730' : '#f1f5f9',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                overflow: 'hidden',
              }}
            >
              {faviconUrl ? (
                <img src={faviconUrl} alt="" style={{ width: '16px', height: '16px' }} />
              ) : (
                <span style={{ fontSize: '11px', fontWeight: 'bold', color: colors.accent }}>
                  {domain.charAt(0).toUpperCase()}
                </span>
              )}
            </div>
            <span style={{ fontSize: '13px', fontWeight: '600', color: colors.textSecondary }}>
              {domain}
            </span>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              color: colors.textTertiary,
              padding: '4px',
              borderRadius: '6px',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Visual Preview Banner with Live Screenshot Thumbnail */}
        <div
          style={{
            height: '160px',
            background: preview.gradient || 'linear-gradient(135deg, #18181b 0%, #27272a 100%)',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {bannerImgSrc && !bannerImgError && (
            <img
              src={bannerImgSrc}
              alt=""
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                objectPosition: (preview.isCustomThumbnail && bannerImgSrc === preview.thumbnailUrl) ? 'center' : 'top center',
                position: 'absolute',
                inset: 0,
              }}
              onError={() => {
                if (preview.fallbackThumbnailUrl && bannerImgSrc !== preview.fallbackThumbnailUrl) {
                  setBannerImgSrc(preview.fallbackThumbnailUrl);
                } else {
                  setBannerImgError(true);
                }
              }}
            />
          )}

          {/* Dark Overlay for readability */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(to top, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.2) 60%, rgba(0,0,0,0.4) 100%)',
              pointerEvents: 'none',
            }}
          />

          <div
            style={{
              position: 'absolute',
              bottom: '12px',
              left: '16px',
              right: '16px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              zIndex: 2,
            }}
          >
            <span
              style={{
                padding: '4px 10px',
                borderRadius: '6px',
                backgroundColor: 'rgba(0, 0, 0, 0.75)',
                backdropFilter: 'blur(8px)',
                color: '#ffffff',
                fontSize: '11px',
                fontWeight: '600',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              {preview.badge || domain}
            </span>

            <div style={{ display: 'flex', gap: '6px' }}>
              <button
                onClick={() => setIsFavorite(!isFavorite)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: isFavorite ? colors.favorite : 'rgba(0, 0, 0, 0.7)',
                  color: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  fontWeight: '600',
                }}
              >
                <Heart size={13} fill={isFavorite ? '#ffffff' : 'none'} />
                <span>{isFavorite ? 'Favorited' : 'Favorite'}</span>
              </button>
              <button
                onClick={() => setIsReadLater(!isReadLater)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '6px',
                  border: 'none',
                  backgroundColor: isReadLater ? colors.readLater : 'rgba(0, 0, 0, 0.7)',
                  color: '#ffffff',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  fontWeight: '600',
                }}
              >
                <Clock size={13} fill={isReadLater ? '#ffffff' : 'none'} />
                <span>{isReadLater ? 'Reading List' : 'Read Later'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsPublic(!isPublic)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  backgroundColor: isPublic ? '#10b981' : 'rgba(0, 0, 0, 0.75)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                  color: '#ffffff',
                  border: isPublic ? '1px solid #10b981' : '1px solid rgba(255, 255, 255, 0.2)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  fontWeight: '600',
                }}
                title={isPublic ? 'Public: Click to make Private' : 'Private: Click to make Public to friends'}
              >
                {isPublic ? <Globe size={13} /> : <Lock size={13} />}
                <span>{isPublic ? 'Public' : 'Private'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Content Form Body */}
        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '20px', flex: 1 }}>
          {/* Title Field */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
              Title
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                border: `1px solid ${colors.border}`,
                color: colors.text,
                fontSize: '14px',
                fontWeight: '500',
                outline: 'none',
              }}
            />
          </div>

          {/* URL & Action Buttons */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
              Target URL
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
              <input
                type="text"
                data-testid="drawer-url-input"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                style={{
                  flex: '1 1 200px',
                  minWidth: '160px',
                  padding: '9px 12px',
                  borderRadius: '8px',
                  backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                  border: `1px solid ${colors.border}`,
                  color: colors.text,
                  fontSize: '12.5px',
                  fontFamily: 'var(--font-mono)',
                  outline: 'none',
                }}
              />
              <button
                onClick={handleCopy}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: isDark ? colors.bgTertiary : '#ffffff',
                  color: copied ? colors.success : colors.text,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '12px',
                  flexShrink: 0,
                }}
                title="Copy URL"
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
              {onShowQr && (
                <button
                  type="button"
                  onClick={() => onShowQr({ ...item, url, title })}
                  style={{
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: `1px solid ${colors.border}`,
                    backgroundColor: isDark ? colors.bgTertiary : '#ffffff',
                    color: colors.text,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    fontSize: '12px',
                    flexShrink: 0,
                  }}
                  title="Scan Mobile QR Code"
                >
                  <QrCode size={14} />
                </button>
              )}
              <button
                type="button"
                onClick={checkHealth}
                disabled={isCheckingHealth}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: isDark ? colors.bgTertiary : '#ffffff',
                  color: healthStatus ? (healthStatus.isAlive ? '#10b981' : '#ef4444') : colors.textSecondary,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '12px',
                  flexShrink: 0,
                }}
                title="Test if link is active or broken (404)"
              >
                {isCheckingHealth ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  <Activity size={14} />
                )}
                <span>{healthStatus ? (healthStatus.isAlive ? `${healthStatus.statusCode} OK` : healthStatus.statusText) : 'Ping'}</span>
              </button>
              <a
                href={safeHref || undefined}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!safeHref) {
                    e.preventDefault();
                    return;
                  }
                  handleIncrementWatch();
                }}
                style={{
                  padding: '7px 14px',
                  borderRadius: '8px',
                  background: 'linear-gradient(135deg, #6661f1 0%, #793fed 100%)',
                  color: '#ffffff',
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '12px',
                  fontWeight: '600',
                  boxShadow: '0 2px 8px rgba(102, 97, 241, 0.35)',
                  transition: 'all 0.15s ease',
                  flexShrink: 0,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-1px)';
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(102, 97, 241, 0.55)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.boxShadow = '0 2px 8px rgba(102, 97, 241, 0.35)';
                }}
              >
                <span>Visit</span>
                <ExternalLink size={13} strokeWidth={2.2} />
              </a>
            </div>
          </div>

          {/* WATCH ACTIVITY & REWATCH CONTROLS */}
          <div
            style={{
              padding: '14px',
              borderRadius: '12px',
              backgroundColor: isDark ? '#141418' : '#f8fafc',
              border: `1px solid ${colors.border}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '12px', fontWeight: '600', color: colors.text }}>
                Viewing Activity
              </span>
              {watched && (
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: '600',
                    color: colors.watched,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                  className="animate-badge-bounce"
                >
                  <CheckCircle size={13} />
                  <span>Watched</span>
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap' }}>
              {/* Mark as Watched Toggle */}
              <button
                type="button"
                onClick={handleToggleWatched}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${watched ? colors.watched : colors.border}`,
                  backgroundColor: watched ? colors.watchedLight : 'transparent',
                  color: watched ? colors.watched : colors.textSecondary,
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <CheckCircle size={14} />
                <span>{watched ? 'Already Watched' : 'Mark as Watched'}</span>
              </button>

              {/* Watch Count Stepper */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  padding: '3px 8px',
                  borderRadius: '8px',
                  backgroundColor: isDark ? colors.bgTertiary : '#ffffff',
                  border: `1px solid ${colors.border}`,
                }}
              >
                <button
                  type="button"
                  onClick={handleDecrementWatch}
                  disabled={watchCount === 0}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '4px',
                    cursor: watchCount === 0 ? 'not-allowed' : 'pointer',
                    color: watchCount === 0 ? colors.textTertiary : colors.text,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                  title="Decrease watch count"
                >
                  <Minus size={13} />
                </button>
                <span style={{ fontSize: '12px', fontWeight: '600', color: colors.text, minWidth: '40px', textAlign: 'center' }}>
                  {watchCount} {watchCount === 1 ? 'view' : 'views'}
                </span>
                <button
                  type="button"
                  onClick={handleIncrementWatch}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: '4px',
                    cursor: 'pointer',
                    color: colors.text,
                    display: 'flex',
                    alignItems: 'center',
                  }}
                  title="Increment watch count"
                >
                  <Plus size={13} />
                </button>
              </div>

              {/* Rewatch Worthy Toggle */}
              <button
                type="button"
                onClick={() => {
                  const nextVal = !rewatchWorthy;
                  setRewatchWorthy(nextVal);
                  if (onShowToast) onShowToast(nextVal ? 'Flagged as Rewatch Worthy! 🔥' : 'Removed Rewatch Worthy flag');
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '7px 12px',
                  borderRadius: '8px',
                  border: `1px solid ${rewatchWorthy ? colors.rewatch : colors.border}`,
                  backgroundColor: rewatchWorthy ? colors.rewatchLight : 'transparent',
                  color: rewatchWorthy ? colors.rewatch : colors.textSecondary,
                  fontSize: '12px',
                  fontWeight: '600',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                <Flame size={14} className={rewatchWorthy ? 'animate-flame-pulse' : ''} />
                <span>Rewatch Worthy</span>
              </button>
            </div>
          </div>

          {/* 5-STAR RATING & PROGRESSIVE REVIEW UNLOCK */}
          <div
            style={{
              padding: '16px',
              borderRadius: '12px',
              backgroundColor: isDark ? '#141418' : '#f8fafc',
              border: `1px solid ${rating > 0 ? colors.rating + '40' : colors.border}`,
              display: 'flex',
              flexDirection: 'column',
              gap: '14px',
              transition: 'border-color 0.25s ease',
            }}
          >
            {/* Rating Stars Bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <span style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.text }}>
                  5-Star Rating
                </span>
                <span style={{ fontSize: '11px', color: colors.rating, fontWeight: '500' }}>
                  {ratingLabels[rating]}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <StarRating rating={rating} onRate={handleRate} size={22} theme={theme} />
                {rating > 0 && (
                  <button
                    type="button"
                    onClick={() => handleRate(0)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: colors.textTertiary,
                      fontSize: '11px',
                      cursor: 'pointer',
                      padding: '2px 4px',
                    }}
                    title="Clear rating"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* PROGRESSIVE REVIEW FIELD */}
            {rating === 0 ? (
              /* Locked State when Rating is 0 */
              <div
                style={{
                  padding: '14px',
                  borderRadius: '10px',
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.03)',
                  border: `1px dashed ${colors.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  color: colors.textTertiary,
                  fontSize: '12px',
                }}
              >
                <Lock size={15} style={{ color: colors.textTertiary, flexShrink: 0 }} />
                <span>Rate this link with 1–5 stars above to unlock your personal review & critique field.</span>
              </div>
            ) : (
              /* Unlocked Review Field with Animation */
              <div className="animate-unlock-slide">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '12px',
                      fontWeight: '600',
                      color: colors.text,
                    }}
                  >
                    <Unlock size={14} style={{ color: colors.rating }} />
                    <span>Personal Review & Critique ({rating}.0★)</span>
                  </label>
                  <span style={{ fontSize: '11px', color: colors.rating, fontWeight: '600' }}>
                    Unlocked
                  </span>
                </div>
                <textarea
                  placeholder="What makes this link standout? Key impressions, pros/cons, or why you recommend it..."
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                  rows={3}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    backgroundColor: isDark ? colors.bgTertiary : '#ffffff',
                    border: `1px solid ${colors.rating}60`,
                    color: colors.text,
                    fontSize: '13px',
                    outline: 'none',
                    resize: 'vertical',
                    lineHeight: '1.5',
                    boxShadow: `0 0 10px ${colors.ratingLight}`,
                  }}
                />
              </div>
            )}
          </div>

          {/* Collection Selector */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
              Collection
            </label>
            <select
              value={collectionName}
              onChange={(e) => setCollectionName(e.target.value)}
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '8px',
                backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                border: `1px solid ${colors.border}`,
                color: colors.text,
                fontSize: '13px',
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              {collections.map((c, i) => (
                <option key={i} value={c.collectionName}>
                  {c.collectionName}
                </option>
              ))}
            </select>
          </div>

          {/* Tags Manager */}
          <div>
            <label style={{ display: 'block', fontSize: '12px', fontWeight: '600', color: colors.textSecondary, marginBottom: '6px' }}>
              Tags
            </label>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '6px',
                padding: '8px 10px',
                borderRadius: '8px',
                backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                border: `1px solid ${colors.border}`,
                minHeight: '44px',
                alignItems: 'center',
              }}
            >
              {tags.map((tag) => (
                <span
                  key={tag}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '3px 8px',
                    borderRadius: '6px',
                    backgroundColor: colors.accentLight,
                    color: colors.accent,
                    fontSize: '11px',
                    fontWeight: '600',
                  }}
                >
                  #{tag}
                  <button
                    onClick={() => handleRemoveTag(tag)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: colors.accent,
                      cursor: 'pointer',
                      padding: 0,
                    }}
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                type="text"
                placeholder="Type tag & press Enter..."
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleAddTag}
                style={{
                  border: 'none',
                  background: 'none',
                  outline: 'none',
                  fontSize: '12px',
                  color: colors.text,
                  flex: 1,
                  minWidth: '120px',
                }}
              />
            </div>
          </div>

          {/* Personal Notes Field with Markdown Toggle */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
              <label style={{ fontSize: '12px', fontWeight: '600', color: colors.textSecondary }}>
                Quick Notes & Highlights (Markdown Supported)
              </label>
              <button
                type="button"
                onClick={() => setIsMarkdownPreview(!isMarkdownPreview)}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '11px',
                  fontWeight: '600',
                  color: isMarkdownPreview ? colors.accent : colors.textTertiary,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <Eye size={12} />
                <span>{isMarkdownPreview ? 'Edit Raw' : 'Preview Markdown'}</span>
              </button>
            </div>

            {isMarkdownPreview ? (
              <div
                style={{
                  width: '100%',
                  padding: '12px 14px',
                  borderRadius: '8px',
                  backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                  border: `1px solid ${colors.border}`,
                  color: colors.text,
                  fontSize: '13px',
                  minHeight: '80px',
                  lineHeight: '1.6',
                }}
              >
                {renderSimpleMarkdown(notes)}
              </div>
            ) : (
              <textarea
                placeholder="Add personal reminders, timestamps, or quotes (supports # headings, - lists)..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={4}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  backgroundColor: isDark ? colors.bgTertiary : '#f8fafc',
                  border: `1px solid ${colors.border}`,
                  color: colors.text,
                  fontSize: '13px',
                  outline: 'none',
                  resize: 'vertical',
                  lineHeight: '1.5',
                }}
              />
            )}
          </div>

          {/* Safety Advisory Banner */}
          {(item?.safetyStatus === 'Caution' || item?.safetyStatus === 'Warning') && (
            <div
              data-testid="drawer-safety-badge"
              style={{
                padding: '10px 12px',
                borderRadius: '10px',
                border: `1px solid ${item.safetyStatus === 'Warning' ? 'rgba(239, 68, 68, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
                backgroundColor: item.safetyStatus === 'Warning' ? 'rgba(239, 68, 68, 0.1)' : 'rgba(245, 158, 11, 0.1)',
                color: item.safetyStatus === 'Warning' ? '#ef4444' : '#f59e0b',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                fontSize: '12px',
                lineHeight: '1.45',
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>URL Safety Advisory ({item.safetyStatus}):</strong>{' '}
                {item.safetyNotes || 'Review destination hostname before opening.'}
              </div>
            </div>
          )}

          {/* Server Extractive Summarizer (TextRank) */}
          <div
            data-testid="drawer-summary-panel"
            style={{
              padding: '12px 14px',
              borderRadius: '12px',
              border: `1px solid ${colors.border}`,
              backgroundColor: isDark ? 'rgba(99, 102, 241, 0.05)' : '#f8fafc',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: summaryText ? '10px' : '0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={14} color={colors.accent} />
                <span style={{ fontSize: '12px', fontWeight: '700', color: colors.text }}>
                  AI Page Summary &amp; Key Topics
                </span>
              </div>
              {item?.id && (
                <button
                  type="button"
                  data-testid="drawer-summarize-btn"
                  disabled={isSummarizing}
                  onClick={() => generateSummary(Boolean(summaryText))}
                  style={{
                    padding: '5px 10px',
                    borderRadius: '7px',
                    border: `1px solid ${colors.border}`,
                    backgroundColor: isDark ? colors.bgTertiary : '#ffffff',
                    color: colors.accent,
                    fontSize: '11.5px',
                    fontWeight: '600',
                    cursor: isSummarizing ? 'wait' : 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  {isSummarizing ? <Loader2 size={12} className="animate-spin" /> : <Sparkles size={12} />}
                  <span>{isSummarizing ? 'Summarizing...' : summaryText ? 'Refresh Summary' : 'Summarize Page'}</span>
                </button>
              )}
            </div>
            {summaryText ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <ul style={{ margin: 0, paddingLeft: '16px', fontSize: '12.5px', lineHeight: '1.55', color: colors.textSecondary, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {summaryText.split('\n').map((line) => line.trim().replace(/^•\s*/, '')).filter(Boolean).map((sentence, idx) => (
                    <li key={idx}>{sentence}</li>
                  ))}
                </ul>
                {keyTopics.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', marginTop: '2px' }}>
                    {keyTopics.map((topic) => (
                      <span
                        key={topic}
                        data-testid="drawer-topic-chip"
                        style={{
                          fontSize: '11px',
                          fontWeight: '600',
                          padding: '2px 8px',
                          borderRadius: '999px',
                          backgroundColor: isDark ? 'rgba(99, 102, 241, 0.16)' : 'rgba(79, 70, 229, 0.1)',
                          color: isDark ? '#c7d2fe' : '#4f46e5',
                        }}
                      >
                        {topic}
                      </span>
                    ))}
                  </div>
                )}
                {summarizedAt && (
                  <div style={{ fontSize: '10.5px', color: colors.textTertiary }}>
                    Updated {new Date(summarizedAt).toLocaleString()}
                  </div>
                )}
              </div>
            ) : (
              <p style={{ margin: '6px 0 0', fontSize: '11.5px', color: colors.textTertiary }}>
                {item?.id
                  ? 'Generate an extractive key-sentence summary and topic breakdown directly on the server.'
                  : 'Save this link to enable server-side extractive summarization.'}
              </p>
            )}
          </div>

          {/* Related Saved Links (On-Device Recommendations) */}
          {relatedLinks.length > 0 && (
            <div style={{ paddingTop: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                <Sparkles size={13} color={colors.accent} />
                <span style={{ fontSize: '12px', fontWeight: '600', color: colors.textSecondary }}>
                  Related Saved Links
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
                {relatedLinks.map((rel) => {
                  const relFavicon = getFaviconUrl(rel.item.url);
                  return (
                    <button
                      key={rel.item.id || rel.item.url}
                      type="button"
                      onClick={() => onSelectLink?.(rel.item)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '8px 10px',
                        borderRadius: '9px',
                        border: `1px solid ${colors.border}`,
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.02)' : '#f8fafc',
                        cursor: 'pointer',
                        textAlign: 'left',
                        width: '100%',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0, flex: 1 }}>
                        {relFavicon && <img src={relFavicon} alt="" style={{ width: '15px', height: '15px', borderRadius: '4px', flexShrink: 0 }} />}
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ fontSize: '12.5px', fontWeight: '600', color: colors.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {rel.item.title || rel.item.url}
                          </div>
                          <div style={{ fontSize: '11px', color: colors.textTertiary, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {rel.item.domain || getDomainName(rel.item.url)}
                            {rel.reasons?.length > 0 ? ` • ${rel.reasons.join(' · ')}` : ''}
                          </div>
                        </div>
                      </div>
                      <ExternalLink size={12} style={{ color: colors.textTertiary, flexShrink: 0 }} />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Drawer Footer Actions */}
        <div
          style={{
            padding: '16px 20px',
            borderTop: `1px solid ${colors.border}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: isDark ? '#141418' : '#f8fafc',
          }}
        >
          {confirmDelete ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <button
                type="button"
                onClick={handleDelete}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: colors.danger,
                  color: '#ffffff',
                  cursor: 'pointer',
                  fontSize: '12px',
                  fontWeight: '600',
                }}
              >
                <Trash2 size={14} />
                <span>Confirm Remove</span>
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                style={{
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: `1px solid ${colors.border}`,
                  backgroundColor: 'transparent',
                  color: colors.textSecondary,
                  cursor: 'pointer',
                  fontSize: '12px',
                }}
              >
                Keep
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                padding: '8px 12px',
                borderRadius: '8px',
                border: `1px solid ${colors.dangerLight}`,
                backgroundColor: 'transparent',
                color: colors.danger,
                cursor: 'pointer',
                fontSize: '12px',
                fontWeight: '500',
              }}
            >
              <Trash2 size={14} />
              <span>Remove</span>
            </button>
          )}

          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={onClose}
              style={{
                padding: '8px 14px',
                borderRadius: '8px',
                border: `1px solid ${colors.border}`,
                backgroundColor: 'transparent',
                color: colors.textSecondary,
                cursor: 'pointer',
                fontSize: '12.5px',
                fontWeight: '500',
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleSave}
              style={{
                padding: '8px 18px',
                borderRadius: '8px',
                border: 'none',
                backgroundColor: colors.accent,
                color: '#ffffff',
                cursor: 'pointer',
                fontSize: '12.5px',
                fontWeight: '600',
                boxShadow: `0 2px 8px ${colors.accentLight}`,
              }}
            >
              Save Changes
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
