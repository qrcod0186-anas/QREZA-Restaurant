import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { parseScannedQrPayload } from '../utils/qrCardParser';
import type { ParsedQrCard } from '../utils/qrCardParser';

interface QrCameraScannerProps {
  onScan: (parsed: ParsedQrCard) => void;
  onCancel?: () => void;
}

export function QrCameraScanner({ onScan, onCancel }: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeRef = useRef<boolean>(false);

  const [status, setStatus] = useState<'starting' | 'scanning' | 'error'>('starting');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastInvalidHint, setLastInvalidHint] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    activeRef.current = false;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setStatus('starting');
    setErrorMessage(null);
    setLastInvalidHint(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setStatus('error');
      setErrorMessage(
        'الكاميرا غير مدعومة في هذا المتصفح أو تم فتح التطبيق خارج اتصال HTTPS آمن.',
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;
      activeRef.current = true;

      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }

      video.srcObject = stream;
      video.setAttribute('playsinline', 'true');
      await video.play();
      setStatus('scanning');

      const tick = () => {
        if (!activeRef.current) return;
        const vid = videoRef.current;
        const canvas = canvasRef.current;

        if (vid && canvas && vid.readyState >= vid.HAVE_ENOUGH_DATA) {
          const width = vid.videoWidth;
          const height = vid.videoHeight;
          if (width > 0 && height > 0) {
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(vid, 0, 0, width, height);
              const imageData = ctx.getImageData(0, 0, width, height);
              const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                inversionAttempts: 'dontInvert',
              });

              if (decoded?.data) {
                const parsed = parseScannedQrPayload(decoded.data);
                if (parsed.ok && parsed.rawPayload) {
                  stopCamera();
                  onScan(parsed);
                  return;
                }
                setLastInvalidHint(
                  parsed.error || 'الكود الممسوح لا يحتوي على معرّف أو رمز بطاقة QR صالح.',
                );
              }
            }
          }
        }

        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    } catch (err) {
      stopCamera();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        setErrorMessage(
          'تم رفض إذن الوصول إلى الكاميرا. يرجى السماح باستخدام الكاميرا من إعدادات المتصفح ثم المحاولة مجددًا.',
        );
      } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        setErrorMessage('لم يتم العثور على كاميرا متصلة بهذا الجهاز.');
      } else if (name === 'NotReadableError' || name === 'TrackStartError') {
        setErrorMessage('الكاميرا مستخدمة حاليًا بواسطة تطبيق آخر. أغلق التطبيق وأعد المحاولة.');
      } else {
        setErrorMessage('تعذر تشغيل الكاميرا لمسح كارت QR. يرجى المحاولة مرة أخرى.');
      }
      setStatus('error');
    }
  }, [onScan, stopCamera]);

  useEffect(() => {
    void startCamera();
    return () => {
      stopCamera();
    };
  }, [startCamera, stopCamera]);

  return (
    <div className="p-3 rounded-2xl bg-obsidian/90 border border-gold/35 space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-bold text-gold-light flex items-center gap-1.5">
          <i className="fa-solid fa-camera text-gold" />
          {status === 'starting'
            ? 'جاري تشغيل الكاميرا...'
            : status === 'scanning'
              ? 'وجّه الكاميرا نحو كارت QR'
              : 'تعذر تشغيل الكاميرا'}
        </span>
        {onCancel && (
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onCancel();
            }}
            className="px-2.5 py-1 rounded-lg bg-charcoal border border-gold/25 text-neutral-300 text-[10px] font-bold hover:border-gold/50"
          >
            إغلاق الكاميرا
          </button>
        )}
      </div>

      {status === 'error' ? (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-xs text-red-200 space-y-2">
          <p>{errorMessage}</p>
          <button
            type="button"
            onClick={() => void startCamera()}
            className="px-3 py-1.5 rounded-lg bg-gold text-obsidian text-[11px] font-bold"
          >
            إعادة تشغيل الكاميرا
          </button>
        </div>
      ) : (
        <div className="relative rounded-2xl overflow-hidden bg-black border border-gold/25 aspect-video flex items-center justify-center">
          <video
            ref={videoRef}
            muted
            playsInline
            className="w-full h-full object-cover"
          />
          {status === 'scanning' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-40 h-40 border-2 border-gold rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
            </div>
          )}
          <canvas ref={canvasRef} className="hidden" />
        </div>
      )}

      {lastInvalidHint && status === 'scanning' && (
        <p className="text-[11px] text-amber-300 font-semibold">
          <i className="fa-solid fa-triangle-exclamation ml-1" />
          {lastInvalidHint}
        </p>
      )}
    </div>
  );
}
