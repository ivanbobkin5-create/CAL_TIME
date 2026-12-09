import { useEffect, useRef, useState } from "react";
import { computeBitrix24ModalTop, getBitrix24Context, installBitrix24ReadingPositionTracker } from "../services/bitrix24";

/**
 * Ensures modal dialogs inside Bitrix24 iframes appear precisely in the user's
 * current reading viewport without jumping to the top of the iframe.
 */
export function useBitrixModalScroll(isOpen: boolean = true, estimatedModalHeight = 560) {
  const modalRef = useRef<HTMLDivElement>(null);
  const [paddingTop, setPaddingTop] = useState<number>(() => {
    if (!isOpen || typeof window === "undefined") return 0;
    const isB24 = Boolean(
      getBitrix24Context()?.isBitrix24 ||
        (window as any).BX24 ||
        document.body?.classList.contains("b24-mode")
    );
    return isB24 ? computeBitrix24ModalTop(undefined, estimatedModalHeight) : 0;
  });

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    installBitrix24ReadingPositionTracker();

    const isB24 = Boolean(
      getBitrix24Context()?.isBitrix24 ||
        (window as any).BX24 ||
        document.body?.classList.contains("b24-mode")
    );

    if (isB24) {
      setPaddingTop(computeBitrix24ModalTop(undefined, estimatedModalHeight));
    } else {
      setPaddingTop(0);
    }
  }, [isOpen, estimatedModalHeight]);

  return { modalRef, paddingTop };
}
