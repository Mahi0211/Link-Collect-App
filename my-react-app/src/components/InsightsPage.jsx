import React, { useMemo } from 'react';
import {
  BarChart3,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Star,
  Globe,
  Tag,
  Folder,
  Clock,
  Sparkles,
  Layers
} from 'lucide-react';
import { themes } from '../utils/themes';
import { detectMediaType, getDomainName } from '../utils/linkUtils';

const MEDIA_LABELS = {
  articles: { label: 'Articles & Blogs', color: '#6366f1' },
  videos: { label: 'Videos & Streams', color: '#ef4444' },
  tools: { label: 'Developer & Utility Tools', color: '#10b981' },
  portals: { label: 'Communities & Portals', color: '#f59e0b' },
};

export function InsightsPage({
  links = [],
  collections = [],
  onBack,
  onSelectView,
  onSelectTag,
  onSearchDomain,
  onFilterMediaType,
  theme = 'dark',
}) {
  const colors = themes[theme] || themes.dark;
  const isDark = theme === 'dark';

  const stats = useMemo(() => {
    const activeLinks = links.filter((l) => !l.isArchived);
    const archivedCount = links.length - activeLinks.length;
    const watchedCount = activeLinks.filter((l) => l.watched).length;
    const favoriteCount = activeLinks.filter((l) => l.isFavorite).length;
    const readLaterUnwatched = activeLinks.filter((l) => l.isReadLater && !l.watched).length;
    const ratedLinks = activeLinks.filter((l) => (l.rating || 0) > 0);
    const avgRating = ratedLinks.length > 0
      ? ratedLinks.reduce((acc, l) => acc + (l.rating || 0), 0) / ratedLinks.length
      : 0;

    const uncategorizedCount = activeLinks.filter(
      (l) => !l.collectionId && (!l.collectionName || !l.collectionName.trim())
    ).length;
    const untaggedCount = activeLinks.filter(
      (l) => !Array.isArray(l.customTags) || l.customTags.length === 0
    ).length;

    const mediaCounts = { articles: 0, videos: 0, tools: 0, portals: 0 };
    const domainMap = new Map();
    const tagMap = new Map();

    for (const item of activeLinks) {
      const mType = detectMediaType(item.url, item.title, item.customTags);
      if (mediaCounts[mType] !== undefined) mediaCounts[mType] += 1;

      const domain = (item.domain || getDomainName(item.url)).toLowerCase();
      domainMap.set(domain, (domainMap.get(domain) || 0) + 1);

      for (const rawTag of item.customTags || []) {
        const clean = String(rawTag).trim();
        if (!clean) continue;
        tagMap.set(clean, (tagMap.get(clean) || 0) + 1);
      }
    }

    const topDomains = Array.from(domainMap.entries())
      .map(([domain, count]) => ({ domain, count }))
      .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain))
      .slice(0, 6);

    const topTags = Array.from(tagMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 10);

    return {
      totalActive: activeLinks.length,
      archivedCount,
      watchedCount,
      completionRate: activeLinks.length > 0 ? Math.round((watchedCount / activeLinks.length) * 100) : 0,
      favoriteCount,
      ratedCount: ratedLinks.length,
      avgRating,
      readLaterUnwatched,
      uncategorizedCount,
      untaggedCount,
      uniqueTagsCount: tagMap.size,
      mediaCounts,
      topDomains,
      topTags,
    };
  }, [links]);

  const cardSurface = {
    background: isDark
      ? 'linear-gradient(135deg, rgba(255,255,255,0.11) 0%, rgba(255,255,255,0.02) 45%, rgba(255,255,255,0.06) 100%), rgba(14, 16, 20, 0.48)'
      : 'linear-gradient(135deg, rgba(255,255,255,0.75) 0%, rgba(255,255,255,0.35) 100%)',
    backdropFilter: 'blur(24px) saturate(180%)',
    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
    border: `1px solid ${colors.border}`,
    boxShadow: colors.glassRimShadow,
    borderRadius: '24px',
    padding: '20px',
  };

  return (
    <main style={{ flex: 1, padding: '24px 28px', maxWidth: '1280px', width: '100%', margin: '0 auto', boxSizing: 'border-box' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', marginBottom: '22px' }}>
        <div>
          <button
            type="button"
            onClick={onBack}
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
              marginBottom: '10px',
            }}
          >
            <ArrowLeft size={13} />
            <span>Back to All Bookmarks</span>
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                backgroundColor: isDark ? 'rgba(6, 182, 212, 0.16)' : 'rgba(8, 145, 178, 0.12)',
                color: '#06b6d4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <BarChart3 size={19} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '23px', fontWeight: '700', color: colors.text, fontFamily: 'var(--font-heading)' }}>
                Library Insights
              </h1>
              <p style={{ margin: '2px 0 0', fontSize: '13px', color: colors.textSecondary }}>
                Private on-device analytics across your {stats.totalActive} active bookmarks and {collections.length} collections
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* KPI Metric Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '14px', marginBottom: '20px' }}>
        {[
          {
            label: 'Active Bookmarks',
            value: stats.totalActive,
            sub: `${stats.archivedCount} archived`,
            icon: BookOpen,
            accent: '#6366f1',
          },
          {
            label: 'Completion Rate',
            value: `${stats.completionRate}%`,
            sub: `${stats.watchedCount} watched / read`,
            icon: CheckCircle2,
            accent: '#10b981',
          },
          {
            label: 'Average Rating',
            value: stats.avgRating > 0 ? `${stats.avgRating.toFixed(1)}★` : '—',
            sub: `${stats.ratedCount} rated • ${stats.favoriteCount} favorites`,
            icon: Star,
            accent: '#f59e0b',
          },
          {
            label: 'Organization Taxonomy',
            value: `${collections.length} / ${stats.uniqueTagsCount}`,
            sub: 'collections / unique tags',
            icon: Layers,
            accent: '#06b6d4',
          },
        ].map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div key={kpi.label} style={cardSurface}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontSize: '12px', fontWeight: '600', color: colors.textSecondary }}>{kpi.label}</span>
                <Icon size={16} color={kpi.accent} />
              </div>
              <div style={{ fontSize: '24px', fontWeight: '800', color: colors.text, lineHeight: 1.15 }}>
                {kpi.value}
              </div>
              <div style={{ fontSize: '11.5px', color: colors.textTertiary, marginTop: '4px' }}>
                {kpi.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Analytics Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '16px', marginBottom: '20px' }}>
        {/* Content Type Mix */}
        <div style={cardSurface}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
            <Sparkles size={16} color="#6366f1" />
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: colors.text }}>Content Type Distribution</h3>
          </div>
          {stats.totalActive === 0 ? (
            <p style={{ margin: 0, fontSize: '12.5px', color: colors.textTertiary }}>Add bookmarks to inspect content breakdown.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {Object.entries(MEDIA_LABELS).map(([key, meta]) => {
                const count = stats.mediaCounts[key] || 0;
                const pct = stats.totalActive > 0 ? Math.round((count / stats.totalActive) * 100) : 0;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => count > 0 && onFilterMediaType?.(key)}
                    style={{
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      textAlign: 'left',
                      cursor: count > 0 ? 'pointer' : 'default',
                      width: '100%',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', marginBottom: '5px' }}>
                      <span style={{ fontWeight: '600', color: colors.text }}>{meta.label}</span>
                      <span style={{ color: colors.textSecondary }}>{count} ({pct}%)</span>
                    </div>
                    <div style={{ width: '100%', height: '8px', borderRadius: '999px', backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', backgroundColor: meta.color, borderRadius: '999px', transition: 'width 0.3s ease' }} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Top Saved Domains */}
        <div style={cardSurface}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
            <Globe size={16} color="#06b6d4" />
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: colors.text }}>Top Domains</h3>
          </div>
          {stats.topDomains.length === 0 ? (
            <p style={{ margin: 0, fontSize: '12.5px', color: colors.textTertiary }}>No saved domains yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {stats.topDomains.map((d) => {
                const maxCount = stats.topDomains[0].count || 1;
                const widthPct = Math.max(8, Math.round((d.count / maxCount) * 100));
                return (
                  <button
                    key={d.domain}
                    type="button"
                    onClick={() => onSearchDomain?.(d.domain)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      textAlign: 'left',
                      cursor: 'pointer',
                      width: '100%',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12.5px' }}>
                      <span style={{ fontWeight: '600', color: colors.accent }}>{d.domain}</span>
                      <span style={{ color: colors.textSecondary }}>{d.count} link{d.count === 1 ? '' : 's'}</span>
                    </div>
                    <div style={{ width: '100%', height: '6px', borderRadius: '999px', backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#f1f5f9', overflow: 'hidden' }}>
                      <div style={{ width: `${widthPct}%`, height: '100%', background: 'linear-gradient(90deg, #6366f1, #06b6d4)', borderRadius: '999px' }} />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Row: Top Tags & Cleanup Opportunities */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: '16px' }}>
        <div style={cardSurface}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Tag size={16} color="#8b5cf6" />
              <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: colors.text }}>Most Used Tags</h3>
            </div>
            <button
              type="button"
              onClick={() => onSelectView?.('tags')}
              style={{ background: 'none', border: 'none', color: colors.accent, fontSize: '12px', fontWeight: '600', cursor: 'pointer' }}
            >
              Manage Tags →
            </button>
          </div>
          {stats.topTags.length === 0 ? (
            <p style={{ margin: 0, fontSize: '12.5px', color: colors.textTertiary }}>No tags applied yet.</p>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {stats.topTags.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => onSelectTag?.(t.name)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '6px 11px',
                    borderRadius: '999px',
                    border: `1px solid ${colors.border}`,
                    backgroundColor: isDark ? 'rgba(99, 102, 241, 0.14)' : 'rgba(79, 70, 229, 0.08)',
                    color: isDark ? '#c7d2fe' : '#4f46e5',
                    fontSize: '12px',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  <span>#{t.name}</span>
                  <span style={{ opacity: 0.75 }}>({t.count})</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div style={cardSurface}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
            <Folder size={16} color="#f59e0b" />
            <h3 style={{ margin: 0, fontSize: '15px', fontWeight: '700', color: colors.text }}>Organization Opportunities</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '10px', border: `1px solid ${colors.border}` }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: '600', color: colors.text }}>Uncategorized Bookmarks</div>
                <div style={{ fontSize: '11.5px', color: colors.textSecondary }}>{stats.uncategorizedCount} active links not assigned to a collection</div>
              </div>
              <button
                type="button"
                onClick={() => onSelectView?.('collections')}
                style={{ padding: '5px 10px', borderRadius: '7px', border: `1px solid ${colors.border}`, background: 'transparent', color: colors.accent, fontSize: '11.5px', fontWeight: '600', cursor: 'pointer' }}
              >
                Collections
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '10px', border: `1px solid ${colors.border}` }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: '600', color: colors.text }}>Untagged Resources</div>
                <div style={{ fontSize: '11.5px', color: colors.textSecondary }}>{stats.untaggedCount} active links missing descriptive tags</div>
              </div>
              <button
                type="button"
                onClick={() => onSelectView?.('tags')}
                style={{ padding: '5px 10px', borderRadius: '7px', border: `1px solid ${colors.border}`, background: 'transparent', color: colors.accent, fontSize: '11.5px', fontWeight: '600', cursor: 'pointer' }}
              >
                Tags
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderRadius: '10px', border: `1px solid ${colors.border}` }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock size={14} color="#06b6d4" />
                <div>
                  <div style={{ fontSize: '13px', fontWeight: '600', color: colors.text }}>Read Later Queue</div>
                  <div style={{ fontSize: '11.5px', color: colors.textSecondary }}>{stats.readLaterUnwatched} unread items waiting</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectView?.('readLater')}
                style={{ padding: '5px 10px', borderRadius: '7px', border: `1px solid ${colors.border}`, background: 'transparent', color: colors.accent, fontSize: '11.5px', fontWeight: '600', cursor: 'pointer' }}
              >
                Open Queue
              </button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
