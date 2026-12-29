import React, { useState, useEffect } from 'react';
import {
  Folder,
  User,
  ExternalLink,
  Copy,
  Check,
  Search,
  Layers,
  ArrowLeft,
  Loader2,
  Calendar
} from 'lucide-react';
import { api } from '../utils/api';
import { getFaviconUrl, toSafeHttpUrl } from '../utils/linkUtils';
import { LiquidBackdrop } from './LiquidBackdrop';

export function SharedCollectionView({ shareId, onExit }) {
  const [collection, setCollection] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [copiedAll, setCopiedAll] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const fetchShared = async () => {
      try {
        setLoading(true);
        const data = await api.getPublicCollection(shareId);
        if (isMounted) {
          setCollection(data);
        }
      } catch (err) {
        if (isMounted) {
          setError(err.message || 'Failed to load shared collection.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchShared();
    return () => { isMounted = false; };
  }, [shareId]);

  if (loading) {
    return (
      <div className="min-h-screen text-white flex flex-col items-center justify-center p-6 space-y-4 relative overflow-hidden">
        <LiquidBackdrop theme="dark" />
        <div className="lg-surface rounded-3xl px-8 py-6 flex flex-col items-center gap-3 relative z-10">
          <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
          <p className="text-sm text-white/75">Loading curated collection...</p>
        </div>
      </div>
    );
  }

  if (error || !collection) {
    return (
      <div className="min-h-screen text-white flex flex-col items-center justify-center p-6 space-y-4 text-center relative overflow-hidden">
        <LiquidBackdrop theme="dark" />
        <div className="lg-surface-elevated p-6 rounded-3xl relative z-10 space-y-4 max-w-sm w-full">
          <div className="p-4 bg-red-500/10 text-red-400 rounded-2xl border border-red-500/20">
            <Folder className="w-8 h-8 mx-auto mb-2 opacity-80" />
            <h2 className="text-lg font-bold">Collection Not Found</h2>
            <p className="text-xs text-white/65 mt-1">{error || 'This collection might be private or removed.'}</p>
          </div>
          <button
            onClick={onExit}
            className="lg-btn-chrome w-full py-2.5 text-xs font-semibold rounded-full flex items-center justify-center gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to LinkCollect
          </button>
        </div>
      </div>
    );
  }

  const filteredLinks = (collection.links || []).filter(l => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (l.title || '').toLowerCase().includes(q) ||
           (l.url || '').toLowerCase().includes(q) ||
           (l.domain || '').toLowerCase().includes(q) ||
           (l.customTags || []).some(t => t.toLowerCase().includes(q));
  });

  const handleCopyAll = () => {
    const urls = filteredLinks
      .map(l => toSafeHttpUrl(l.url || l.link))
      .filter(Boolean)
      .join('\n');
    if (urls) {
      navigator.clipboard?.writeText(urls);
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 2000);
    }
  };

  const handleOpenAll = () => {
    const safeUrls = filteredLinks
      .map(l => toSafeHttpUrl(l.url || l.link))
      .filter(Boolean);
    if (safeUrls.length > 0 && confirm(`Open ${safeUrls.length} links in new tabs?`)) {
      safeUrls.forEach(safeUrl => window.open(safeUrl, '_blank', 'noopener,noreferrer'));
    }
  };

  return (
    <div className="h-screen overflow-y-auto text-white flex flex-col relative">
      <LiquidBackdrop theme="dark" />
      <div className="sticky top-0 z-30 px-4 pt-3 pb-1">
        <header className="lg-capsule max-w-6xl mx-auto px-4 md:px-5 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <button
              onClick={onExit}
              className="lg-icon-btn w-9 h-9 rounded-full text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
              title="Exit shared view"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-white/10 border border-white/25 flex items-center justify-center font-black text-emerald-400 text-xs">
                LC
              </div>
              <div className="flex items-center flex-wrap gap-2">
                <span className="font-bold text-white text-sm tracking-tight">LinkCollect</span>
                <span className="text-[10px] text-emerald-300 font-semibold px-2.5 py-0.5 bg-emerald-500/15 rounded-full border border-emerald-400/30">
                  Public Showcase
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyAll}
              className="lg-icon-btn text-xs font-medium text-white/85 hover:text-white px-3.5 py-1.5 rounded-full flex items-center gap-1.5 cursor-pointer"
            >
              {copiedAll ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedAll ? 'Copied All' : 'Copy All URLs'}
            </button>
            {filteredLinks.length > 0 && (
              <button
                onClick={handleOpenAll}
                className="lg-btn-emerald text-xs font-semibold px-4 py-1.5 rounded-full flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open All ({filteredLinks.length})
              </button>
            )}
          </div>
        </header>
      </div>

      <main className="max-w-6xl w-full mx-auto p-4 md:p-8 flex-1 space-y-6 relative z-10">
        <div className="lg-surface p-6 md:p-8 rounded-3xl space-y-4">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-white/75">
            <span className="flex items-center gap-1.5 bg-white/10 border border-white/15 px-3 py-1 rounded-full text-white/90">
              <User className="w-3.5 h-3.5 text-emerald-400" />
              Curated by <strong className="text-white font-semibold">{collection.authorName}</strong>
            </span>
            <span className="flex items-center gap-1.5 bg-white/10 border border-white/15 px-3 py-1 rounded-full text-white/85">
              <Calendar className="w-3.5 h-3.5 text-white/60" />
              {new Date(collection.createdAt).toLocaleDateString()}
            </span>
            <span className="flex items-center gap-1.5 bg-emerald-500/15 text-emerald-300 px-3 py-1 rounded-full border border-emerald-400/30 font-semibold">
              <Layers className="w-3.5 h-3.5" />
              {collection.linksCount} Curated Resources
            </span>
          </div>

          <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
            {collection.name}
          </h1>

          <div className="relative max-w-md pt-1">
            <Search className="w-4 h-4 text-white/55 absolute left-3.5 top-1/2 -translate-y-1/2 mt-0.5" />
            <input
              type="text"
              placeholder="Search in this collection..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="lg-input w-full pl-10 pr-4 py-2.5 rounded-full text-xs text-white placeholder-white/50 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLinks.map((link) => {
            const safeUrl = toSafeHttpUrl(link.url || link.link);
            const favicon = safeUrl ? getFaviconUrl(safeUrl) : null;
            return (
              <div
                key={link.id}
                className="lg-card group p-5 flex flex-col justify-between hover:-translate-y-1"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-white/65">
                    <div className="flex items-center gap-2 truncate">
                      {favicon && <img src={favicon} alt="" className="w-4 h-4 rounded-sm shrink-0" />}
                      <span className="font-semibold text-white/80 uppercase tracking-wider text-[10px] truncate">
                        {link.domain}
                      </span>
                    </div>
                  </div>

                  <h3 className="text-sm font-semibold text-white group-hover:text-emerald-300 line-clamp-2 transition-colors">
                    {link.title || link.url}
                  </h3>

                  {link.notes && (
                    <p className="text-xs text-white/70 line-clamp-2 italic bg-white/5 p-2.5 rounded-xl border border-white/10">
                      {link.notes}
                    </p>
                  )}

                  {link.customTags?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {link.customTags.map((t, idx) => (
                        <span key={idx} className="text-[10px] bg-white/10 border border-white/10 text-white/80 px-2.5 py-0.5 rounded-full">
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-4 mt-3 border-t border-white/10 flex items-center justify-between">
                  <span className="text-[11px] text-amber-400">
                    {link.rating ? '★'.repeat(link.rating) : ''}
                  </span>
                  {safeUrl ? (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="lg-btn-chrome rounded-full flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5"
                    >
                      <span>Visit</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="text-xs font-semibold text-white/50 px-3 py-1.5 bg-white/5 rounded-full">
                      Invalid URL
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {filteredLinks.length === 0 && (
          <div className="lg-surface p-12 text-center text-white/65 text-sm rounded-3xl">
            No bookmarks matching your search.
          </div>
        )}
      </main>
    </div>
  );
}
