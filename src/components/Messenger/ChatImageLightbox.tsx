import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  ZoomIn,
  ZoomOut
} from "lucide-react";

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

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[9999] bg-slate-950/92 backdrop-blur-xs flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Просмотр изображения"
    >
      {/* Top Toolbar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="h-14 px-4 sm:px-6 flex items-center justify-between text-white border-b border-white/10 shrink-0"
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
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            title={zoomed ? "Уменьшить" : "Увеличить"}
          >
            {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleDownload}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="Скачать изображение"
          >
            <Download className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors cursor-pointer"
            title="Закрыть (Esc)"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Main Image Stage */}
      <div className="flex-1 min-h-0 relative flex items-center justify-center p-4 sm:p-8 overflow-auto">
        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goPrev();
            }}
            className="fixed left-3 sm:left-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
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
              ? "max-w-none max-h-none w-auto h-auto scale-100 rounded-lg shadow-2xl cursor-zoom-out transition-all"
              : "max-w-full max-h-[80vh] rounded-lg shadow-2xl object-contain cursor-zoom-in transition-all"
          }
          style={zoomed ? { minWidth: "min(1200px, 165vw)" } : undefined}
        />

        {hasMultiple && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              goNext();
            }}
            className="fixed right-3 sm:right-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-white flex items-center justify-center transition-colors cursor-pointer"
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
          className="px-4 py-2.5 border-t border-white/10 flex items-center justify-center gap-2 overflow-x-auto shrink-0"
        >
          {images.map((img, i) => (
            <button
              key={`${img.name || "img"}-${i}`}
              type="button"
              onClick={() => {
                setZoomed(false);
                setIndex(i);
              }}
              className={`w-11 h-11 rounded-md overflow-hidden border-2 transition-opacity shrink-0 cursor-pointer ${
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
    </div>,
    document.body
  );
};
