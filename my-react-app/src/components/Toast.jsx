import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export const Toast = ({ toast, onClose, theme = 'dark' }) => {
  if (!toast) return null;

  const isDark = theme === 'dark';

  const icons = {
    success: <CheckCircle2 size={17} style={{ color: isDark ? '#30D158' : '#16A34A', flexShrink: 0 }} />,
    error: <AlertCircle size={17} style={{ color: isDark ? '#FF453A' : '#DC2626', flexShrink: 0 }} />,
    info: <Info size={17} style={{ color: isDark ? '#E2E8F0' : '#0B0D12', flexShrink: 0 }} />
  };

  return (
    <div
      className="lg-capsule"
      style={{
        position: 'fixed',
        top: '84px',
        right: '24px',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '10px 16px',
        borderRadius: '9999px',
        backgroundColor: isDark ? 'rgba(14, 16, 20, 0.78)' : 'rgba(255, 255, 255, 0.84)',
        color: isDark ? '#FFFFFF' : '#0B0D12',
        border: `1px solid ${isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.92)'}`,
        boxShadow: isDark
          ? 'inset 0 1px 0 rgba(255, 255, 255, 0.34), 0 18px 44px -10px rgba(0, 0, 0, 0.85)'
          : 'inset 0 1px 0 rgba(255, 255, 255, 1), 0 16px 36px -10px rgba(15, 23, 42, 0.22)',
        backdropFilter: 'blur(30px) saturate(200%)',
        WebkitBackdropFilter: 'blur(30px) saturate(200%)',
        fontSize: '13.5px',
        fontWeight: '500',
        maxWidth: 'calc(100vw - 32px)',
        animation: 'fadeIn 0.24s cubic-bezier(0.22, 1, 0.36, 1) forwards',
      }}
    >
      {icons[toast.type || 'success']}
      <span>{toast.message}</span>
      {toast.actionLabel && toast.onAction && (
        <button
          type="button"
          data-testid="toast-action-btn"
          onClick={() => {
            const action = toast.onAction;
            onClose();
            action();
          }}
          style={{
            padding: '4px 12px',
            borderRadius: '9999px',
            border: `1px solid ${isDark ? 'rgba(74, 222, 128, 0.48)' : 'rgba(22, 163, 74, 0.36)'}`,
            backgroundColor: isDark ? 'rgba(48, 209, 88, 0.20)' : 'rgba(22, 163, 74, 0.12)',
            color: isDark ? '#4ADE80' : '#15803D',
            fontSize: '12px',
            fontWeight: '700',
            cursor: 'pointer',
            marginLeft: '4px',
          }}
        >
          {toast.actionLabel}
        </button>
      )}
      <button
        type="button"
        aria-label="Close notification"
        onClick={onClose}
        style={{
          background: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(15, 23, 42, 0.06)',
          border: 'none',
          borderRadius: '9999px',
          cursor: 'pointer',
          color: isDark ? 'rgba(255, 255, 255, 0.72)' : '#4B5565',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '22px',
          height: '22px',
          padding: 0,
          marginLeft: '2px',
          flexShrink: 0,
        }}
      >
        <X size={13} />
      </button>
    </div>
  );
};
