// Enhanced Link and Metadata Utilities

const DOMAIN_BRAND_STYLES = {
  'github.com': {
    gradient: 'linear-gradient(135deg, #181717 0%, #2b3137 100%)',
    badge: 'GitHub',
    accent: '#2b3137',
    accentEnd: '#181717'
  },
  'figma.com': {
    gradient: 'linear-gradient(135deg, #0acf83 0%, #a259ff 50%, #f24e1e 100%)',
    badge: 'Figma',
    accent: '#a259ff',
    accentEnd: '#f24e1e'
  },
  'twitter.com': {
    gradient: 'linear-gradient(135deg, #1da1f2 0%, #0d8ddb 100%)',
    badge: 'X / Twitter',
    accent: '#1da1f2',
    accentEnd: '#0d8ddb'
  },
  'x.com': {
    gradient: 'linear-gradient(135deg, #000000 0%, #202020 100%)',
    badge: 'X',
    accent: '#111827',
    accentEnd: '#374151'
  },
  'dribbble.com': {
    gradient: 'linear-gradient(135deg, #ea4c89 0%, #ff76ac 100%)',
    badge: 'Dribbble',
    accent: '#ea4c89',
    accentEnd: '#c026d3'
  },
  'notion.so': {
    gradient: 'linear-gradient(135deg, #2f3437 0%, #3f4448 100%)',
    badge: 'Notion',
    accent: '#2f3437',
    accentEnd: '#4b5563'
  },
  'linear.app': {
    gradient: 'linear-gradient(135deg, #5e6ad2 0%, #26293b 100%)',
    badge: 'Linear',
    accent: '#5e6ad2',
    accentEnd: '#26293b'
  },
  'stripe.com': {
    gradient: 'linear-gradient(135deg, #635bff 0%, #00d4ff 100%)',
    badge: 'Stripe',
    accent: '#635bff',
    accentEnd: '#4f46e5'
  },
  'react.dev': {
    gradient: 'linear-gradient(135deg, #087ea4 0%, #149eca 100%)',
    badge: 'React',
    accent: '#087ea4',
    accentEnd: '#149eca'
  },
  'tailwindcss.com': {
    gradient: 'linear-gradient(135deg, #0f172a 0%, #06b6d4 100%)',
    badge: 'Tailwind',
    accent: '#0891b2',
    accentEnd: '#0f172a'
  }
};

const getDomainBrandStyle = (domain, hasYouTube = false) => {
  if (hasYouTube) {
    return {
      badge: 'YouTube',
      accent: '#dc2626',
      accentEnd: '#991b1b',
      gradient: 'linear-gradient(135deg, #18181b 0%, #dc2626 100%)'
    };
  }

  for (const [key, preset] of Object.entries(DOMAIN_BRAND_STYLES)) {
    if (domain.includes(key)) {
      return preset;
    }
  }

  let hash = 0;
  for (let i = 0; i < domain.length; i++) {
    hash = domain.charCodeAt(i) + ((hash << 5) - hash);
  }
  const hue1 = Math.abs(hash % 360);
  const hue2 = (hue1 + 45) % 360;
  return {
    gradient: `linear-gradient(135deg, hsl(${hue1}, 70%, 45%) 0%, hsl(${hue2}, 80%, 25%) 100%)`,
    badge: domain.split('.')[0].toUpperCase(),
    accent: `hsl(${hue1}, 70%, 42%)`,
    accentEnd: `hsl(${hue2}, 76%, 28%)`
  };
};

