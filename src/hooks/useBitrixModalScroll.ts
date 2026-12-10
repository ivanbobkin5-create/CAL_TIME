import { useEffect, useRef, useState } from "react";
import { computeBitrix24ModalTop, isBitrix24ModeActive, installBitrix24ReadingPositionTracker } from "../services/bitrix24";

/**
 * Ensures modal dialogs inside Bitrix24 iframes appear precisely in the user's
 * current reading viewport without jumping off-screen.
 */
export function useBitrixModalScroll(isOpen: boolean = true, estimatedModalHeight = 560) {
  const modalRef = useRef<HTMLDivElement>(null);
  const [paddingTop, setPaddingTop] = useState<number>(() => {
    if (!isOpen || typeof window === "undefined") return 0;
    return isBitrix24ModeActive() ? computeBitrix24ModalTop(undefined, estimatedModalHeight) : 0;
  });

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") {
      setPaddingTop(0);
      return;
    }
    installBitrix24ReadingPositionTracker();

    const updateTop = () => {
      if (isBitrix24ModeActive()) {
        setPaddingTop(computeBitrix24ModalTop(undefined, estimatedModalHeight));
      } else {
        setPaddingTop(0);
      }
    };

    const handleTopChange = (e: Event) => {
      if (!isBitrix24ModeActive()) {
        setPaddingTop(0);
        return;
      }
      const detailTop = (e as CustomEvent<{ top?: number }>)?.detail?.top;
      if (typeof detailTop === "number" && Number.isFinite(detailTop)) {
        setPaddingTop(detailTop);
      } else {
        updateTop();
      }
    };

    updateTop();
    window.addEventListener("b24:modal-top-change", handleTopChange as EventListener);
    window.addEventListener("resize", updateTop);

    return () => {
      window.removeEventListener("b24:modal-top-change", handleTopChange as EventListener);
      window.removeEventListener("resize", updateTop);
    };
  }, [isOpen, estimatedModalHeight]);

  return { modalRef, paddingTop };
}
