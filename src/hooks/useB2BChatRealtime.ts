import { useState, useEffect, useCallback, useRef } from "react";

export interface B2BChatAttachment {
  name: string;
  url?: string;
  base64?: string;
  mimeType?: string;
  size?: number;
}

export interface B2BChatReplyPreview {
  id: string;
  senderUserName: string;
  senderCompanyName?: string;
  text: string;
}

export interface B2BChatForwardedFrom {
  messageId: string;
  orderId: string;
  orderName: string;
  threadId?: string;
  dealId?: string;
  senderUserName: string;
  senderCompanyName?: string;
  text: string;
  createdAt?: string;
}

export interface B2BChatMessage {
  id: string;
  orderId: string;
  senderCompanyId: string;
  senderCompanyName: string;
  senderType: "salon" | "production";
  senderUserName: string;
  senderUserPhone?: string;
  text: string;
  attachments?: B2BChatAttachment[];
  replyTo?: B2BChatReplyPreview | null;
  forwardedFrom?: B2BChatForwardedFrom | null;
  editedAt?: string;
  createdAt: string;
}

export interface B2BChatThread {
  id: string;
  orderId: string;
  orderName: string;
  isGeneral?: boolean;
  aliases?: string[];
  dealIds?: string[];
  participants?: string[];
  salonCompanyId?: string;
  salonCompanyName?: string;
  salonCompanyLogo?: string;
  productionCompanyId?: string;
  productionCompanyName?: string;
  productionCompanyLogo?: string;
  salonDealId?: string;
  productionDealId?: string;
  lastMessage: string;
  lastSenderCompanyId: string;
  lastSenderCompanyName: string;
  lastSenderUserName: string;
  lastSenderType: "salon" | "production";
  lastMessageAt: string;
  unreadByCompany?: Record<string, number>;
  lastReadAtByCompany?: Record<string, string>;
  unreadCount?: number;
  messageCount?: number;
  isArchived?: boolean;
  archiveReason?: "completed_order" | "partner_unlinked" | "manual" | null;
  isPartnerLinked?: boolean;
  partnerUnlinked?: boolean;
}

export interface B2BChatPartnerStats {
  totalOrders: number;
  inWorkOrders: number;
  completedOrders: number;
  totalRevenue: number;
  lastOrderAt?: string;
}

export interface B2BChatPartner {
  id: string;
  name: string;
  city?: string;
  role: "Производство" | "Салон";
  logoUrl?: string;
  threadCount: number;
  unreadCount: number;
  lastMessageAt?: string;
  generalThreadId: string;
  isLinked?: boolean;
  isArchived?: boolean;
  stats: B2BChatPartnerStats;
}

export interface IncomingChatToast {
  id: string;
  thread: B2BChatThread;
  message: B2BChatMessage;
}

function playSubtleNotificationTone() {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(988, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    setTimeout(() => {
      try {
        ctx.close();
      } catch (_) {}
    }, 350);
  } catch (_) {}
}

export function threadMatchesDeal(thread: B2BChatThread, dealId?: string | number | null): boolean {
  if (!dealId) return false;
  const cleanDeal = String(dealId).trim().replace(/^b24_deal_/, "");
  if (!cleanDeal) return false;
  const dealIds = Array.isArray(thread.dealIds) ? thread.dealIds.map(String) : [];
  const aliases = Array.isArray(thread.aliases) ? thread.aliases.map(String) : [];
  return (
    dealIds.includes(cleanDeal) ||
    aliases.includes(cleanDeal) ||
    aliases.includes(`b24_deal_${cleanDeal}`) ||
    String(thread.salonDealId || "") === cleanDeal ||
    String(thread.productionDealId || "") === cleanDeal ||
    String(thread.orderId || "") === cleanDeal ||
    String(thread.orderId || "") === `b24_deal_${cleanDeal}`
  );
}

interface UseB2BChatRealtimeOptions {
  companyId?: string | null;
  dealId?: string | number | null;
  onIncomingMessage?: (payload: { message: B2BChatMessage; thread: B2BChatThread; aliases?: string[] }) => void;
}