// Privacy-preserving local monogram SVG data URI (never leaks bookmarked domains to third parties)
export const getFaviconUrl = (url) => {
  const safeUrl = toSafeHttpUrl(url);
  if (!safeUrl) return null;
  try {
    const cleanDomain = new URL(safeUrl).hostname.replace(/^www\./, '').toLowerCase();
    if (!cleanDomain) return null;

    const style = getDomainBrandStyle(
      cleanDomain,
      cleanDomain.includes('youtube.com') || cleanDomain.includes('youtu.be')
    );
    const letterMatch = cleanDomain.toUpperCase().match(/[A-Z0-9]/);
    const initial = letterMatch ? letterMatch[0] : 'L';
    const c1 = style.accent || '#4f46e5';
    const c2 = style.accentEnd || '#7c3aed';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="64" height="64" rx="16" fill="url(#g)"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#ffffff" font-family="system-ui,-apple-system,Segoe UI,sans-serif" font-size="34" font-weight="700">${initial}</text></svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  } catch {
    return null;
  }
};

export const getDomainName = (url) => {
  try {
    const domain = new URL(url).hostname;
    return domain.replace(/^www\./, '');
  } catch {
    return 'link';
  }
};

export const getPageTitle = (url) => {
  try {
    const urlObj = new URL(url);
    const domain = urlObj.hostname.replace(/^www\./, '');
    const pathname = urlObj.pathname;
    const segments = pathname.split('/').filter(Boolean);
    const lastSegment = segments[segments.length - 1];

    if (!lastSegment || lastSegment === 'index.html') {
      const brand = domain.split('.')[0];
      return brand.charAt(0).toUpperCase() + brand.slice(1);
    }

    const cleanSegment = lastSegment.replace(/\.[^/.]+$/, '').split(/[?#]/)[0];
    const formatted = cleanSegment
      .replace(/[-_+=]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!formatted) {
      const brand = domain.split('.')[0];
      return brand.charAt(0).toUpperCase() + brand.slice(1);
    }

    return formatted.replace(/\b\w/g, char => char.toUpperCase());
  } catch {
    return 'Saved Link';
  }
};

// Detect bookmark media type (Videos, Articles, Portals, Tools)
export const detectMediaType = (url = '', title = '', tags = []) => {
  const u = String(url).toLowerCase();
  const t = String(title).toLowerCase();
  const tagList = (tags || []).map((x) => String(x).toLowerCase());

  // Check tags first
  if (tagList.some((tag) => tag.includes('video') || tag.includes('movie') || tag.includes('clip') || tag.includes('watch'))) return 'videos';
  if (tagList.some((tag) => tag.includes('article') || tag.includes('blog') || tag.includes('read') || tag.includes('essay') || tag.includes('news'))) return 'articles';
  if (tagList.some((tag) => tag.includes('tool') || tag.includes('app') || tag.includes('software') || tag.includes('library') || tag.includes('util'))) return 'tools';
  if (tagList.some((tag) => tag.includes('portal') || tag.includes('community') || tag.includes('forum') || tag.includes('social'))) return 'portals';

  // Check domain & URL patterns
  if (
    u.includes('youtube.com') || u.includes('youtu.be') || u.includes('vimeo.com') ||
    u.includes('tiktok.com') || u.includes('twitch.tv') || u.includes('/video') ||
    u.includes('/watch') || u.includes('netflix.com') || u.includes('dailymotion.com') ||
    t.includes('video tutorial') || t.includes('livestream')
  ) {
    return 'videos';
  }

  if (
    u.includes('reddit.com') || u.includes('twitter.com') || u.includes('x.com') ||
    u.includes('news.ycombinator.com') || u.includes('producthunt.com') ||
    u.includes('discord.com') || u.includes('linkedin.com') || u.includes('facebook.com') ||
    u.includes('instagram.com') || u.includes('forum') || u.includes('community') ||
    u.includes('threads.net')
  ) {
    return 'portals';
  }

  if (
    u.includes('github.com') || u.includes('gitlab.com') || u.includes('figma.com') ||
    u.includes('codepen.io') || u.includes('npmjs.com') || u.includes('vercel.app') ||
    u.includes('canva.com') || u.includes('chatgpt.com') || u.includes('openai.com') ||
    u.includes('notion.so') || u.includes('tool') || u.includes('generator') ||
    u.includes('converter') || u.includes('calculator') || u.startsWith('https://app.')
  ) {
    return 'tools';
  }

  // Articles / Blogs / Publications
  return 'articles';
};

// Estimate reading time in minutes based on title / type
export const getEstimatedReadingTime = (url) => {
  const domain = getDomainName(url).toLowerCase();
  if (domain.includes('youtube') || domain.includes('vimeo')) {
    return 'Video';
  }
  if (domain.includes('github') || domain.includes('gitlab')) {
    return 'Repository';
  }
  if (domain.includes('medium') || domain.includes('substack') || domain.includes('blog') || domain.includes('dev.to')) {
    return '5 min read';
  }
  return '3 min read';
};

const thumbnailScrapeCache = new Map();
const thumbnailScrapeQueue = [];
let activeThumbnailScrapes = 0;
const MAX_CONCURRENT_SCRAPES = 2;

const drainThumbnailQueue = () => {
  while (activeThumbnailScrapes < MAX_CONCURRENT_SCRAPES && thumbnailScrapeQueue.length > 0) {
    const { url, scrapeFn, resolve } = thumbnailScrapeQueue.shift();
    activeThumbnailScrapes++;
    scrapeFn(url)
      .then((meta) => {
        const result = meta?.image && typeof meta.image === 'string' && meta.image.trim()
          ? meta.image.trim()
          : '';
        thumbnailScrapeCache.set(url, result);
        resolve(result);
      })
      .catch(() => {
        thumbnailScrapeCache.delete(url);
        resolve(null);
      })
      .finally(() => {
        activeThumbnailScrapes--;
        drainThumbnailQueue();
      });
  }
};

export const extractYouTubeVideoId = (url = '') => {
  try {
    const urlObj = new URL(url);
    const domain = urlObj.hostname.toLowerCase();
    if (domain.includes('youtu.be')) {
      const id = urlObj.pathname.split('/').filter(Boolean)[0];
      return id || null;
    }
    if (domain.includes('youtube.com') || domain.includes('youtube-nocookie.com')) {
      const vParam = urlObj.searchParams.get('v');
      if (vParam) return vParam;
      const match = urlObj.pathname.match(/^\/(?:shorts|embed|live|v)\/([a-zA-Z0-9_-]{6,})/);
      if (match) return match[1];
    }
    return null;
  } catch {
    return null;
  }
};

export const isYouTubeUrl = (url = '') => {
  if (extractYouTubeVideoId(url)) return true;
  try {
    const domain = new URL(url).hostname.toLowerCase();
    return domain.includes('youtube.com') || domain.includes('youtu.be');
  } catch {
    return false;
  }
};

// Deduplicated, concurrency-limited async thumbnail resolver for legacy links missing a stored thumbnailUrl.
// Resolves to an image URL string, '' when scraped with no og:image, or null on request failure.
export const resolveLinkThumbnail = (url, scrapeFn) => {
  if (!url || typeof scrapeFn !== 'function') return Promise.resolve(null);
  if (thumbnailScrapeCache.has(url)) {
    const cached = thumbnailScrapeCache.get(url);
    return Promise.resolve(cached);
  }

  const pending = new Promise((resolve) => {
    thumbnailScrapeQueue.push({ url, scrapeFn, resolve });
    drainThumbnailQueue();
  });

  thumbnailScrapeCache.set(url, pending);
  return pending;
};

// Generate preview using saved OpenGraph/custom thumbnail first, then YouTube thumbnail, else local brand gradient (no third-party screenshot leakage)
export const getLinkPreviewData = (url, savedThumbnailUrl = null) => {
  const safeCustomThumbnail = toSafeHttpUrl(savedThumbnailUrl);

  try {
    const urlObj = new URL(url);
    const domain = urlObj.hostname.replace(/^www\./, '').toLowerCase();

    // 1. YouTube video thumbnail (supports /watch?v=, youtu.be/, /shorts/, /embed/, /live/)
    const youtubeVideoId = extractYouTubeVideoId(url);
    const youtubeThumbnail = youtubeVideoId
      ? `https://img.youtube.com/vi/${youtubeVideoId}/mqdefault.jpg`
      : null;

    const matchedStyle = getDomainBrandStyle(domain, Boolean(youtubeThumbnail));

    if (safeCustomThumbnail) {
      return {
        type: 'image',
        thumbnailUrl: safeCustomThumbnail,
        fallbackThumbnailUrl: youtubeThumbnail || null,
        isCustomThumbnail: true,
        gradient: matchedStyle.gradient,
        badge: matchedStyle.badge,
        accent: matchedStyle.accent
      };
    }

    if (youtubeThumbnail) {
      return {
        type: 'image',
        thumbnailUrl: youtubeThumbnail,
        fallbackThumbnailUrl: null,
        isCustomThumbnail: true,
        gradient: matchedStyle.gradient,
        badge: matchedStyle.badge,
        accent: matchedStyle.accent
      };
    }

    return {
      type: 'gradient',
      thumbnailUrl: null,
      fallbackThumbnailUrl: null,
      isCustomThumbnail: false,
      gradient: matchedStyle.gradient,
      badge: matchedStyle.badge,
      accent: matchedStyle.accent
    };
  } catch {
    return {
      type: safeCustomThumbnail ? 'image' : 'gradient',
      thumbnailUrl: safeCustomThumbnail,
      fallbackThumbnailUrl: null,
      isCustomThumbnail: Boolean(safeCustomThumbnail),
      gradient: 'linear-gradient(135deg, #4f46e5 0%, #9333ea 100%)',
      badge: 'LINK',
      accent: '#4f46e5'
    };
  }
};

// Generate smart tag recommendations based on domain
export const getSuggestedTags = (url) => {
  const domain = getDomainName(url).toLowerCase();
  const tags = [];

  if (domain.includes('github') || domain.includes('gitlab') || domain.includes('stackoverflow')) {
    tags.push('Code', 'Developer');
  } else if (domain.includes('figma') || domain.includes('dribbble') || domain.includes('behance')) {
    tags.push('Design', 'Inspiration');
  } else if (domain.includes('youtube') || domain.includes('vimeo') || domain.includes('netflix')) {
    tags.push('Video', 'Media');
  } else if (domain.includes('medium') || domain.includes('substack') || domain.includes('dev.to')) {
    tags.push('Article', 'Reading');
  } else if (domain.includes('notion') || domain.includes('linear') || domain.includes('trello') || domain.includes('slack')) {
    tags.push('Productivity', 'Tools');
  } else {
    tags.push('Resource');
  }

  return tags;
};

const TOPIC_RULES = [
  { pattern: /\b(react|nextjs|vue|svelte|frontend|css|tailwind|html|dom)\b/i, tags: ['Frontend', 'Web'] },
  { pattern: /\b(python|pandas|numpy|pytorch|tensorflow|ml|ai|llm|machine learning)\b/i, tags: ['AI-ML', 'Python'] },
  { pattern: /\b(javascript|typescript|node|deno|bun|vite|npm)\b/i, tags: ['JavaScript', 'WebDev'] },
  { pattern: /\b(dotnet|csharp|aspnet|efcore|sql|postgres|mysql|database)\b/i, tags: ['Backend', 'Database'] },
  { pattern: /\b(docker|kubernetes|aws|gcp|azure|ci\/cd|terraform|devops)\b/i, tags: ['DevOps', 'Cloud'] },
  { pattern: /\b(security|auth|oauth|jwt|owasp|ssrf|xss|privacy|encryption)\b/i, tags: ['Security', 'Privacy'] },
  { pattern: /\b(figma|design|typography|ui|ux|illustration|palette)\b/i, tags: ['Design', 'UI-UX'] },
  { pattern: /\b(docs|documentation|reference|guide|manual|tutorial|course|learn)\b/i, tags: ['Docs', 'Learning'] },
  { pattern: /\b(youtube\.com|youtu\.be|vimeo\.com|video|podcast|talk|keynote)\b/i, tags: ['Video', 'Watch'] },
  { pattern: /\b(github\.com|gitlab\.com|stackoverflow\.com|npm|package|repo)\b/i, tags: ['Code', 'Developer'] },
];

// Privacy-first local smart tag & collection suggestion engine (runs completely in browser)
export const getSuggestedBookmarkOrganization = (url = '', title = '', description = '', collections = []) => {
  const combined = `${url} ${title} ${description}`.trim();
  if (!combined) {
    return { suggestedTags: [], suggestedCollection: null };
  }

  const tagSet = new Set();
  for (const rule of TOPIC_RULES) {
    if (rule.pattern.test(combined)) {
      rule.tags.forEach((t) => tagSet.add(t));
    }
  }
  if (tagSet.size === 0 && url) {
    getSuggestedTags(url).forEach((t) => tagSet.add(t));
  }

  const suggestedTags = Array.from(tagSet).slice(0, 5);
  const searchTokens = combined
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  suggestedTags.forEach((t) => searchTokens.push(t.toLowerCase()));

  let bestCollection = null;
  let bestScore = 0;

  for (const col of collections || []) {
    const colName = col?.collectionName || col?.name || '';
    if (!colName) continue;
    const colText = `${colName} ${col?.description || ''}`.toLowerCase();
    const colWords = colText.split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    let score = 0;
    for (const cw of colWords) {
      if (searchTokens.some((st) => st.includes(cw) || cw.includes(st))) {
        score += colName.toLowerCase().includes(cw) ? 2 : 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestCollection = { id: col.id, collectionName: colName, score };
    }
  }

  return {
    suggestedTags,
    suggestedCollection: bestCollection,
  };
};

const NL_STOP_WORDS = new Set([
  'find', 'show', 'search', 'filter', 'list', 'give', 'get', 'my', 'me', 'the',
  'all', 'saved', 'links', 'link', 'bookmarks', 'bookmark', 'resources', 'resource',
  'about', 'on', 'of', 'with', 'for', 'from', 'in', 'to', 'a', 'an', 'that', 'are',
  'is', 'please', 'want', 'i', 'added'
]);

// Parse natural-language search phrases locally into structured filters + content keywords
export const parseSmartSearchQuery = (rawQuery = '') => {
  const trimmed = String(rawQuery || '').trim();
  if (!trimmed) {
    return {
      raw: '',
      keywords: [],
      mediaType: null,
      favoriteOnly: false,
      readLaterOnly: false,
      rewatchOnly: false,
      watchedFilter: null,
      minRating: null,
      dateRangeDays: null,
      hasSmartIntents: false,
    };
  }

  let working = trimmed.toLowerCase();
  let mediaType = null;
  let favoriteOnly = false;
  let readLaterOnly = false;
  let rewatchOnly = false;
  let watchedFilter = null;
  let minRating = null;
  let dateRangeDays = null;
  let intentCount = 0;

  const consume = (regex, setter) => {
    if (regex.test(working)) {
      setter();
      working = working.replace(regex, ' ');
      intentCount += 1;
    }
  };

  consume(/\b(top[- ]?rated|highest[- ]?rated|best rated)\b/g, () => { minRating = 4; });
  consume(/\b(5[- ]?stars?)\b/g, () => { minRating = 5; });
  consume(/\b(4\+?\s*stars?)\b/g, () => { minRating = 4; });
  consume(/\b(unwatched|unread|not watched)\b/g, () => { watchedFilter = 'unwatched'; });
  consume(/\b(watched|already watched)\b/g, () => { watchedFilter = 'watched'; });
  consume(/\b(favorited|favorites|favorite|starred)\b/g, () => { favoriteOnly = true; });
  consume(/\b(read[- ]?later|to read)\b/g, () => { readLaterOnly = true; });
  consume(/\b(rewatch[- ]?worthy|rewatch)\b/g, () => { rewatchOnly = true; });
  consume(/\b(today)\b/g, () => { dateRangeDays = 1; });
  consume(/\b(recently|recent|this week|past week)\b/g, () => { dateRangeDays = 7; });
  consume(/\b(this month|past month)\b/g, () => { dateRangeDays = 30; });
  consume(/\b(videos?|youtube|clips?)\b/g, () => { mediaType = 'videos'; });
  consume(/\b(articles?|blogs?|essays?|posts?)\b/g, () => { mediaType = 'articles'; });
  consume(/\b(tools?|repos?|libraries|software)\b/g, () => { mediaType = 'tools'; });
  consume(/\b(portals?|forums?|communities)\b/g, () => { mediaType = 'portals'; });

  const tokens = working
    .replace(/[^\w.\-/:+# ]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0 && !NL_STOP_WORDS.has(t));

  return {
    raw: trimmed,
    keywords: tokens,
    mediaType,
    favoriteOnly,
    readLaterOnly,
    rewatchOnly,
    watchedFilter,
    minRating,
    dateRangeDays,
    hasSmartIntents: intentCount > 0,
  };
};

export const matchesSmartSearch = (item, parsedQuery) => {
  if (!parsedQuery || (!parsedQuery.hasSmartIntents && parsedQuery.keywords.length === 0)) {
    return true;
  }

  if (parsedQuery.mediaType) {
    const type = detectMediaType(item.url, item.title, item.customTags);
    if (type !== parsedQuery.mediaType) return false;
  }
  if (parsedQuery.favoriteOnly && !item.isFavorite) return false;
  if (parsedQuery.readLaterOnly && !item.isReadLater) return false;
  if (parsedQuery.rewatchOnly && !item.rewatchWorthy) return false;
  if (parsedQuery.watchedFilter === 'unwatched' && (item.watched || (item.watchCount || 0) > 0)) return false;
  if (parsedQuery.watchedFilter === 'watched' && !item.watched) return false;
  if (parsedQuery.minRating && (item.rating || 0) < parsedQuery.minRating) return false;

  if (parsedQuery.dateRangeDays) {
    if (!item.createdAt) return false;
    const cutoff = Date.now() - parsedQuery.dateRangeDays * 24 * 60 * 60 * 1000;
    if (new Date(item.createdAt).getTime() < cutoff) return false;
  }

  if (parsedQuery.keywords.length > 0) {
    const haystack = [
      item.title || '',
      item.url || '',
      item.domain || '',
      item.collectionName || '',
      item.notes || '',
      item.review || '',
      ...(item.customTags || []),
    ]
      .join(' ')
      .toLowerCase();

    for (const kw of parsedQuery.keywords) {
      if (!haystack.includes(kw)) return false;
    }
  }

  return true;
};

export const getSmartQuerySummaryPills = (parsedQuery) => {
  if (!parsedQuery?.hasSmartIntents) return [];
  const pills = [];
  if (parsedQuery.mediaType) pills.push(`Type: ${parsedQuery.mediaType}`);
  if (parsedQuery.minRating) pills.push(`Rating: ${parsedQuery.minRating}★+`);
  if (parsedQuery.watchedFilter) pills.push(parsedQuery.watchedFilter === 'unwatched' ? 'Unwatched' : 'Watched');
  if (parsedQuery.favoriteOnly) pills.push('Favorites');
  if (parsedQuery.readLaterOnly) pills.push('Read Later');
  if (parsedQuery.rewatchOnly) pills.push('Rewatch');
  if (parsedQuery.dateRangeDays) {
    pills.push(parsedQuery.dateRangeDays === 1 ? 'Today' : parsedQuery.dateRangeDays === 7 ? 'Recent (7d)' : 'Past 30d');
  }
  if (parsedQuery.keywords.length > 0) {
    pills.push(`Keywords: ${parsedQuery.keywords.join(', ')}`);
  }
  return pills;
};

/**
 * Validates that an external link uses an explicit http/https protocol before rendering or opening it.
 */
export const toSafeHttpUrl = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
};