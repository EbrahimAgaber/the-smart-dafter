import React, { useEffect, useRef, useState } from 'react';
import { Camera, X, Keyboard, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { BrowserMultiFormatReader, IScannerControls } from '@zxing/browser';
import { Language } from '../types';

interface BarcodeScannerModalProps {
  isOpen: boolean;
  lang: Language;
  onDetected: (code: string) => void;
  onClose: () => void;
}

/**
 * Cross-platform live barcode & QR scanner supporting both Android Chrome (native BarcodeDetector
 * fast-path) and iOS Safari / Firefox (@zxing/browser video decoder fallback), plus manual entry.
 */
export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({
  isOpen,
  lang,
  onDetected,
  onClose,
}) => {
  const isRtl = lang === 'ar';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const detectedLockRef = useRef(false);
  const [manualCode, setManualCode] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [engineLabel, setEngineLabel] = useState<'native' | 'zxing' | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    let cancelled = false;
    let nativeStream: MediaStream | null = null;
    let rafId: number | null = null;
    let zxingControls: IScannerControls | null = null;

    detectedLockRef.current = false;
    setCameraError(null);
    setEngineLabel(null);

    const handleCodeFound = (rawCode: string) => {
      const clean = rawCode.trim();
      if (!clean || detectedLockRef.current || cancelled) return;
      detectedLockRef.current = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(40);
        } catch {
          // Ignore vibration permission denial
        }
      }
      onDetected(clean);
      onClose();
    };

    const startZxingFallback = async () => {
      if (cancelled || !videoRef.current) return;
      try {
        const reader = new BrowserMultiFormatReader();
        setEngineLabel('zxing');
        zxingControls = await reader.decodeFromConstraints(
          {
            video: {
              facingMode: { ideal: 'environment' },
            },
          },
          videoRef.current,
          (result) => {
            if (result) {
              handleCodeFound(result.getText());
            }
          }
        );
        if (cancelled && zxingControls) {
          zxingControls.stop();
        }
      } catch (err) {
        if (!cancelled) {
          console.warn('ZXing camera scan error:', err);
          setCameraError(
            isRtl
              ? 'تعذر فتح الكاميرا. تأكد من منح إذن الكاميرا أو أدخل الباركود يدوياً أدناه.'
              : 'Could not access camera. Check permissions or enter barcode manually below.'
          );
        }
      }
    };

    const startScanner = async () => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError(
          isRtl
            ? 'الكاميرا غير متاحة في هذا المتصفح. يمكنك إدخال الباركود يدوياً.'
            : 'Camera is unavailable in this browser. Enter barcode manually below.'
        );
        return;
      }

      const supportsNativeDetector =
        typeof window !== 'undefined' && 'BarcodeDetector' in window;

      if (supportsNativeDetector) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
          });
          if (cancelled) {
            stream.getTracks().forEach((tr) => tr.stop());
            return;
          }
          nativeStream = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            await videoRef.current.play();
            setEngineLabel('native');
            const detector = new (window as any).BarcodeDetector({
              formats: [
                'ean_13',
                'ean_8',
                'upc_a',
                'upc_e',
                'code_128',
                'code_39',
                'itf',
                'qr_code',
              ],
            });
            const detectFrame = async () => {
              if (cancelled || detectedLockRef.current) return;
              if (videoRef.current && videoRef.current.readyState === 4) {
                try {
                  const barcodes = await detector.detect(videoRef.current);
                  if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
                    handleCodeFound(barcodes[0].rawValue);
                    return;
                  }
                } catch {
                  // Ignore single-frame decode glitches
                }
              }
              rafId = requestAnimationFrame(detectFrame);
            };
            rafId = requestAnimationFrame(detectFrame);
          }
          return;
        } catch {
          // If native BarcodeDetector fails, fall back cleanly to ZXing
          if (nativeStream) {
            nativeStream.getTracks().forEach((tr) => tr.stop());
            nativeStream = null;
          }
        }
      }

      await startZxingFallback();
    };

    startScanner();

    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (zxingControls) {
        try {
          zxingControls.stop();
        } catch {
          // Ignore stop errors
        }
      }
      if (nativeStream) {
        nativeStream.getTracks().forEach((tr) => tr.stop());
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [isOpen, isRtl, onDetected, onClose]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    onDetected(clean);
    setManualCode('');
    onClose();
  };

  return (
    <div
      id="modal-barcode-scanner"
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-cyan-50 text-cyan-700 flex items-center justify-center">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                {isRtl ? 'مسح الباركود بالكاميرا' : 'Scan Barcode'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {engineLabel === 'zxing'
                  ? isRtl
                    ? 'متوافق مع iOS و Android'
                    : 'Cross-platform iOS & Android scanner'
                  : isRtl
                  ? 'وجّه الكاميرا نحو الباركود'
                  : 'Point camera at barcode or QR code'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="p-4 space-y-3.5">
          {cameraError ? (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{cameraError}</span>
            </div>
          ) : (
            <div className="relative rounded-2xl overflow-hidden bg-slate-950 aspect-[4/3] border border-slate-200">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="w-full h-full object-cover"
              />
              {/* Scanning reticle */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
                <div className="w-full max-w-[240px] h-28 rounded-2xl border-2 border-cyan-400/90 shadow-[0_0_0_9999px_rgba(15,23,42,0.45)] flex items-center justify-center">
                  <div className="w-[88%] h-0.5 bg-cyan-400 animate-pulse rounded-full" />
                </div>
              </div>
            </div>
          )}

          {/* Manual Barcode Entry Fallback */}
          <form onSubmit={handleManualSubmit} className="space-y-2 pt-1">
            <label className="text-[11px] font-semibold text-slate-600 flex items-center gap-1.5">
              <Keyboard className="w-3.5 h-3.5 text-slate-400" />
              <span>{isRtl ? 'أو أدخل رقم الباركود يدوياً:' : 'Or enter barcode manually:'}</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder={isRtl ? 'مثال: 628100123456' : 'e.g. 628100123456'}
                className="flex-1 min-h-[42px] bg-slate-50 border border-slate-200 rounded-xl px-3 text-xs font-mono focus:bg-white focus:outline-none focus:border-cyan-600"
              />
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="min-h-[42px] px-4 rounded-xl bg-cyan-700 hover:bg-cyan-800 disabled:opacity-45 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isRtl ? 'إدخال' : 'Apply'}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
