// Enhanced Link and Metadata Utilities

export const getFaviconUrl = (url) => {
  const safeUrl = toSafeHttpUrl(url);
  if (!safeUrl) return null;
  try {
    const domain = new URL(safeUrl).hostname;
    return domain ? `https://www.google.com/s2/favicons?sz=128&domain=${domain}` : null;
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
    u.includes('/watch') || u.includes('netflix.com') || u.includes('dailymotion.com')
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

// Generate preview using saved OpenGraph/custom thumbnail first, then YouTube or live screenshot fallback
export const getLinkPreviewData = (url, savedThumbnailUrl = null) => {
  const customThumbnail =
    typeof savedThumbnailUrl === 'string' && savedThumbnailUrl.trim().length > 0
      ? savedThumbnailUrl.trim()
      : null;

  try {
    const urlObj = new URL(url);
    const domain = urlObj.hostname.toLowerCase();

    // 1. YouTube video thumbnail (supports /watch?v=, youtu.be/, /shorts/, /embed/, /live/)
    const youtubeVideoId = extractYouTubeVideoId(url);
    const youtubeThumbnail = youtubeVideoId
      ? `https://img.youtube.com/vi/${youtubeVideoId}/mqdefault.jpg`
      : null;

    // 2. High-speed Live Webpage Screenshot Thumbnail (WordPress mshots API)
    const cleanUrl = urlObj.origin + urlObj.pathname;
    const screenshotUrl = `https://s0.wp.com/mshots/v1/${encodeURIComponent(cleanUrl)}?w=600&h=340`;

    // Curated brand presets for fallback or enhancement
    const presets = {
      'github.com': {
        gradient: 'linear-gradient(135deg, #181717 0%, #2b3137 100%)',
        badge: 'GitHub',
        accent: '#2b3137'
      },
      'figma.com': {
        gradient: 'linear-gradient(135deg, #0acf83 0%, #a259ff 50%, #f24e1e 100%)',
        badge: 'Figma',
        accent: '#a259ff'
      },
      'twitter.com': {
        gradient: 'linear-gradient(135deg, #1da1f2 0%, #0d8ddb 100%)',
        badge: 'X / Twitter',
        accent: '#1da1f2'
      },
      'x.com': {
        gradient: 'linear-gradient(135deg, #000000 0%, #202020 100%)',
        badge: 'X',
        accent: '#000000'
      },
      'dribbble.com': {
        gradient: 'linear-gradient(135deg, #ea4c89 0%, #ff76ac 100%)',
        badge: 'Dribbble',
        accent: '#ea4c89'
      },
      'notion.so': {
        gradient: 'linear-gradient(135deg, #2f3437 0%, #3f4448 100%)',
        badge: 'Notion',
        accent: '#2f3437'
      },
      'linear.app': {
        gradient: 'linear-gradient(135deg, #5e6ad2 0%, #26293b 100%)',
        badge: 'Linear',
        accent: '#5e6ad2'
      },
      'stripe.com': {
        gradient: 'linear-gradient(135deg, #635bff 0%, #00d4ff 100%)',
        badge: 'Stripe',
        accent: '#635bff'
      },
      'react.dev': {
        gradient: 'linear-gradient(135deg, #087ea4 0%, #149eca 100%)',
        badge: 'React',
        accent: '#149eca'
      },
      'tailwindcss.com': {
        gradient: 'linear-gradient(135deg, #0f172a 0%, #06b6d4 100%)',
        badge: 'Tailwind',
        accent: '#06b6d4'
      }
    };

    let matchedStyle = null;
    if (youtubeThumbnail) {
      matchedStyle = {
        badge: 'YouTube',
        accent: '#ff0000',
        gradient: 'linear-gradient(135deg, #18181b 0%, #dc2626 100%)'
      };
    } else {
      for (const [key, preset] of Object.entries(presets)) {
        if (domain.includes(key)) {
          matchedStyle = preset;
          break;
        }
      }
    }

    if (!matchedStyle) {
      // Default elegant gradient fallback based on domain hash
      let hash = 0;
      for (let i = 0; i < domain.length; i++) {
        hash = domain.charCodeAt(i) + ((hash << 5) - hash);
      }
      const hue1 = Math.abs(hash % 360);
      const hue2 = (hue1 + 45) % 360;
      matchedStyle = {
        gradient: `linear-gradient(135deg, hsl(${hue1}, 70%, 45%) 0%, hsl(${hue2}, 80%, 25%) 100%)`,
        badge: domain.split('.')[0].toUpperCase(),
        accent: `hsl(${hue1}, 70%, 45%)`
      };
    }

    if (customThumbnail) {
      return {
        type: 'image',
        thumbnailUrl: customThumbnail,
        fallbackThumbnailUrl: youtubeThumbnail || screenshotUrl,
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
      type: 'screenshot',
      thumbnailUrl: screenshotUrl,
      fallbackThumbnailUrl: null,
      isCustomThumbnail: false,
      gradient: matchedStyle.gradient,
      badge: matchedStyle.badge,
      accent: matchedStyle.accent
    };
  } catch {
    return {
      type: customThumbnail ? 'image' : 'screenshot',
      thumbnailUrl: customThumbnail,
      fallbackThumbnailUrl: null,
      isCustomThumbnail: Boolean(customThumbnail),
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