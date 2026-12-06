import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, QrCode, Copy, Check, Download } from 'lucide-react';
import { toSafeHttpUrl } from '../utils/linkUtils';
import { useDialogA11y } from '../hooks/useDialogA11y';

export function QrCodeModal({ isOpen, onClose, link }) {
  const [copied, setCopied] = useState(false);
  const [qrState, setQrState] = useState({ url: '', svg: '', error: '' });

  useDialogA11y(isOpen, onClose);

  const rawTargetUrl = link?.url || link?.link || '';
  const safeTargetUrl = isOpen && link ? toSafeHttpUrl(rawTargetUrl) : null;

  useEffect(() => {
    if (!safeTargetUrl) return undefined;
    let active = true;

    QRCode.toString(safeTargetUrl, {
      type: 'svg',
      margin: 2,
      width: 256,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((svg) => {
        if (active) {
          setQrState({ url: safeTargetUrl, svg, error: '' });
        }
      })
      .catch(() => {
        if (active) {
          setQrState({
            url: safeTargetUrl,
            svg: '',
            error: 'Unable to generate local QR code for this URL.',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [safeTargetUrl]);

  if (!isOpen || !link) return null;

  const isCurrent = qrState.url === safeTargetUrl;
  const activeSvg = safeTargetUrl && isCurrent ? qrState.svg : '';
  const qrDataUri = activeSvg
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(activeSvg)}`
    : '';
  const qrError = !safeTargetUrl
    ? 'Only valid HTTP or HTTPS URLs can be encoded into a QR code.'
    : isCurrent
      ? qrState.error
      : '';

  const handleCopy = () => {
    const valueToCopy = safeTargetUrl || rawTargetUrl;
    if (!valueToCopy) return;
    navigator.clipboard.writeText(valueToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownload = () => {
    if (!activeSvg) return;
    const blob = new Blob([activeSvg], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `QRCode-${(link.title || 'link').replace(/[^a-zA-Z0-9]/g, '_')}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Link QR Code"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden p-6 text-center space-y-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-indigo-400 font-semibold text-sm">
            <QrCode className="w-4 h-4" />
            <span>Scan to Open on Mobile</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close QR modal"
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* QR Code Container (100% locally generated SVG - zero external requests) */}
        <div className="p-4 bg-white rounded-2xl shadow-inner flex items-center justify-center mx-auto w-64 h-64 border border-slate-200">
          {qrDataUri ? (
            <img
              src={qrDataUri}
              alt="Local Link QR Code"
              className="w-full h-full object-contain"
              loading="eager"
            />
          ) : qrError ? (
            <p className="text-xs text-red-600 font-medium px-3">{qrError}</p>
          ) : (
            <p className="text-xs text-slate-500 font-medium">Generating QR code...</p>
          )}
        </div>

        {/* Link Info */}
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-white line-clamp-1">{link.title || 'Saved Link'}</h3>
          <p className="text-xs text-slate-400 line-clamp-1 break-all">{safeTargetUrl || rawTargetUrl}</p>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-center gap-2 pt-2">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors border border-slate-700"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy URL'}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={!activeSvg}
            className="flex-1 py-2 px-3 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-indigo-600/30"
          >
            <Download className="w-3.5 h-3.5" />
            Download SVG
          </button>
        </div>
      </div>
    </div>
  );
}
