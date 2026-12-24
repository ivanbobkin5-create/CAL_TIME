import React, { useState, useEffect } from "react";
import {
  Bell,
  X,
  CheckCheck,
  Info,
  AlertTriangle,
  Sparkles,
  Tag,
  Building2,
  Calendar,
  ChevronRight,
  MessageSquare,
  ArrowRight
} from "lucide-react";
import { cn } from "../../lib/utils";
import { B2BChatThread } from "../../hooks/useB2BChatRealtime";

export interface SystemNewsItem {
  id: string;
  title: string;
  content: string;
  type: "info" | "warning" | "update" | "promo";
  targetAudience: "all" | "production" | "salon" | "designer" | "private";
  targetCompanyId?: string;
  targetCompanyName?: string;
  targetUserEmail?: string;
  isBanner?: boolean;
  createdAt: string;
  updatedAt?: string;
  authorName?: string;
  isActive: boolean;
  actionType?: "open_general_chat";
  actionPartnerCompanyId?: string;
  actionPartnerCompanyName?: string;
  actionLabel?: string;
  adminOnly?: boolean;
}

interface NotificationCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  newsList: SystemNewsItem[];
  readNewsIds: string[];
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  companyData?: any;
  userData?: any;
  chatThreads?: B2BChatThread[];
  unreadChatCount?: number;
  currentCompanyId?: string;
  onOpenChatThread?: (thread: B2BChatThread) => void;
  onOpenMessenger?: () => void;
  onOpenGeneralChatWithPartner?: (partnerCompanyId: string, partnerCompanyName?: string) => void;
}

