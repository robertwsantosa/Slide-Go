import React, { useEffect, useRef, useState } from 'react';
import { Camera, Loader2, RefreshCw, Upload, X } from 'lucide-react';

interface SnapTrackModalProps {
  open: boolean;
  onClose: () => void;
  onCaptureImage: (imageBase64: string, mimeType: 'image/jpeg' | 'image/png' | 'image/webp', hint: string) => Promise<void>;
}

/**
 * Snap Photo camera modal occupying ~75% of the usable screen.
 * Keeps live camera preview, optional hint input, and Capture & Build Track CTA
 * simultaneously visible with ZERO scrolling on normal desktop/laptop viewports.
 */
export const SnapTrackModal: React.FC<SnapTrackModalProps> = ({
  open,
  onClose,
  onCaptureImage,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [uploadedPreview, setUploadedPreview] = useState<{
    dataUrl: string;
    mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  } | null>(null);
  const [hint, setHint] = useState('');
  const [building, setBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setCameraReady(false);
    setCameraError(null);
    setBuildError(null);
    setUploadedPreview(null);

    async function initCam() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Camera unavailable on this device. Upload a photo below to build your track.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 960 }, height: { ideal: 540 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError('Could not access webcam. You can upload any photo below instead.');
        }
      }
    }

    void initCam();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [open]);

  if (!open) return null;

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const mime =
      file.type === 'image/png'
        ? 'image/png'
        : file.type === 'image/webp'
          ? 'image/webp'
          : 'image/jpeg';
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedPreview({ dataUrl: reader.result, mimeType: mime });
        setBuildError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCaptureAndBuild = async () => {
    setBuildError(null);
    let dataUrl = uploadedPreview?.dataUrl || '';
    let mimeType: 'image/jpeg' | 'image/png' | 'image/webp' =
      uploadedPreview?.mimeType || 'image/jpeg';

    if (!dataUrl) {
      const video = videoRef.current;
      if (!video || !cameraReady || video.videoWidth === 0) {
        setBuildError('Wait for camera preview or upload a photo first.');
        return;
      }
      const canvas = document.createElement('canvas');
      const targetW = Math.min(768, video.videoWidth);
      const targetH = Math.round((targetW / video.videoWidth) * video.videoHeight);
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, targetW, targetH);
      dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      mimeType = 'image/jpeg';
    }

    setBuilding(true);
    try {
      await onCaptureImage(dataUrl, mimeType, hint.trim());
      onClose();
    } catch (err) {
      setBuildError(
        err instanceof Error ? err.message : 'Failed to build track. Please retry.'
      );
    } finally {
      setBuilding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="snap-track-title"
    >
      {/* Fixed ~75% viewport container with flex layout -> zero scrolling needed */}
      <div className="flex h-[75vh] max-h-[660px] min-h-[430px] w-[min(92vw,920px)] flex-col overflow-hidden rounded-2xl border border-amber-400/35 bg-[#0c1220] text-slate-100 shadow-2xl">
        {/* Compact Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#090e1a] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <Camera className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h2 id="snap-track-title" className="font-display text-lg font-bold text-white">
              Snap-and-Generate AI Track
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Snap Photo modal"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Live Camera Preview Area (flex-1 min-h-0 guarantees bottom controls never clip!) */}
        <div className="relative flex flex-1 min-h-0 items-center justify-center overflow-hidden bg-[#060911] p-3">
          {uploadedPreview ? (
            <img
              src={uploadedPreview.dataUrl}
              alt="Selected photo for track generation"
              className="h-full w-full rounded-xl object-contain"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                muted
                playsInline
                className={`h-full w-full rounded-xl object-cover ${cameraReady ? 'opacity-100' : 'opacity-0'}`}
              />
              {!cameraReady && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                  {cameraError ? (
                    <>
                      <p className="max-w-md text-sm text-slate-300">{cameraError}</p>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-xl border border-sky-400/50 bg-sky-500/15 px-4 py-2 text-sm font-semibold text-sky-200 hover:bg-sky-500/25 cursor-pointer"
                      >
                        <Upload className="h-4 w-4" aria-hidden="true" />
                        <span>Choose Image File</span>
                      </button>
                    </>
                  ) : (
                    <div className="inline-flex items-center gap-2 text-sm text-slate-300">
                      <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                      <span>Starting live camera preview...</span>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Upload toggle chip in corner of preview */}
          <div className="absolute right-5 top-5 flex gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-[#090c14]/85 px-3 py-1.5 text-xs font-semibold text-white hover:border-sky-400 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              <span>{uploadedPreview ? 'Change Photo' : 'Use File'}</span>
            </button>
            {uploadedPreview && (
              <button
                type="button"
                onClick={() => setUploadedPreview(null)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-[#090c14]/85 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Live Cam</span>
              </button>
            )}
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handleFilePick}
            className="hidden"
            aria-label="Upload photo file"
          />
        </div>

        {/* Always-Visible Bottom Control Strip (Optional Hint + Capture & Build Track CTA) */}
        <div className="shrink-0 space-y-2 border-t border-white/10 bg-[#090e1a] px-5 py-3.5">
          {buildError && (
            <p className="text-xs font-medium text-rose-400" role="alert">
              {buildError}
            </p>
          )}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <label htmlFor="snap-track-hint" className="sr-only">
              Optional track style hint
            </label>
            <input
              id="snap-track-hint"
              type="text"
              maxLength={140}
              value={hint}
              onChange={(e) => setHint(e.target.value)}
              placeholder="Optional hint (e.g., midnight hawker alley, neon rooftop rain)..."
              className="h-11 flex-1 rounded-xl border border-white/15 bg-[#121a2d] px-3.5 text-sm text-white placeholder-slate-400 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleCaptureAndBuild}
              disabled={building || (!cameraReady && !uploadedPreview)}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#ff7a1a] px-5 font-display text-sm font-bold text-slate-950 shadow-lg transition-colors hover:bg-[#ff8f3a] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {building ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Building AI Track...</span>
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  <span>Capture &amp; Build Track</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
