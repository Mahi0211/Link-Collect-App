// Modern Design System Theme Tokens
export const themes = {
  light: {
    name: 'light',
    bg: '#F8FAFC', // Slate 50
    bgSecondary: '#FFFFFF', // Pure white surfaces
    bgTertiary: '#F1F5F9', // Slate 100
    sidebarBg: '#F8FAFC',
    cardBg: '#FFFFFF',
    cardHover: '#FAFAFA',
    border: 'rgba(0, 0, 0, 0.08)',
    borderLight: 'rgba(0, 0, 0, 0.04)',
    borderActive: '#6366F1',
    text: '#0F172A', // Slate 900
    textSecondary: '#334155', // Slate 700
    textTertiary: '#475569', // Slate 600 (>= 6:1 contrast on #FFFFFF / #F8FAFC)
    accent: '#4F46E5', // Indigo 600
    accentHover: '#4338CA',
    accentLight: 'rgba(79, 70, 229, 0.08)',
    accentFrom: '#4F46E5',
    accentTo: '#9333EA',
    tabActive: '#4F46E5',
    tabInactive: '#F1F5F9',
    favorite: '#F43F5E', // Rose 500
    favoriteLight: 'rgba(244, 63, 94, 0.1)',
    readLater: '#0284C7', // Sky 600
    readLaterLight: 'rgba(2, 132, 199, 0.1)',
    rating: '#F59E0B', // Amber 500
    ratingLight: 'rgba(245, 158, 11, 0.12)',
    rewatch: '#F97316', // Orange 500
    rewatchLight: 'rgba(249, 115, 22, 0.12)',
    watched: '#10B981', // Emerald 500
    watchedLight: 'rgba(16, 185, 129, 0.12)',
    danger: '#EF4444',
    dangerLight: 'rgba(239, 68, 68, 0.1)',
    success: '#10B981',
    successLight: 'rgba(16, 185, 129, 0.1)',
    shadowSm: '0 1px 2px 0 rgba(0, 0, 0, 0.04)',
    shadowMd: '0 4px 12px -2px rgba(0, 0, 0, 0.08)',
    shadowLg: '0 12px 24px -4px rgba(0, 0, 0, 0.12)',
    glassBg: 'rgba(255, 255, 255, 0.85)',
    glassBorder: 'rgba(0, 0, 0, 0.06)',
  },
  dark: {
    name: 'dark',
    bg: '#09090B', // Deep Zinc 950
    bgSecondary: '#121215', // Elevated surface
    bgTertiary: '#18181B', // Zinc 900
    sidebarBg: '#0D0D10',
    cardBg: '#141417',
    cardHover: '#1B1B20',
    border: 'rgba(255, 255, 255, 0.08)',
    borderLight: 'rgba(255, 255, 255, 0.04)',
    borderActive: '#818CF8',
    text: '#F4F4F5', // Zinc 100
    textSecondary: '#D4D4D8', // Zinc 300
    textTertiary: '#9CA3AF', // Gray 400 (>= 6:1 contrast on #141417 / #0D0D10)
    accent: '#6366F1', // Indigo 500
    accentHover: '#818CF8',
    accentLight: 'rgba(99, 102, 241, 0.16)',
    accentFrom: '#6366F1',
    accentTo: '#A855F7',
    tabActive: '#6366F1',
    tabInactive: '#1E1E24',
    favorite: '#FB7185', // Rose 400
    favoriteLight: 'rgba(251, 113, 133, 0.16)',
    readLater: '#38BDF8', // Sky 400
    readLaterLight: 'rgba(56, 189, 248, 0.16)',
    rating: '#FBBF24', // Amber 400
    ratingLight: 'rgba(251, 191, 36, 0.18)',
    rewatch: '#FB923C', // Orange 400
    rewatchLight: 'rgba(251, 146, 60, 0.18)',
    watched: '#34D399', // Emerald 400
    watchedLight: 'rgba(52, 211, 153, 0.18)',
    danger: '#F87171',
    dangerLight: 'rgba(248, 113, 113, 0.16)',
    success: '#34D399',
    successLight: 'rgba(52, 211, 153, 0.16)',
    shadowSm: '0 1px 3px 0 rgba(0, 0, 0, 0.4)',
    shadowMd: '0 8px 20px -4px rgba(0, 0, 0, 0.5)',
    shadowLg: '0 16px 32px -6px rgba(0, 0, 0, 0.7)',
    glassBg: 'rgba(18, 18, 21, 0.85)',
    glassBorder: 'rgba(255, 255, 255, 0.08)',
  }
};