export const NotificationCenterModal: React.FC<NotificationCenterModalProps> = ({
  isOpen,
  onClose,
  newsList,
  readNewsIds,
  onMarkAsRead,
  onMarkAllAsRead,
  companyData,
  userData,
  chatThreads = [],
  unreadChatCount = 0,
  currentCompanyId,
  onOpenChatThread,
  onOpenMessenger,
  onOpenGeneralChatWithPartner
}) => {
  const [section, setSection] = useState<"messages" | "news">("news");
  const [filter, setFilter] = useState<"all" | "unread" | "important">("all");
  const [selectedNews, setSelectedNews] = useState<SystemNewsItem | null>(null);

  // Filter news relevant to current user and company
  const relevantNews = newsList.filter((item) => {
    if (!item.isActive) return false;
    if (item.adminOnly && userData?.role && userData.role !== "admin") return false;
    if (item.targetAudience === "all") return true;

    const compType = (companyData?.type || "").toLowerCase();
    const isProduction = compType.includes("производ") || companyData?.productionFormat === "own";
    const isSalon = compType.includes("салон");
    const isDesigner = compType.includes("дизайн");

    if (item.targetAudience === "production") return isProduction;
    if (item.targetAudience === "salon") return isSalon;
    if (item.targetAudience === "designer") return isDesigner;

    if (item.targetAudience === "private") {
      if (item.targetCompanyId && (item.targetCompanyId === companyData?.id || item.targetCompanyId === companyData?.alias)) {
        return true;
      }
      if (item.targetUserEmail && userData?.email && item.targetUserEmail.toLowerCase() === userData.email.toLowerCase()) {
        return true;
      }
      return false;
    }

    return true;
  });

  const displayNews = relevantNews.filter((item) => {
    const isRead = readNewsIds.includes(item.id);
    if (filter === "unread") return !isRead;
    if (filter === "important") return item.type === "warning" || item.isBanner;
    return true;
  });

  const unreadNewsCount = relevantNews.filter((n) => !readNewsIds.includes(n.id)).length;
  const totalUnread = unreadNewsCount + unreadChatCount;

  // Auto-select Messages tab when opening the bell if there are unread partner messages
  useEffect(() => {
    if (isOpen) {
      if (unreadChatCount > 0) {
        setSection("messages");
      } else if (unreadNewsCount > 0) {
        setSection("news");
      } else if (chatThreads.length > 0 && relevantNews.length === 0) {
        setSection("messages");
      } else {
        setSection("news");
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const getTypeBadge = (type: SystemNewsItem["type"]) => {
    switch (type) {
      case "warning":
        return {
          label: "Важное",
          icon: <AlertTriangle className="w-3.5 h-3.5" />,
          classes: "bg-amber-50 text-amber-700 border-amber-200"
        };
      case "update":
        return {
          label: "Обновление",
          icon: <Sparkles className="w-3.5 h-3.5" />,
          classes: "bg-blue-50 text-blue-700 border-blue-200"
        };
      case "promo":
        return {
          label: "Акция",
          icon: <Tag className="w-3.5 h-3.5" />,
          classes: "bg-emerald-50 text-emerald-700 border-emerald-200"
        };
      default:
        return {
          label: "Информация",
          icon: <Info className="w-3.5 h-3.5" />,
          classes: "bg-slate-100 text-slate-700 border-slate-200"
        };
    }
  };

  const formatDate = (iso: string) => {
    if (!iso) return "";
    try {
      const d = new Date(iso);
      return d.toLocaleDateString("ru-RU", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit"
      });
    } catch {
      return iso;
    }
  };

  const getThreadUnread = (t: B2BChatThread) => {
    if (t.unreadCount !== undefined) return Number(t.unreadCount || 0);
    if (currentCompanyId) return Number(t.unreadByCompany?.[currentCompanyId] || 0);
    return 0;
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs">
      <div className="fixed inset-0" onClick={onClose} />

      <div className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col max-h-[88vh] overflow-hidden z-10">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Bell className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">Центр уведомлений</h2>
                {totalUnread > 0 && (
                  <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-red-600 text-white tabular-nums">
                    {totalUnread}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500">Сообщения от партнеров и новости системы</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {section === "news" && unreadNewsCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllAsRead}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer border border-blue-200"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Прочитать все</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Section Tabs: Messages vs News */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSection("messages")}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 border",
                section === "messages"
                  ? "bg-white text-blue-700 border-slate-200 shadow-2xs"
                  : "text-slate-600 border-transparent hover:text-slate-900 hover:bg-white/60"
              )}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Сообщения</span>
              {unreadChatCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-blue-600 text-white text-[10px] font-bold tabular-nums">
                  {unreadChatCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setSection("news")}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 border",
                section === "news"
                  ? "bg-white text-blue-700 border-slate-200 shadow-2xs"
                  : "text-slate-600 border-transparent hover:text-slate-900 hover:bg-white/60"
              )}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Новости</span>
              {unreadNewsCount > 0 && (
                <span className="px-1.5 py-0.2 rounded bg-red-600 text-white text-[10px] font-bold tabular-nums">
                  {unreadNewsCount}
                </span>
              )}
            </button>
          </div>

          {section === "messages" && onOpenMessenger && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMessenger();
              }}
              className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer shrink-0"
            >
              <span>Весь мессенджер</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Messages Section */}
        {section === "messages" && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5">
            {chatThreads.length === 0 ? (
              <div className="py-12 text-center text-slate-400 space-y-2">
                <MessageSquare className="w-8 h-8 mx-auto text-slate-300" />
                <p className="text-sm font-semibold text-slate-700">Нет диалогов с партнерами</p>
                <p className="text-xs text-slate-500">
                  Новые сообщения от производства и салонов по заказам будут появляться здесь мгновенно.
                </p>
              </div>
            ) : (
              chatThreads.map((thread) => {
                const unread = getThreadUnread(thread);
                const dealNum = thread.dealIds?.[0];
                const partnerName =
                  thread.salonCompanyId === currentCompanyId
                    ? thread.productionCompanyName || "Производство"
                    : thread.salonCompanyName || thread.lastSenderCompanyName || "Партнер";

                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenChatThread?.(thread);
                    }}
                    className={cn(
                      "w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer flex items-start justify-between gap-3",
                      unread > 0
                        ? "bg-blue-50/50 border-blue-200 hover:bg-blue-50"
                        : "bg-white border-slate-200 hover:bg-slate-50"
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-slate-900 truncate">
                          {thread.orderName}
                        </span>
                        {dealNum && (
                          <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded shrink-0">
                            #{dealNum}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {partnerName} · {thread.lastSenderUserName}
                      </div>
                      <p className={cn("text-xs truncate", unread > 0 ? "text-slate-900 font-medium" : "text-slate-600")}>
                        {thread.lastMessage}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1.5 shrink-0">
                      <span className="text-[11px] text-slate-400 tabular-nums">
                        {formatDate(thread.lastMessageAt)}
                      </span>
                      {unread > 0 ? (
                        <span className="px-2 py-0.5 rounded-md bg-blue-600 text-white text-[11px] font-bold tabular-nums">
                          {unread}
                        </span>
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* News Section */}
        {section === "news" && (
          <>
            <div className="px-5 py-2.5 border-b border-slate-100 bg-white flex items-center justify-between gap-2 overflow-x-auto">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    filter === "all"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  )}
                >
                  Все ({relevantNews.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilter("unread")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5",
                    filter === "unread"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  )}
                >
                  <span>Непрочитанные</span>
                  {unreadNewsCount > 0 && <span className="tabular-nums">({unreadNewsCount})</span>}
                </button>
                <button
                  type="button"
                  onClick={() => setFilter("important")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-xs font-semibold transition-colors cursor-pointer",
                    filter === "important"
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  )}
                >
                  Важные
                </button>
              </div>

              {unreadNewsCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllAsRead}
                  className="sm:hidden text-xs font-semibold text-blue-600 hover:underline shrink-0 cursor-pointer"
                >
                  Прочитать все
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {displayNews.length === 0 ? (
                <div className="py-12 text-center text-slate-400 space-y-2">
                  <Bell className="w-8 h-8 mx-auto text-slate-300" />
                  <p className="text-sm font-semibold text-slate-600">Нет новостей в этом разделе</p>
                  <p className="text-xs text-slate-400">Когда администрация опубликует обновление, оно появится здесь</p>
                </div>
              ) : (
                displayNews.map((item) => {
                  const isRead = readNewsIds.includes(item.id);
                  const badge = getTypeBadge(item.type);
                  const isExpanded = selectedNews?.id === item.id;

                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (!isRead) onMarkAsRead(item.id);
                        setSelectedNews((prev) => (prev?.id === item.id ? null : item));
                      }}
                      className={cn(
                        "p-4 rounded-xl transition-colors cursor-pointer border group",
                        !isRead
                          ? "bg-blue-50/40 border-blue-200 hover:bg-blue-50/70"
                          : "bg-white border-slate-200 hover:bg-slate-50"
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1.5 flex-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider border flex items-center gap-1",
                                badge.classes
                              )}
                            >
                              {badge.icon}
                              <span>{badge.label}</span>
                            </span>

                            <span className="text-[11px] text-slate-400 flex items-center gap-1 ml-auto tabular-nums">
                              <Calendar className="w-3 h-3" />
                              <span>{formatDate(item.createdAt)}</span>
                            </span>
                          </div>

                          <h3
                            className={cn(
                              "text-sm font-semibold text-slate-900 group-hover:text-blue-600 transition-colors",
                              !isRead && "font-bold"
                            )}
                          >
                            {item.title}
                          </h3>

                          <div
                            className={cn(
                              "text-xs text-slate-600 whitespace-pre-wrap leading-relaxed",
                              !isExpanded && "line-clamp-2"
                            )}
                          >
                            {item.content}
                          </div>

                          {item.actionType === "open_general_chat" && item.actionPartnerCompanyId && onOpenGeneralChatWithPartner && (
                            <div className="pt-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (!isRead) onMarkAsRead(item.id);
                                  onClose();
                                  onOpenGeneralChatWithPartner(
                                    item.actionPartnerCompanyId!,
                                    item.actionPartnerCompanyName
                                  );
                                }}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
                              >
                                <MessageSquare className="w-3.5 h-3.5" />
                                <span>{item.actionLabel || "Открыть общий чат"}</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="shrink-0 pt-1 text-slate-400 group-hover:text-blue-600 transition-colors">
                          <ChevronRight className={cn("w-4 h-4 transition-transform", isExpanded && "rotate-90")} />
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-400" />
            <span>{companyData?.name || "Компания"}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-900 hover:bg-black text-white font-semibold rounded-lg transition-colors cursor-pointer"
          >
            Закрыть
          </button>
        </div>
      </div>
    </div>
  );
};
