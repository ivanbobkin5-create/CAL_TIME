import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  ZoomIn,
  ZoomOut
} from "lucide-react";
import { computeBitrix24ModalTop, getBitrix24Context } from "../../services/bitrix24";

export interface LightboxImageItem {
  src: string;
  name?: string;
  sender?: string;
  createdAt?: string;
}

interface ChatImageLightboxProps {
  images: LightboxImageItem[];
  initialIndex: number;
  onClose: () => void;
}

export const ChatImageLightbox: React.FC<ChatImageLightboxProps> = ({
  images,
  initialIndex,
  onClose
}) => {
  const [index, setIndex] = useState(() =>
    Math.max(0, Math.min(initialIndex, Math.max(0, images.length - 1)))
  );
  const [zoomed, setZoomed] = useState(false);

  const isBitrix24 = useMemo(() => {
    if (typeof window === "undefined") return false;
    return Boolean(
      getBitrix24Context()?.isBitrix24 ||
        (window as any).BX24 ||
        document.body?.classList.contains("b24-mode")
    );
  }, []);

  const b24Layout = useMemo(() => {
    if (!isBitrix24 || typeof window === "undefined") {
      return { paddingTop: 0, boxHeight: 0 };
    }
    const docH = Math.max(
      document.documentElement?.scrollHeight || 0,
      document.body?.scrollHeight || 0,
      window.innerHeight || 0
    );
    const boxHeight = Math.min(580, Math.max(360, docH - 48));
    const paddingTop = computeBitrix24ModalTop(undefined, boxHeight);
    return { paddingTop, boxHeight };
  }, [isBitrix24]);

  const current = images[index];
  const hasMultiple = images.length > 1;

  const goPrev = () => {
    setZoomed(false);
    setIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  const goNext = () => {
    setZoomed(false);
    setIndex((prev) => (prev + 1) % images.length);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft" && hasMultiple) {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight" && hasMultiple) {
        e.preventDefault();
        goNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [hasMultiple, images.length, onClose]);

  if (!current || typeof document === "undefined") return null;

  const handleDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
    const link = document.createElement("a");
    link.href = current.src;
    link.download = current.name || `photo_${index + 1}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const formattedDate = current.createdAt
    ? new Date(current.createdAt).toLocaleString("ru-RU", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
      })
    : "";

  const viewerContent = (
    <>
      {/* Top Toolbar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="h-13 px-4 sm:px-5 flex items-center justify-between text-white border-b border-white/10 shrink-0 bg-slate-950/90"
      >
        <div className="min-w-0 flex items-center gap-3">
          {hasMultiple && (
            <span className="text-xs font-semibold text-slate-300 tabular-nums shrink-0">
              {index + 1} / {images.length}
            </span>
          )}
          <div className="min-w-0">
            <div className="text-xs sm:text-sm font-semibold text-white truncate">
              {current.name || "Изображение"}
            </div>
            {(current.sender || formattedDate) && (
              <div className="text-[11px] text-slate-400 truncate">
                {[current.sender, formattedDate].filter(Boolean).join(" · ")}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            title={zoomed ? "Уменьшить" : "Увеличить"}
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="Скачать изображение"
          >
            <Download className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="Закрыть (Esc)"
          >
            <X className="w-4.5 h-4.5" />
          </button>
        </div>
      </div>

      {/* Main Image Stage */}
      <div
        onClick={(e) => {
          if (isBitrix24) e.stopPropagation();
        }}
        className="flex-1 min-h-0 relative flex items-center justify-center p-3 sm:p-5 overflow-auto bg-slate-950"
      >
        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="Предыдущее (←)"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <img
          src={current.src}
          alt={current.name || "Вложение"}
          onClick={(e) => {
            e.stopPropagation();
            setZoomed((z) => !z);
          }}
          className={
            zoomed
              ? "max-w-none max-h-none w-auto h-auto rounded-lg shadow-2xl cursor-zoom-out transition-all"
              : isBitrix24
                ? "max-w-full max-h-full w-auto h-auto rounded-lg shadow-2xl object-contain cursor-zoom-in transition-all"
                : "max-w-full max-h-[80vh] w-auto h-auto rounded-lg shadow-2xl object-contain cursor-zoom-in transition-all"
          }
          style={
            zoomed
              ? { minWidth: isBitrix24 ? "min(960px, 140%)" : "min(1200px, 165vw)" }
              : undefined
          }
        />

        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-20 w-9 h-9 rounded-full bg-black/60 hover:bg-black/85 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="Следующее (→)"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Thumbnail Strip when multiple images */}
      {hasMultiple && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="px-4 py-2 border-t border-white/10 flex items-center justify-center gap-2 overflow-x-auto shrink-0 bg-slate-950/90"
        >
          {images.map((img, i) => (
            <button
              key={`${img.name || "img"}-${i}`}
              type="button"
              onClick={() => {
                setZoomed(false);
                setIndex(i);
              }}
              className={`w-10 h-10 rounded-md overflow-hidden border-2 transition-opacity shrink-0 cursor-pointer ${
                i === index
                  ? "border-blue-400 opacity-100"
                  : "border-transparent opacity-50 hover:opacity-85"
              }`}
            >
              <img src={img.src} alt={img.name || ""} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </>
  );

  if (isBitrix24) {
    return createPortal(
      <div
        data-b24-lightbox="true"
        onClick={onClose}
        style={{ paddingTop: `${b24Layout.paddingTop}px` }}
        className="fixed inset-0 z-[9999] bg-slate-950/75 backdrop-blur-xs flex items-start justify-center px-3 pb-4 select-none overflow-y-auto"
        role="dialog"
        aria-modal="true"
        aria-label="Просмотр изображения"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ height: `${b24Layout.boxHeight}px`, maxHeight: `${b24Layout.boxHeight}px` }}
          className="w-full max-w-4xl rounded-2xl bg-slate-950 border border-white/15 shadow-2xl flex flex-col overflow-hidden"
        >
          {viewerContent}
        </div>
      </div>,
      document.body
    );
  }

  return createPortal(
    <div
      data-b24-lightbox="true"
      onClick={onClose}
      className="fixed inset-0 z-[9999] bg-slate-950/92 backdrop-blur-xs flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр изображения"
    >
      {viewerContent}
    </div>,
    document.body
  );
};
