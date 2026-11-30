import React, { useState } from "react";
import {
  X,
  MessageSquare,
  Building2,
  Factory,
  Search
} from "lucide-react";
import { getBitrix24Context } from "../../services/bitrix24";
import { useBitrixModalScroll } from "../../hooks/useBitrixModalScroll";
import { B2BChatThreadPane } from "../Messenger/B2BChatThreadPane";
import { resolveChatUserName } from "../../lib/chatUser";

interface B2BOrderChatModalProps {
  orderId: string;
  orderName?: string;
  currentCompanyId: string;
  currentCompanyName?: string;
  currentCompanyType?: "Салон" | "Дизайнер" | "Производство" | string;
  currentUserName?: string;
  partnerCompanyId?: string;
  partnerCompanyName?: string;
  partnerDealId?: string | number | null;
  currentDealId?: string | number | null;
  onClose: () => void;
  onRead?: () => void;
  showAlert?: (title: string, msg: string) => void;
}

export const B2BOrderChatModal: React.FC<B2BOrderChatModalProps> = ({
  orderId,
  orderName,
  currentCompanyId,
  currentCompanyName = "Моя компания",
  currentCompanyType = "Салон",
  currentUserName,
  partnerCompanyId,
  partnerCompanyName = "Партнер",
  partnerDealId,
  currentDealId,
  onClose,
  onRead,
  showAlert = (t, m) => console.warn(`${t}: ${m}`)
}) => {
  const { modalRef, paddingTop } = useBitrixModalScroll(true);
  const b24Context = getBitrix24Context();
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const normalizedType = String(currentCompanyType || "").toLowerCase();
  const isProduction =
    normalizedType.includes("производ") ||
    normalizedType.includes("фабрик") ||
    normalizedType === "manufacturer";

  const linkedDeal = currentDealId || partnerDealId || b24Context?.dealId || null;
  const resolvedSenderName = resolveChatUserName(currentUserName, b24Context?.userName);
  const isBitrix24 = Boolean(
    b24Context?.isBitrix24 ||
      (typeof window !== "undefined" && ((window as any).BX24 || document.body?.classList.contains("b24-mode")))
  );

  return (
    <div
      ref={modalRef}
      style={{ paddingTop: paddingTop > 0 ? `${paddingTop}px` : undefined }}
      className={`fixed inset-0 z-[120] flex justify-center p-3 sm:p-4 bg-slate-950/60 backdrop-blur-xs overflow-y-auto ${
        isBitrix24 ? "items-start pt-3" : "items-start sm:items-center"
      }`}
    >
      <div
        className={`bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl flex flex-col overflow-hidden ${
          isBitrix24 ? "h-[580px] max-h-[580px]" : "h-[84vh] max-h-[740px]"
        }`}
      >
        {/* Header */}
        <div className="bg-slate-900 px-4 sm:px-5 py-3.5 text-white flex items-center justify-between shrink-0 border-b border-slate-800 gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-600/25 text-blue-300 border border-blue-400/30 flex items-center justify-center shrink-0">
              <MessageSquare className="w-4.5 h-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-sm sm:text-base truncate">
                  {orderName || `Заказ #${String(orderId).slice(0, 8)}`}
                </h3>
                {linkedDeal && (
                  <span className="text-[11px] font-mono text-slate-300 bg-white/10 px-1.5 py-0.5 rounded shrink-0">
                    #{String(linkedDeal).replace(/^b24_deal_/, "")}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-300 mt-0.5">
                <span className="flex items-center gap-1 text-sky-300 font-medium">
                  <Building2 className="w-3.5 h-3.5" />
                  {isProduction ? partnerCompanyName : currentCompanyName}
                </span>
                <span className="text-slate-500">⇄</span>
                <span className="flex items-center gap-1 text-indigo-300 font-medium">
                  <Factory className="w-3.5 h-3.5" />
                  {isProduction ? currentCompanyName : partnerCompanyName}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsSearchOpen((prev) => !prev)}
              className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                isSearchOpen
                  ? "bg-blue-600 text-white"
                  : "bg-white/10 hover:bg-white/20 text-white"
              }`}
              title="Поиск по чату"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer text-white"
              title="Закрыть чат"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Shared Telegram-style Conversation Pane */}
        <B2BChatThreadPane
          orderId={orderId}
          orderName={orderName}
          currentCompanyId={currentCompanyId}
          currentCompanyName={currentCompanyName}
          currentCompanyType={currentCompanyType}
          currentUserName={resolvedSenderName}
          currentUserPhone={b24Context?.userPhone || ""}
          partnerCompanyId={partnerCompanyId}
          partnerCompanyName={partnerCompanyName}
          currentDealId={currentDealId || b24Context?.dealId}
          partnerDealId={partnerDealId}
          isSearchOpen={isSearchOpen}
          onCloseSearch={() => setIsSearchOpen(false)}
          onRead={onRead}
          showAlert={showAlert}
          footerHint={
            <div className="flex items-center justify-between text-[11px] text-slate-400 px-0.5">
              <span>
                Отправитель: <strong className="text-slate-600">{resolvedSenderName}</strong>
                {" · "}
                <span>{currentCompanyName}</span>
              </span>
            </div>
          }
        />
      </div>
    </div>
  );
};
