import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, QrCode, Upload, Link2, CameraOff } from 'lucide-react';
import { Button, Input, FormMessage, IconButton } from './ui/index.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{16,128}$/;
const JOIN_PATH_RE = /^\/join\/([A-Za-z0-9_-]{16,128})\/?$/;

export function extractInviteToken(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Bare token
  if (TOKEN_RE.test(trimmed)) {
    return trimmed;
  }

  // Relative /join/<token>
  const relMatch = trimmed.match(JOIN_PATH_RE);
  if (relMatch) return relMatch[1];

  // Full URL with /join/<token> path
  try {
    const parsed = new URL(trimmed);
    const pathMatch = parsed.pathname.match(JOIN_PATH_RE);
    if (pathMatch) return pathMatch[1];
  } catch {
    // Not a valid URL
  }

  return null;
}

const QrScannerModal = ({ onClose }) => {
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);

  const [cameraError, setCameraError] = useState('');
  const [scanError, setScanError] = useState('');
  const [pasteValue, setPasteValue] = useState('');
  const [cameraActive, setCameraActive] = useState(false);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const handleClose = useCallback(() => {
    stopCamera();
    onClose();
  }, [stopCamera, onClose]);

  const handleDecodedValue = useCallback((raw) => {
    const token = extractInviteToken(raw);
    if (!token) {
      setScanError('Not a valid Kin invite link or code.');
      return false;
    }
    stopCamera();
    onClose();
    navigate(`/join/${encodeURIComponent(token)}`);
    return true;
  }, [stopCamera, onClose, navigate]);

  useEffect(() => {
    let mounted = true;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') handleClose();
    };
    document.addEventListener('keydown', onKeyDown);

    async function startScanner() {
      if (!window.isSecureContext) {
        if (mounted) {
          setCameraError('Camera access requires HTTPS (secure context). Upload a QR photo or paste the invite link below.');
        }
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        if (mounted) {
          setCameraError('Camera is not supported in this browser. Upload a QR photo or paste the invite link below.');
        }
        return;
      }

      try {
        const [{ default: jsQR }, stream] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
            audio: false,
          }),
        ]);

        if (!mounted) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
          setCameraActive(true);
        }

        const tick = () => {
          if (!mounted || !videoRef.current || !canvasRef.current) return;
          const video = videoRef.current;
          if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
            const canvas = canvasRef.current;
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height);
            if (code?.data) {
              if (handleDecodedValue(code.data)) return;
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      } catch (err) {
        if (!mounted) return;
        const name = err?.name || '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraError('Camera permission denied. Allow camera access or use the photo upload / paste options below.');
        } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
          setCameraError('No rear camera found on this device. Upload a QR photo or paste the invite link below.');
        } else {
          setCameraError('Could not start camera. Upload a QR photo or paste the invite link below.');
        }
      }
    }

    startScanner();
    return () => {
      mounted = false;
      document.removeEventListener('keydown', onKeyDown);
      stopCamera();
    };
  }, [handleClose, handleDecodedValue, stopCamera]);

  const handlePhotoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError('');
    try {
      const { default: jsQR } = await import('jsqr');
      const img = new Image();
      const objectUrl = URL.createObjectURL(file);
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0);
          const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          const code = jsQR(imageData.data, imageData.width, imageData.height);
          if (!code?.data) {
            setScanError('No QR code found in that image.');
          } else {
            handleDecodedValue(code.data);
          }
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        setScanError('Could not read the selected image.');
      };
      img.src = objectUrl;
    } catch {
      setScanError('Failed to decode QR image.');
    } finally {
      e.target.value = '';
    }
  };

  const handlePasteSubmit = (e) => {
    e.preventDefault();
    setScanError('');
    handleDecodedValue(pasteValue);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-[var(--bg)]"
      role="dialog"
      aria-modal="true"
      aria-label="Scan invite QR code"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 h-14 bg-[var(--surface)] border-b border-[var(--border)] shrink-0">
        <div className="flex items-center gap-2">
          <QrCode className="w-5 h-5 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold text-[var(--text)] font-inter">Scan Invite QR</h2>
        </div>
        <IconButton label="Close scanner" onClick={handleClose} size="sm">
          <X className="w-5 h-5" />
        </IconButton>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center gap-5 max-w-md w-full mx-auto">
        {/* Camera viewfinder */}
        <div className="relative w-full aspect-square max-h-[340px] rounded-[12px] overflow-hidden bg-black border border-[var(--border)] flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
          />
          <canvas ref={canvasRef} className="hidden" />
          {!cameraActive && (
            <div className="p-6 text-center flex flex-col items-center gap-2 text-white/80">
              <CameraOff className="w-8 h-8" aria-hidden="true" />
              <p className="text-xs font-inter">
                {cameraError || 'Starting rear camera…'}
              </p>
            </div>
          )}
        </div>

        {cameraError && (
          <FormMessage kind="warning" className="w-full">
            {cameraError}
          </FormMessage>
        )}
        {scanError && (
          <FormMessage kind="error" className="w-full">
            {scanError}
          </FormMessage>
        )}

        {/* Fallback 1: Upload QR photo */}
        <div className="w-full flex flex-col gap-2">
          <label className="w-full">
            <span className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold font-inter text-[var(--text)] hover:bg-[var(--surface-subtle)] cursor-pointer transition-base">
              <Upload className="w-4 h-4" aria-hidden="true" />
              Upload QR Photo
            </span>
            <input
              type="file"
              accept="image/*"
              onChange={handlePhotoUpload}
              className="sr-only"
            />
          </label>
        </div>

        {/* Fallback 2: Paste invite link or code */}
        <form onSubmit={handlePasteSubmit} className="w-full flex flex-col gap-2">
          <Input
            label="Or paste invite link or token"
            placeholder="https://…/join/… or invite token"
            value={pasteValue}
            onChange={(e) => setPasteValue(e.target.value)}
          />
          <Button type="submit" variant="secondary" size="md" className="w-full">
            <Link2 className="w-4 h-4" aria-hidden="true" />
            Open Invite
          </Button>
        </form>
      </div>
    </div>
  );
};

export default QrScannerModal;
