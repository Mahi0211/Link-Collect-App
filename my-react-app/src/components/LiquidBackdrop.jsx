import React from 'react';

/**
 * Fixed ambient liquid-mercury silk backdrop inspired by dark obsidian iOS Liquid Glass.
 * Pure CSS + vector gradients animated on GPU transform; pauses under prefers-reduced-motion.
 */
export const LiquidBackdrop = ({ theme = 'dark' }) => {
  const isDark = theme === 'dark';

  return (
    <div
      aria-hidden="true"
      className="lg-backdrop"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        backgroundColor: isDark ? '#020204' : '#ECEFF4',
        transition: 'background-color 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
      }}
    >
      {/* Subtle radial studio spotlight so central glass panels catch silver light */}
      <div
        style={{
          position: 'absolute',
          inset: '-10%',
          background: isDark
            ? 'radial-gradient(62% 58% at 54% 48%, rgba(180, 190, 205, 0.14) 0%, rgba(72, 78, 92, 0.09) 34%, rgba(10, 11, 15, 0.25) 68%, rgba(0, 0, 0, 0.85) 100%)'
            : 'radial-gradient(65% 60% at 52% 45%, rgba(255, 255, 255, 0.96) 0%, rgba(220, 227, 238, 0.65) 45%, rgba(196, 206, 222, 0.38) 80%, rgba(226, 231, 239, 0.72) 100%)',
        }}
      />

      {/* Sculptural liquid chrome / satin silk ribbons */}
      <svg
        viewBox="0 0 1600 1000"
        preserveAspectRatio="xMidYMid slice"
        style={{
          position: 'absolute',
          inset: '-6%',
          width: '112%',
          height: '112%',
          filter: isDark ? 'contrast(1.12) saturate(0.22)' : 'contrast(1.04) saturate(0.35)',
        }}
      >
        <defs>
          {isDark ? (
            <>
              <linearGradient id="lg-silk-1" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0b0c0f" stopOpacity="0.95" />
                <stop offset="28%" stopColor="#464b56" stopOpacity="0.62" />
                <stop offset="46%" stopColor="#d7dde8" stopOpacity="0.48" />
                <stop offset="56%" stopColor="#1b1d23" stopOpacity="0.9" />
                <stop offset="78%" stopColor="#8f97a6" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#060709" stopOpacity="0.95" />
              </linearGradient>
              <linearGradient id="lg-silk-2" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#050608" stopOpacity="0.9" />
                <stop offset="32%" stopColor="#2d313a" stopOpacity="0.72" />
                <stop offset="50%" stopColor="#eef2f8" stopOpacity="0.42" />
                <stop offset="62%" stopColor="#14161b" stopOpacity="0.88" />
                <stop offset="84%" stopColor="#6f7787" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#030305" stopOpacity="0.95" />
              </linearGradient>
              <linearGradient id="lg-silk-rim" x1="0%" y1="10%" x2="100%" y2="90%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                <stop offset="38%" stopColor="#e5ebf5" stopOpacity="0.36" />
                <stop offset="52%" stopColor="#ffffff" stopOpacity="0.58" />
                <stop offset="66%" stopColor="#94a3b8" stopOpacity="0.22" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
              <radialGradient id="lg-glow-emerald" cx="62%" cy="54%" r="36%">
                <stop offset="0%" stopColor="#30D158" stopOpacity="0.16" />
                <stop offset="55%" stopColor="#30D158" stopOpacity="0.04" />
                <stop offset="100%" stopColor="#30D158" stopOpacity="0" />
              </radialGradient>
            </>
          ) : (
            <>
              <linearGradient id="lg-silk-1" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#d8dfe9" stopOpacity="0.65" />
                <stop offset="30%" stopColor="#ffffff" stopOpacity="0.95" />
                <stop offset="50%" stopColor="#b8c3d4" stopOpacity="0.55" />
                <stop offset="72%" stopColor="#f8fafd" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#cbd4e1" stopOpacity="0.6" />
              </linearGradient>
              <linearGradient id="lg-silk-2" x1="100%" y1="0%" x2="0%" y2="100%">
                <stop offset="0%" stopColor="#e3e8f0" stopOpacity="0.7" />
                <stop offset="38%" stopColor="#a9b6ca" stopOpacity="0.46" />
                <stop offset="56%" stopColor="#ffffff" stopOpacity="0.96" />
                <stop offset="80%" stopColor="#cdd6e3" stopOpacity="0.58" />
                <stop offset="100%" stopColor="#eef2f7" stopOpacity="0.72" />
              </linearGradient>
              <linearGradient id="lg-silk-rim" x1="0%" y1="10%" x2="100%" y2="90%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                <stop offset="42%" stopColor="#ffffff" stopOpacity="0.88" />
                <stop offset="56%" stopColor="#94a3b8" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </linearGradient>
              <radialGradient id="lg-glow-emerald" cx="62%" cy="54%" r="38%">
                <stop offset="0%" stopColor="#22C55E" stopOpacity="0.14" />
                <stop offset="55%" stopColor="#34D399" stopOpacity="0.05" />
                <stop offset="100%" stopColor="#34D399" stopOpacity="0" />
              </radialGradient>
            </>
          )}
          <filter id="lg-silk-blur-lg">
            <feGaussianBlur stdDeviation="24" />
          </filter>
          <filter id="lg-silk-blur-sm">
            <feGaussianBlur stdDeviation="9" />
          </filter>
        </defs>

        {/* Deep background sculptural swirl */}
        <g className="lg-silk-float-a" filter="url(#lg-silk-blur-lg)">
          <path
            d="M -120,660 C 160,260 520,120 790,340 C 1020,520 1160,120 1720,200 L 1720,640 C 1280,520 1100,880 760,690 C 480,530 220,860 -120,900 Z"
            fill="url(#lg-silk-1)"
          />
        </g>

        {/* Mid silk chrome fold */}
        <g className="lg-silk-float-b" filter="url(#lg-silk-blur-sm)">
          <path
            d="M 280,-80 C 660,140 540,460 880,540 C 1180,610 1240,260 1580,180 C 1340,480 1160,760 820,760 C 440,760 320,380 420,140 C 460,40 380,-40 280,-80 Z"
            fill="url(#lg-silk-2)"
            opacity="0.82"
          />
        </g>

        {/* Crisp specular liquid ridge catching light behind header/cards */}
        <g className="lg-silk-float-c" filter="url(#lg-silk-blur-sm)">
          <path
            d="M 380,820 C 560,600 620,380 860,310 C 1090,240 1240,430 1420,690"
            fill="none"
            stroke="url(#lg-silk-rim)"
            strokeWidth="36"
            strokeLinecap="round"
          />
          <path
            d="M 180,260 C 420,170 610,410 790,560 C 980,715 1170,560 1460,340"
            fill="none"
            stroke="url(#lg-silk-rim)"
            strokeWidth="22"
            strokeLinecap="round"
            opacity="0.72"
          />
        </g>

        {/* Subtle luminous emerald caustic bloom matching active glass indicators */}
        <rect x="0" y="0" width="1600" height="1000" fill="url(#lg-glow-emerald)" />
      </svg>

      {/* Ultra-fine film vignette to keep outer edges composed and calm */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: isDark
            ? 'radial-gradient(ellipse at center, transparent 44%, rgba(0, 0, 0, 0.56) 100%)'
            : 'radial-gradient(ellipse at center, transparent 52%, rgba(160, 174, 196, 0.18) 100%)',
        }}
      />
    </div>
  );
};