export function useB2BChatRealtime({
  companyId,
  dealId,
  onIncomingMessage
}: UseB2BChatRealtimeOptions) {
  const [threads, setThreads] = useState<B2BChatThread[]>([]);
  const [isLoadingThreads, setIsLoadingThreads] = useState(false);
  const [hasLoadedThreads, setHasLoadedThreads] = useState(false);
  const [incomingToast, setIncomingToast] = useState<IncomingChatToast | null>(null);

  const onIncomingRef = useRef(onIncomingMessage);
  onIncomingRef.current = onIncomingMessage;

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasLoadedRef = useRef(false);

  const getThreadsCacheKey = (cid: string) => `b2b_chat_threads_v1:${cid}`;

  const persistThreadsCache = useCallback((cid: string, list: B2BChatThread[]) => {
    if (!cid || typeof window === "undefined") return;
    try {
      sessionStorage.setItem(getThreadsCacheKey(cid), JSON.stringify(list.slice(0, 120)));
    } catch (_) {}
  }, []);

  const fetchThreads = useCallback(async (silent = false) => {
    const cid = String(companyId || "").trim();
    if (!cid) return;
    if (!silent && !hasLoadedRef.current) {
      setIsLoadingThreads(true);
    }
    try {
      const qs = new URLSearchParams({ companyId: cid });
      if (dealId) qs.set("dealId", String(dealId));
      const res = await fetch(`/api/bitrix24/b2b-chat/threads?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.threads)) {
          setThreads(data.threads);
          persistThreadsCache(cid, data.threads);
        }
      }
    } catch (err) {
      console.warn("Could not load B2B chat threads:", err);
    } finally {
      setIsLoadingThreads(false);
      hasLoadedRef.current = true;
      setHasLoadedThreads(true);
    }
  }, [companyId, dealId, persistThreadsCache]);

  const markThreadRead = useCallback(
    async (opts: { threadId?: string; orderId?: string; dealId?: string | number | null }) => {
      const cid = String(companyId || "").trim();
      if (!cid) return;

      // Optimistic local zeroing
      setThreads((prev) =>
        prev.map((t) => {
          const matchesId =
            (opts.threadId && t.id === opts.threadId) ||
            (opts.orderId && (t.orderId === opts.orderId || t.aliases?.includes(opts.orderId))) ||
            (opts.dealId && threadMatchesDeal(t, opts.dealId));
          if (!matchesId) return t;
          return {
            ...t,
            unreadCount: 0,
            unreadByCompany: {
              ...(t.unreadByCompany || {}),
              [cid]: 0
            }
          };
        })
      );

      try {
        await fetch("/api/bitrix24/b2b-chat/mark-read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyId: cid,
            threadId: opts.threadId,
            orderId: opts.orderId,
            dealId: opts.dealId
          })
        });
      } catch (err) {
        console.warn("Failed to mark chat thread read:", err);
      }
    },
    [companyId]
  );

  useEffect(() => {
    const cid = String(companyId || "").trim();
    if (!cid) {
      setThreads([]);
      setHasLoadedThreads(false);
      hasLoadedRef.current = false;
      return;
    }

    // Instant paint from sessionStorage cache while fetching fresh threads in background
    let hydratedFromCache = false;
    try {
      const raw = sessionStorage.getItem(getThreadsCacheKey(cid));
      if (raw) {
        const cached = JSON.parse(raw);
        if (Array.isArray(cached) && cached.length > 0) {
          setThreads(cached);
          hasLoadedRef.current = true;
          setHasLoadedThreads(true);
          hydratedFromCache = true;
        }
      }
    } catch (_) {}

    fetchThreads(hydratedFromCache);

    let es: EventSource | null = null;
    try {
      es = new EventSource(`/api/bitrix24/b2b-chat/stream?companyId=${encodeURIComponent(cid)}`);

      es.addEventListener("chat:message", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const msg: B2BChatMessage | undefined = payload?.message;
          const incomingThread: B2BChatThread | undefined = payload?.thread;

          if (incomingThread) {
            const unreadForMe = Number(incomingThread.unreadByCompany?.[cid] || 0);
            const normalizedThread: B2BChatThread = {
              ...incomingThread,
              unreadCount: unreadForMe
            };

            setThreads((prev) => {
              const filtered = prev.filter((t) => t.id !== normalizedThread.id);
              return [normalizedThread, ...filtered].sort(
                (a, b) => new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime()
              );
            });

            if (msg && msg.senderCompanyId && msg.senderCompanyId !== cid) {
              playSubtleNotificationTone();
              setIncomingToast({
                id: msg.id,
                thread: normalizedThread,
                message: msg
              });
              if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
              toastTimerRef.current = setTimeout(() => {
                setIncomingToast(null);
              }, 7000);
            }

            if (msg) {
              onIncomingRef.current?.({
                message: msg,
                thread: normalizedThread,
                aliases: payload.aliases
              });
            }
          }
        } catch (_) {}
      });

      es.addEventListener("chat:read", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const ids: string[] = Array.isArray(payload?.threadIds) ? payload.threadIds.map(String) : [];
          const readerCompanyId = String(payload?.companyId || "");
          const readAt = String(payload?.readAt || new Date().toISOString());
          if (ids.length === 0) return;
          setThreads((prev) =>
            prev.map((t) => {
              if (!ids.includes(String(t.id))) return t;
              const isSelfRead = !readerCompanyId || readerCompanyId === cid;
              return {
                ...t,
                unreadCount: isSelfRead ? 0 : t.unreadCount,
                unreadByCompany: isSelfRead
                  ? { ...(t.unreadByCompany || {}), [cid]: 0 }
                  : t.unreadByCompany,
                lastReadAtByCompany: readerCompanyId
                  ? { ...(t.lastReadAtByCompany || {}), [readerCompanyId]: readAt }
                  : t.lastReadAtByCompany
              };
            })
          );
        } catch (_) {}
      });

      es.addEventListener("chat:threads-refresh", () => {
        fetchThreads(true);
      });

      es.addEventListener("chat:partner-history-deleted", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const deletedIds = new Set<string>(
            Array.isArray(payload?.deletedThreadIds) ? payload.deletedThreadIds.map(String) : []
          );
          const deletedPartnerId = String(payload?.partnerCompanyId || "").trim();
          setThreads((prev) => {
            const next = prev.filter((t) => {
              if (deletedIds.size > 0 && deletedIds.has(String(t.id))) return false;
              if (
                deletedPartnerId &&
                (String(t.salonCompanyId || "") === deletedPartnerId ||
                  String(t.productionCompanyId || "") === deletedPartnerId)
              ) {
                return false;
              }
              return true;
            });
            persistThreadsCache(cid, next);
            return next;
          });
        } catch (_) {}
        fetchThreads(true);
      });

      es.addEventListener("connected", () => {
        // Silent sync after reconnect so no missed messages slip through without UI flicker
        fetchThreads(true);
      });
    } catch (_) {}

    return () => {
      if (es) es.close();
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [companyId, fetchThreads, persistThreadsCache]);

  const totalUnread = threads.reduce((acc, t) => {
    if (t.isArchived) return acc;
    const cid = String(companyId || "").trim();
    const count =
      t.unreadCount !== undefined
        ? Number(t.unreadCount || 0)
        : Number(t.unreadByCompany?.[cid] || 0);
    return acc + count;
  }, 0);

  const dealThreads = dealId ? threads.filter((t) => threadMatchesDeal(t, dealId)) : [];
  const dealUnreadCount = dealThreads.reduce((acc, t) => {
    const cid = String(companyId || "").trim();
    const count =
      t.unreadCount !== undefined
        ? Number(t.unreadCount || 0)
        : Number(t.unreadByCompany?.[cid] || 0);
    return acc + count;
  }, 0);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setIncomingToast(null);
  }, []);

  return {
    threads,
    dealThreads,
    totalUnread,
    dealUnreadCount,
    isLoadingThreads,
    hasLoadedThreads,
    incomingToast,
    dismissToast,
    refreshThreads: fetchThreads,
    markThreadRead
  };
}
