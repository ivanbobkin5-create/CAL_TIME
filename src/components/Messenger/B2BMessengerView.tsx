import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  MessageSquare,
  MessageSquarePlus,
  Search,
  Loader2,
  Building2,
  Factory,
  ArrowLeft,
  ExternalLink,
  Inbox,
  ChevronLeft,
  ChevronRight,
  Layers,
  X
} from "lucide-react";
import { cn } from "../../lib/utils";
import { B2BChatPartner, B2BChatThread } from "../../hooks/useB2BChatRealtime";
import { B2BChatThreadPane } from "./B2BChatThreadPane";
import { buildGeneralChatOrderId, extractCompanyLogo, resolveChatUserName } from "../../lib/chatUser";
import { getBitrix24Context } from "../../services/bitrix24";

interface B2BMessengerViewProps {
  companyId: string;
  companyName: string;
  companyType?: string;
  userName?: string;
  userPhone?: string;
  threads: B2BChatThread[];
  isLoadingThreads?: boolean;
  initialThreadId?: string | null;
  initialPartnerId?: string | null;
  initialPartnerName?: string | null;
  onConsumeInitialPartner?: () => void;
  projects?: any[];
  allCompanies?: any[];
  onOpenProject?: (project: any) => void;
  onMarkThreadRead: (opts: { threadId?: string; orderId?: string; dealId?: string | number | null }) => void;
  onRefreshThreads: () => void;
  showAlert?: (title: string, msg: string) => void;
}

function formatShortTime(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    const now = new Date();
    const isSameDay =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    if (isSameDay) {
      return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
    }
    return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
  } catch {
    return "";
  }
}

function formatCurrencyCompact(value: number): string {
  if (!value || !Number.isFinite(value)) return "0 ₽";
  return `${Math.round(value).toLocaleString("ru-RU")} ₽`;
}

interface CompanyAvatarProps {
  logoUrl?: string;
  name: string;
  role: "Производство" | "Салон";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const CompanyAvatar: React.FC<CompanyAvatarProps> = ({
  logoUrl,
  name,
  role,
  size = "md",
  className
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [logoUrl]);

  const sizeClass =
    size === "sm"
      ? "w-8 h-8 rounded-lg"
      : size === "lg"
      ? "w-10 h-10 rounded-xl"
      : "w-9 h-9 rounded-lg";

  const iconClass = size === "sm" ? "w-4 h-4" : size === "lg" ? "w-5 h-5" : "w-4 h-4";

  if (logoUrl && !imgFailed) {
    return (
      <div
        className={cn(
          sizeClass,
          "bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 p-1",
          className
        )}
      >
        <img
          src={logoUrl}
          alt={name}
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        sizeClass,
        "flex items-center justify-center shrink-0 border",
        role === "Производство"
          ? "bg-slate-100 text-slate-700 border-slate-200"
          : "bg-blue-50 text-blue-700 border-blue-200",
        className
      )}
    >
      {role === "Производство" ? <Factory className={iconClass} /> : <Building2 className={iconClass} />}
    </div>
  );
};

export const B2BMessengerView: React.FC<B2BMessengerViewProps> = ({
  companyId,
  companyName,
  companyType = "Салон",
  userName,
  userPhone = "",
  threads,
  isLoadingThreads = false,
  initialThreadId,
  initialPartnerId,
  initialPartnerName,
  onConsumeInitialPartner,
  projects = [],
  allCompanies = [],
  onOpenProject,
  onMarkThreadRead,
  onRefreshThreads,
  showAlert
}) => {
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(initialThreadId || null);
  const [selectedPartnerId, setSelectedPartnerId] = useState<string | null>(null);
  const [virtualGeneralThread, setVirtualGeneralThread] = useState<B2BChatThread | null>(null);
  const [partners, setPartners] = useState<B2BChatPartner[]>([]);
  const [isLoadingPartners, setIsLoadingPartners] = useState(false);
  const [isPartnerPickerOpen, setIsPartnerPickerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<"all" | "unread">("all");
  const [mobileShowChat, setMobileShowChat] = useState(Boolean(initialThreadId));
  const [isChatSearchOpen, setIsChatSearchOpen] = useState(false);

  const sliderRef = useRef<HTMLDivElement>(null);
  const resolvedUserName = useMemo(() => resolveChatUserName(userName), [userName]);

  const isProduction = useMemo(() => {
    const t = String(companyType || "").toLowerCase();
    return t.includes("производ") || t.includes("фабрик") || t === "manufacturer";
  }, [companyType]);

  // Fetch connected partners with logos & live partnership order statistics
  const loadPartners = useCallback(async (silent = false) => {
    const cid = String(companyId || "").trim();
    if (!cid) return;
    if (!silent) setIsLoadingPartners(true);
    try {
      const res = await fetch(`/api/bitrix24/b2b-chat/partners?companyId=${encodeURIComponent(cid)}`);
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.partners)) {
          setPartners(data.partners);
          try {
            sessionStorage.setItem(`b2b_chat_partners_v1:${cid}`, JSON.stringify(data.partners));
          } catch (_) {}
        }
      }
    } catch (err) {
      console.warn("Could not load connected B2B partners:", err);
    } finally {
      setIsLoadingPartners(false);
    }
  }, [companyId]);

  useEffect(() => {
    const cid = String(companyId || "").trim();
    let hasCached = false;
    if (cid) {
      try {
        const raw = sessionStorage.getItem(`b2b_chat_partners_v1:${cid}`);
        if (raw) {
          const cached = JSON.parse(raw);
          if (Array.isArray(cached) && cached.length > 0) {
            setPartners(cached);
            hasCached = true;
          }
        }
      } catch (_) {}
    }
    loadPartners(hasCached);
  }, [companyId, loadPartners]);

  useEffect(() => {
    if (initialThreadId) {
      setSelectedThreadId(initialThreadId);
      setVirtualGeneralThread(null);
      setMobileShowChat(true);
    }
  }, [initialThreadId]);

  useEffect(() => {
    if (!selectedThreadId && !virtualGeneralThread && threads.length > 0) {
      setSelectedThreadId(threads[0].id);
    }
  }, [threads, selectedThreadId, virtualGeneralThread]);

  // Build fast lookup map of company logos from allCompanies + partners
  const companyMetaById = useMemo(() => {
    const map = new Map<string, { name: string; logoUrl: string; city: string; role: "Производство" | "Салон" }>();
    for (const c of allCompanies || []) {
      if (!c?.id) continue;
      const rawType = String(c.type || c.companyType || "").toLowerCase();
      const cIsProd = rawType.includes("производ") || rawType.includes("фабрик") || rawType === "manufacturer";
      map.set(String(c.id), {
        name: String(c.name || c.companyName || "").trim(),
        logoUrl: extractCompanyLogo(c),
        city: String(c.city || c.companyInfo?.city || "").trim(),
        role: cIsProd ? "Производство" : "Салон"
      });
    }
    for (const p of partners) {
      const existing = map.get(p.id);
      map.set(p.id, {
        name: p.name || existing?.name || "",
        logoUrl: p.logoUrl || existing?.logoUrl || "",
        city: p.city || existing?.city || "",
        role: p.role
      });
    }
    return map;
  }, [allCompanies, partners]);

  const getThreadUnread = useCallback(
    (t: B2BChatThread) => {
      if (t.unreadCount !== undefined) return Number(t.unreadCount || 0);
      return Number(t.unreadByCompany?.[companyId] || 0);
    },
    [companyId]
  );

  const getPartnerInfo = useCallback(
    (t: B2BChatThread) => {
      const iAmProductionSide =
        isProduction ||
        (t.productionCompanyId && t.productionCompanyId === companyId && t.salonCompanyId !== companyId);

      if (iAmProductionSide) {
        const pid = String(t.salonCompanyId || "").trim();
        const meta = pid ? companyMetaById.get(pid) : undefined;
        return {
          partnerId: pid,
          partnerName:
            meta?.name ||
            t.salonCompanyName ||
            (t.lastSenderCompanyId !== companyId ? t.lastSenderCompanyName : "Салон-партнер"),
          partnerLogo: t.salonCompanyLogo || meta?.logoUrl || "",
          partnerCity: meta?.city || "",
          partnerRole: "Салон" as const,
          partnerDealId: t.salonDealId || t.dealIds?.[0] || null,
          myDealId: t.productionDealId || t.dealIds?.[0] || null
        };
      }

      const pid = String(t.productionCompanyId || "").trim();
      const meta = pid ? companyMetaById.get(pid) : undefined;
      return {
        partnerId: pid,
        partnerName:
          meta?.name ||
          t.productionCompanyName ||
          (t.lastSenderCompanyId !== companyId ? t.lastSenderCompanyName : "Производство"),
        partnerLogo: t.productionCompanyLogo || meta?.logoUrl || "",
        partnerCity: meta?.city || "",
        partnerRole: "Производство" as const,
        partnerDealId: t.productionDealId || t.dealIds?.[0] || null,
        myDealId: t.salonDealId || t.dealIds?.[0] || null
      };
    },
    [companyId, isProduction, companyMetaById]
  );

  // Merge live thread counts & unread counts into partners list
  const enrichedPartners = useMemo(() => {
    const byId = new Map<string, B2BChatPartner>();
    for (const p of partners) {
      const meta = companyMetaById.get(p.id);
      byId.set(p.id, {
        ...p,
        logoUrl: p.logoUrl || meta?.logoUrl || "",
        city: p.city || meta?.city || "",
        threadCount: 0,
        unreadCount: 0
      });
    }

    // Ensure every partner present in existing threads also appears in the slider
    for (const t of threads) {
      const info = getPartnerInfo(t);
      if (!info.partnerId || info.partnerId === companyId) continue;
      if (!byId.has(info.partnerId)) {
        const meta = companyMetaById.get(info.partnerId);
        byId.set(info.partnerId, {
          id: info.partnerId,
          name: info.partnerName,
          city: info.partnerCity || meta?.city || "",
          role: info.partnerRole,
          logoUrl: info.partnerLogo || meta?.logoUrl || "",
          threadCount: 0,
          unreadCount: 0,
          lastMessageAt: t.lastMessageAt,
          generalThreadId: buildGeneralChatOrderId(companyId, info.partnerId),
          stats: { totalOrders: 0, inWorkOrders: 0, completedOrders: 0, totalRevenue: 0 }
        });
      }
      const entry = byId.get(info.partnerId)!;
      entry.threadCount += 1;
      entry.unreadCount += getThreadUnread(t);
      if (t.lastMessageAt && (!entry.lastMessageAt || t.lastMessageAt > entry.lastMessageAt)) {
        entry.lastMessageAt = t.lastMessageAt;
      }
    }

    // Also include connected companies from allCompanies if backend list hasn't returned them yet
    for (const c of allCompanies || []) {
      if (!c?.id || String(c.id) === companyId || c.isBlocked) continue;
      const cid = String(c.id);
      if (byId.has(cid)) continue;
      const isConnected = isProduction
        ? String(c.manufacturerId || "") === companyId
        : false;
      if (!isConnected) continue;
      byId.set(cid, {
        id: cid,
        name: String(c.name || c.companyName || `Компания ${cid.slice(0, 6)}`),
        city: String(c.city || c.companyInfo?.city || "").trim(),
        role: "Салон",
        logoUrl: extractCompanyLogo(c),
        threadCount: 0,
        unreadCount: 0,
        generalThreadId: buildGeneralChatOrderId(companyId, cid),
        stats: { totalOrders: 0, inWorkOrders: 0, completedOrders: 0, totalRevenue: 0 }
      });
    }

    return Array.from(byId.values()).sort((a, b) => {
      if (b.unreadCount !== a.unreadCount) return b.unreadCount - a.unreadCount;
      if (b.threadCount !== a.threadCount) return b.threadCount - a.threadCount;
      return a.name.localeCompare(b.name, "ru");
    });
  }, [partners, threads, allCompanies, companyId, isProduction, companyMetaById, getPartnerInfo, getThreadUnread]);

  const selectedPartner = useMemo(
    () => (selectedPartnerId ? enrichedPartners.find((p) => p.id === selectedPartnerId) || null : null),
    [enrichedPartners, selectedPartnerId]
  );

  // Open or create a general non-order chat with a specific partner
  const openGeneralChatWithPartner = useCallback(
    (partner: B2BChatPartner) => {
      const genId = partner.generalThreadId || buildGeneralChatOrderId(companyId, partner.id);
      const existing = threads.find(
        (t) =>
          t.id === genId ||
          t.orderId === genId ||
          t.aliases?.includes(genId) ||
          (Boolean(t.isGeneral || String(t.orderId || "").startsWith("general__")) &&
            (t.salonCompanyId === partner.id || t.productionCompanyId === partner.id))
      );

      setSelectedPartnerId(partner.id);
      setIsPartnerPickerOpen(false);
      setIsChatSearchOpen(false);
      setMobileShowChat(true);

      if (existing) {
        setVirtualGeneralThread(null);
        setSelectedThreadId(existing.id);
        return;
      }

      const virtualThread: B2BChatThread = {
        id: genId,
        orderId: genId,
        orderName: `Общий чат · ${partner.name}`,
        isGeneral: true,
        aliases: [genId],
        dealIds: [],
        participants: [companyId, partner.id],
        salonCompanyId: isProduction ? partner.id : companyId,
        salonCompanyName: isProduction ? partner.name : companyName,
        salonCompanyLogo: isProduction ? partner.logoUrl : "",
        productionCompanyId: isProduction ? companyId : partner.id,
        productionCompanyName: isProduction ? companyName : partner.name,
        productionCompanyLogo: isProduction ? "" : partner.logoUrl,
        lastMessage: "Начните общий диалог без привязки к заказу",
        lastSenderCompanyId: "",
        lastSenderCompanyName: "",
        lastSenderUserName: "",
        lastSenderType: isProduction ? "production" : "salon",
        lastMessageAt: new Date().toISOString(),
        unreadCount: 0,
        messageCount: 0
      };
      setVirtualGeneralThread(virtualThread);
      setSelectedThreadId(genId);
    },
    [companyId, companyName, isProduction, threads]
  );

  // If the virtual general thread now exists in real persisted threads, drop the virtual placeholder
  useEffect(() => {
    if (!virtualGeneralThread) return;
    const persisted = threads.find(
      (t) =>
        t.id === virtualGeneralThread.id ||
        t.orderId === virtualGeneralThread.orderId ||
        t.aliases?.includes(virtualGeneralThread.orderId)
    );
    if (persisted) {
      setVirtualGeneralThread(null);
      setSelectedThreadId(persisted.id);
    }
  }, [threads, virtualGeneralThread]);

  // Deep-link directly into a partner's General Chat (e.g. from Notification Center)
  useEffect(() => {
    const targetPid = String(initialPartnerId || "").trim();
    if (!targetPid || targetPid === companyId) return;

    const existingPartner = enrichedPartners.find((p) => p.id === targetPid);
    const meta = companyMetaById.get(targetPid);
    const partnerToOpen: B2BChatPartner = existingPartner || {
      id: targetPid,
      name: String(initialPartnerName || meta?.name || `Компания ${targetPid.slice(0, 6)}`),
      city: meta?.city || "",
      role: isProduction ? "Салон" : "Производство",
      logoUrl: meta?.logoUrl || "",
      threadCount: 0,
      unreadCount: 0,
      generalThreadId: buildGeneralChatOrderId(companyId, targetPid),
      stats: { totalOrders: 0, inWorkOrders: 0, completedOrders: 0, totalRevenue: 0 }
    };

    openGeneralChatWithPartner(partnerToOpen);
    onConsumeInitialPartner?.();
  }, [
    initialPartnerId,
    initialPartnerName,
    companyId,
    isProduction,
    enrichedPartners,
    companyMetaById,
    openGeneralChatWithPartner,
    onConsumeInitialPartner
  ]);

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = threads.filter((t) => {
      if (filterMode === "unread" && getThreadUnread(t) === 0) return false;
      const partner = getPartnerInfo(t);
      if (selectedPartnerId && partner.partnerId !== selectedPartnerId) return false;
      if (!q) return true;
      return (
        String(t.orderName || "").toLowerCase().includes(q) ||
        String(partner.partnerName || "").toLowerCase().includes(q) ||
        String(t.lastMessage || "").toLowerCase().includes(q) ||
        (t.dealIds || []).some((d) => String(d).includes(q))
      );
    });

    // Pin general chat to top when filtering by a specific partner
    if (selectedPartnerId) {
      return [...list].sort((a, b) => {
        const aGen = Boolean(a.isGeneral || String(a.orderId || "").startsWith("general__"));
        const bGen = Boolean(b.isGeneral || String(b.orderId || "").startsWith("general__"));
        if (aGen !== bGen) return aGen ? -1 : 1;
        return new Date(b.lastMessageAt || 0).getTime() - new Date(a.lastMessageAt || 0).getTime();
      });
    }
    return list;
  }, [threads, searchQuery, filterMode, selectedPartnerId, getPartnerInfo, getThreadUnread]);

  const activeThread = useMemo(() => {
    const found = threads.find((t) => t.id === selectedThreadId);
    if (found) return found;
    if (virtualGeneralThread && virtualGeneralThread.id === selectedThreadId) {
      return virtualGeneralThread;
    }
    return null;
  }, [threads, selectedThreadId, virtualGeneralThread]);

  const activePartnerInfo = useMemo(
    () => (activeThread ? getPartnerInfo(activeThread) : null),
    [activeThread, getPartnerInfo]
  );

  const activeIsGeneral = useMemo(
    () => Boolean(activeThread && (activeThread.isGeneral || String(activeThread.orderId || "").startsWith("general__"))),
    [activeThread]
  );

  // Compute combined partnership statistics for active general chat header (backend stats + local projects fallback)
  const activePartnerStats = useMemo(() => {
    if (!activePartnerInfo?.partnerId) return null;
    const pid = activePartnerInfo.partnerId;
    const partnerRec = enrichedPartners.find((p) => p.id === pid);
    const serverStats = partnerRec?.stats || {
      totalOrders: 0,
      inWorkOrders: 0,
      completedOrders: 0,
      totalRevenue: 0
    };

    const orderThreadsCount = threads.filter((t) => {
      const isGen = Boolean(t.isGeneral || String(t.orderId || "").startsWith("general__"));
      if (isGen) return false;
      const p = getPartnerInfo(t);
      return p.partnerId === pid;
    }).length;

    // Augment with local projects if server returned 0 orders
    let totalOrders = serverStats.totalOrders;
    let inWorkOrders = serverStats.inWorkOrders;
    let completedOrders = serverStats.completedOrders;
    let totalRevenue = serverStats.totalRevenue;

    if (totalOrders === 0 && projects.length > 0) {
      const matched = projects.filter((p) => {
        const pMfg = String(p?.targetManufacturerId || p?.manufacturerId || "");
        const pSalon = String(p?.originalSalonId || p?.sourceCompanyId || "");
        return pMfg === pid || pSalon === pid;
      });
      if (matched.length > 0) {
        totalOrders = matched.length;
        matched.forEach((p) => {
          const st = String(p?.partnerStatus || p?.productionStatus || p?.status || "");
          if (/(сдан|заверш|выполн|отгруж|готов|done|completed|won)/i.test(st)) {
            completedOrders += 1;
          } else {
            inWorkOrders += 1;
          }
          const price = Number(p?.productionPrice || p?.totalPrice || p?.price || 0);
          if (Number.isFinite(price) && price > 0) totalRevenue += price;
        });
      }
    }

    return {
      totalOrders,
      inWorkOrders,
      completedOrders,
      totalRevenue,
      orderThreadsCount
    };
  }, [activePartnerInfo, enrichedPartners, threads, projects, getPartnerInfo]);

  const matchedLocalProject = useMemo(() => {
    if (!activeThread || activeIsGeneral || !projects.length) return null;
    const aliases = new Set([activeThread.id, activeThread.orderId, ...(activeThread.aliases || [])]);
    return (
      projects.find((p) => {
        if (!p) return false;
        if (aliases.has(String(p.id))) return true;
        const pDeal = p.bitrix24DealId || p.b24DealId || p.data?.bitrix24DealId;
        if (pDeal && activeThread.dealIds?.includes(String(pDeal))) return true;
        return false;
      }) || null
    );
  }, [activeThread, activeIsGeneral, projects]);

  // Stabilized callbacks so B2BChatThreadPane never re-fetches or flickers on parent re-renders
  const activeThreadIdForRead = activeThread?.id;
  const activeThreadOrderIdForRead = activeThread?.orderId;
  const activeThreadDealForRead = activeThread?.dealIds?.[0] || null;
  const isActiveVirtual = Boolean(virtualGeneralThread && activeThread?.id === virtualGeneralThread.id);

  const handleActiveThreadRead = useCallback(() => {
    if (!activeThreadIdForRead || isActiveVirtual) return;
    onMarkThreadRead({
      threadId: activeThreadIdForRead,
      orderId: activeThreadOrderIdForRead,
      dealId: activeThreadDealForRead
    });
  }, [activeThreadIdForRead, activeThreadOrderIdForRead, activeThreadDealForRead, isActiveVirtual, onMarkThreadRead]);

  const handleMessageSent = useCallback(() => {
    onRefreshThreads();
    loadPartners();
  }, [onRefreshThreads, loadPartners]);

  const scrollSlider = (direction: "left" | "right") => {
    const el = sliderRef.current;
    if (!el) return;
    el.scrollBy({ left: direction === "left" ? -260 : 260, behavior: "smooth" });
  };

  const handleSliderWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    const el = sliderRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const totalUnread = threads.reduce((sum, t) => sum + getThreadUnread(t), 0);
  const selectedPartnerHasGeneralChat = useMemo(() => {
    if (!selectedPartner) return false;
    return filteredThreads.some(
      (t) => Boolean(t.isGeneral || String(t.orderId || "").startsWith("general__"))
    );
  }, [selectedPartner, filteredThreads]);

  const isBitrix24 = useMemo(() => {
    if (typeof window === "undefined") return false;
    return Boolean(getBitrix24Context()?.isBitrix24 || (window as any).BX24 || document.body?.classList.contains("b24-mode"));
  }, []);

  return (
    <div
      data-b24-fixed-viewport={isBitrix24 ? "true" : undefined}
      className={cn(
        "p-3 sm:p-5 bg-slate-50 flex flex-col overflow-hidden",
        isBitrix24
          ? "h-[640px] max-h-[640px]"
          : "h-[calc(100vh-1rem)] max-h-[calc(100vh-1rem)]"
      )}
    >
      <div className="flex-1 min-h-0 bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden flex flex-col">
        {/* Top Connected Companies Slider Strip */}
        <div className="px-3 sm:px-4 py-2.5 border-b border-slate-200 bg-white flex items-center gap-2 shrink-0 relative">
          <button
            type="button"
            onClick={() => scrollSlider("left")}
            className="hidden sm:flex w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 items-center justify-center shrink-0 cursor-pointer transition-colors"
            title="Прокрутить влево"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div
            ref={sliderRef}
            onWheel={handleSliderWheel}
            className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden py-0.5"
          >
            {/* "All Partners" button */}
            <button
              type="button"
              onClick={() => setSelectedPartnerId(null)}
              className={cn(
                "flex items-center gap-2.5 px-3 py-1.5 rounded-xl border transition-colors shrink-0 cursor-pointer text-left",
                selectedPartnerId === null
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
              )}
            >
              <div
                className={cn(
                  "w-7 h-7 rounded-lg flex items-center justify-center shrink-0",
                  selectedPartnerId === null ? "bg-white/15 text-white" : "bg-white border border-slate-200 text-slate-600"
                )}
              >
                <Layers className="w-3.5 h-3.5" />
              </div>
              <div className="leading-tight">
                <div className="text-xs font-semibold whitespace-nowrap">Все компании</div>
                <div
                  className={cn(
                    "text-[10px] tabular-nums whitespace-nowrap",
                    selectedPartnerId === null ? "text-slate-300" : "text-slate-500"
                  )}
                >
                  {threads.length} диалог.
                </div>
              </div>
              {totalUnread > 0 && (
                <span
                  className={cn(
                    "px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums",
                    selectedPartnerId === null ? "bg-blue-500 text-white" : "bg-blue-600 text-white"
                  )}
                >
                  {totalUnread}
                </span>
              )}
            </button>

            {/* Connected Partner Cards */}
            {enrichedPartners.map((partner) => {
              const isSelected = selectedPartnerId === partner.id;
              return (
                <button
                  key={partner.id}
                  type="button"
                  onClick={() => setSelectedPartnerId((prev) => (prev === partner.id ? null : partner.id))}
                  className={cn(
                    "flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl border transition-colors shrink-0 cursor-pointer text-left max-w-[230px]",
                    isSelected
                      ? "bg-blue-50 text-blue-950 border-blue-500"
                      : "bg-white hover:bg-slate-50 text-slate-800 border-slate-200"
                  )}
                >
                  <CompanyAvatar
                    logoUrl={partner.logoUrl}
                    name={partner.name}
                    role={partner.role}
                    size="sm"
                  />
                  <div className="min-w-0 leading-tight">
                    <div className="text-xs font-semibold truncate max-w-[135px]">{partner.name}</div>
                    <div className="text-[10px] text-slate-500 truncate flex items-center gap-1 tabular-nums">
                      <span>{partner.city || partner.role}</span>
                      <span aria-hidden="true">·</span>
                      <span>{partner.threadCount} чат.</span>
                    </div>
                  </div>
                  {partner.unreadCount > 0 && (
                    <span className="px-1.5 py-0.5 min-w-[18px] text-center rounded-md bg-blue-600 text-white text-[10px] font-bold shrink-0 tabular-nums">
                      {partner.unreadCount}
                    </span>
                  )}
                </button>
              );
            })}

            {isLoadingPartners && enrichedPartners.length === 0 && (
              <div className="flex items-center gap-1.5 px-3 text-xs text-slate-400 shrink-0">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Загрузка партнёров...</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => scrollSlider("right")}
            className="hidden sm:flex w-7 h-7 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-500 items-center justify-center shrink-0 cursor-pointer transition-colors"
            title="Прокрутить вправо"
          >
            <ChevronRight className="w-4 h-4" />
          </button>

          {/* Direct / General Chat Action */}
          {enrichedPartners.length > 0 && (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (selectedPartner) {
                    openGeneralChatWithPartner(selectedPartner);
                  } else if (enrichedPartners.length === 1) {
                    openGeneralChatWithPartner(enrichedPartners[0]);
                  } else {
                    setIsPartnerPickerOpen((prev) => !prev);
                  }
                }}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                title="Открыть общий чат с компанией без привязки к заказу"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Общий чат</span>
              </button>

              {isPartnerPickerOpen && (
                <div className="absolute right-0 top-full mt-2 w-72 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">Выберите компанию</span>
                    <button
                      type="button"
                      onClick={() => setIsPartnerPickerOpen(false)}
                      className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100">
                    {enrichedPartners.map((partner) => (
                      <button
                        key={partner.id}
                        type="button"
                        onClick={() => openGeneralChatWithPartner(partner)}
                        className="w-full px-3.5 py-2.5 hover:bg-slate-50 flex items-center gap-2.5 text-left transition-colors cursor-pointer"
                      >
                        <CompanyAvatar
                          logoUrl={partner.logoUrl}
                          name={partner.name}
                          role={partner.role}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-semibold text-slate-900 truncate">{partner.name}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {partner.city || partner.role} · заказов: {partner.stats.totalOrders}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Pane: Thread List */}
          <aside
            className={cn(
              "w-full md:w-[340px] lg:w-[370px] border-r border-slate-200 flex flex-col bg-white shrink-0",
              mobileShowChat ? "hidden md:flex" : "flex"
            )}
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <MessageSquare className="w-4.5 h-4.5 text-blue-600 shrink-0" />
                  <h1 className="text-sm font-bold text-slate-900 tracking-tight truncate">
                    {selectedPartner ? selectedPartner.name : "Мессенджер"}
                  </h1>
                </div>
                {selectedPartner && (
                  <button
                    type="button"
                    onClick={() => setSelectedPartnerId(null)}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer shrink-0"
                  >
                    Сбросить
                  </button>
                )}
              </div>

              {/* Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск по заказу, партнеру или сделке..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-blue-500 focus:outline-none transition-colors"
                />
              </div>

              {/* Filter Switcher */}
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setFilterMode("all")}
                  className={cn(
                    "py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer tabular-nums",
                    filterMode === "all" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  Все ({selectedPartnerId ? filteredThreads.length : threads.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode("unread")}
                  className={cn(
                    "py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer tabular-nums",
                    filterMode === "unread" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  Непрочитанные (
                  {
                    threads.filter((t) => {
                      if (getThreadUnread(t) === 0) return false;
                      if (selectedPartnerId && getPartnerInfo(t).partnerId !== selectedPartnerId) return false;
                      return true;
                    }).length
                  }
                  )
                </button>
              </div>
            </div>

            {/* Quick CTA to start general chat when a partner is filtered and no general chat exists yet */}
            {selectedPartner && !selectedPartnerHasGeneralChat && (
              <button
                type="button"
                onClick={() => openGeneralChatWithPartner(selectedPartner)}
                className="px-4 py-2.5 bg-blue-50/70 hover:bg-blue-50 border-b border-blue-100 flex items-center gap-2.5 text-left transition-colors cursor-pointer shrink-0"
              >
                <MessageSquarePlus className="w-4 h-4 text-blue-600 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-blue-900 truncate">
                    Открыть общий чат с «{selectedPartner.name}»
                  </div>
                  <div className="text-[11px] text-blue-700/80 truncate">
                    Переписка без привязки к заказу + статистика сделок
                  </div>
                </div>
              </button>
            )}

            {/* Conversations list */}
            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {isLoadingThreads && threads.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-14 text-slate-400 gap-2">
                  <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
                  <span className="text-xs font-medium">Загрузка диалогов...</span>
                </div>
              ) : filteredThreads.length === 0 ? (
                <div className="px-6 py-14 text-center space-y-2.5">
                  <Inbox className="w-9 h-9 text-slate-300 mx-auto" />
                  <p className="text-sm font-semibold text-slate-700">
                    {filterMode === "unread"
                      ? "Нет непрочитанных диалогов"
                      : selectedPartner
                      ? `Нет диалогов с «${selectedPartner.name}»`
                      : "Диалогов пока нет"}
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {selectedPartner
                      ? "Нажмите «Общий чат» сверху, чтобы начать общение без привязки к конкретному заказу."
                      : "Напишите партнеру из карточки любого заказа, сделки Битрикс24 или откройте общий чат сверху."}
                  </p>
                </div>
              ) : (
                filteredThreads.map((thread) => {
                  const unread = getThreadUnread(thread);
                  const partner = getPartnerInfo(thread);
                  const isSelected = thread.id === selectedThreadId;
                  const dealNum = thread.dealIds?.[0];
                  const isGen = Boolean(thread.isGeneral || String(thread.orderId || "").startsWith("general__"));

                  return (
                    <button
                      key={thread.id}
                      type="button"
                      onClick={() => {
                        setVirtualGeneralThread(null);
                        setSelectedThreadId(thread.id);
                        setMobileShowChat(true);
                        setIsChatSearchOpen(false);
                      }}
                      className={cn(
                        "w-full text-left px-4 py-3.5 transition-colors cursor-pointer flex items-start gap-3",
                        isSelected ? "bg-blue-50/75" : "hover:bg-slate-50"
                      )}
                    >
                      <CompanyAvatar
                        logoUrl={partner.partnerLogo}
                        name={partner.partnerName}
                        role={partner.partnerRole}
                        size="md"
                        className="mt-0.5"
                      />

                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span
                            className={cn(
                              "text-xs truncate",
                              unread > 0 ? "font-bold text-slate-900" : "font-semibold text-slate-800"
                            )}
                          >
                            {isGen ? `Общий чат · ${partner.partnerName}` : thread.orderName}
                          </span>
                          <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                            {formatShortTime(thread.lastMessageAt)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5 truncate">
                          <span className="truncate font-medium">
                            {isGen ? "Без привязки к заказу" : partner.partnerName}
                          </span>
                          {!isGen && dealNum && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-400 font-mono shrink-0">#{dealNum}</span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-1">
                          <p
                            className={cn(
                              "text-xs truncate",
                              unread > 0 ? "text-slate-800 font-medium" : "text-slate-500"
                            )}
                          >
                            {thread.lastSenderCompanyId === companyId
                              ? `${thread.lastSenderUserName || "Вы"}: `
                              : thread.lastSenderUserName
                              ? `${thread.lastSenderUserName}: `
                              : ""}
                            {thread.lastMessage}
                          </p>
                          {unread > 0 && (
                            <span className="px-1.5 py-0.5 min-w-[20px] text-center rounded-md bg-blue-600 text-white text-[10px] font-bold shrink-0 tabular-nums">
                              {unread}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Pane: Active Conversation */}
          <section
            className={cn(
              "flex-1 flex flex-col min-w-0 bg-slate-50",
              !mobileShowChat ? "hidden md:flex" : "flex"
            )}
          >
            {!activeThread || !activePartnerInfo ? (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 mb-3">
                  <MessageSquare className="w-6 h-6" />
                </div>
                <h2 className="text-sm font-bold text-slate-800">Выберите диалог слева</h2>
                <p className="text-xs text-slate-500 max-w-sm mt-1">
                  Все переписки с салонами и производством по заказам, сделкам Битрикс24 и общие чаты собраны здесь.
                </p>
              </div>
            ) : (
              (() => {
                const dealNum = activeThread.dealIds?.[0];
                return (
                  <>
                    {/* Conversation Header */}
                    <header className="bg-white border-b border-slate-200 shrink-0">
                      <div className="px-4 sm:px-5 py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <button
                            type="button"
                            onClick={() => setMobileShowChat(false)}
                            className="md:hidden p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                          >
                            <ArrowLeft className="w-4 h-4" />
                          </button>

                          <CompanyAvatar
                            logoUrl={activePartnerInfo.partnerLogo}
                            name={activePartnerInfo.partnerName}
                            role={activePartnerInfo.partnerRole}
                            size="lg"
                          />

                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <h2 className="text-sm font-bold text-slate-900 truncate">
                                {activeIsGeneral ? activePartnerInfo.partnerName : activeThread.orderName}
                              </h2>
                              {!activeIsGeneral && dealNum && (
                                <span className="text-xs font-mono text-slate-500 shrink-0">
                                  #{dealNum}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate mt-0.5">
                              {activeIsGeneral ? (
                                <>
                                  <span className="font-medium text-blue-700">Общий чат</span>
                                  <span aria-hidden="true">·</span>
                                  <span>{activePartnerInfo.partnerRole}</span>
                                  {activePartnerInfo.partnerCity && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{activePartnerInfo.partnerCity}</span>
                                    </>
                                  )}
                                </>
                              ) : (
                                <>
                                  <span>{activePartnerInfo.partnerRole}</span>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-medium text-slate-700 truncate">
                                    {activePartnerInfo.partnerName}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setIsChatSearchOpen((prev) => !prev)}
                            className={cn(
                              "w-8 h-8 rounded-lg flex items-center justify-center transition-colors cursor-pointer border",
                              isChatSearchOpen
                                ? "bg-blue-600 text-white border-blue-600"
                                : "bg-white hover:bg-slate-50 text-slate-600 border-slate-200"
                            )}
                            title="Поиск по сообщениям"
                          >
                            <Search className="w-4 h-4" />
                          </button>

                          {matchedLocalProject && onOpenProject && (
                            <button
                              type="button"
                              onClick={() => onOpenProject(matchedLocalProject)}
                              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span className="hidden sm:inline">Открыть проект</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Partnership Statistics Bar for General Company Chat */}
                      {activeIsGeneral && activePartnerStats && (
                        <div className="px-4 sm:px-5 py-2.5 border-t border-slate-100 bg-slate-50/70 grid grid-cols-2 sm:grid-cols-4 gap-3">
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500">Всего заказов</div>
                            <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                              {activePartnerStats.totalOrders}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500">В работе</div>
                            <div className="text-sm font-bold text-blue-600 tabular-nums mt-0.5">
                              {activePartnerStats.inWorkOrders}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500">Сданы</div>
                            <div className="text-sm font-bold text-emerald-600 tabular-nums mt-0.5">
                              {activePartnerStats.completedOrders}
                            </div>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] text-slate-500">
                              {activePartnerStats.totalRevenue > 0 ? "Сумма заказов" : "Чатов по заказам"}
                            </div>
                            <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5 truncate">
                              {activePartnerStats.totalRevenue > 0
                                ? formatCurrencyCompact(activePartnerStats.totalRevenue)
                                : activePartnerStats.orderThreadsCount}
                            </div>
                          </div>
                        </div>
                      )}
                    </header>

                    {/* Shared Telegram-style Thread Pane */}
                    <B2BChatThreadPane
                      key={activeThread.id}
                      orderId={activeThread.orderId || activeThread.id}
                      orderName={
                        activeIsGeneral
                          ? `Общий чат · ${activePartnerInfo.partnerName}`
                          : activeThread.orderName
                      }
                      isGeneral={activeIsGeneral}
                      currentCompanyId={companyId}
                      currentCompanyName={companyName}
                      currentCompanyType={companyType}
                      currentUserName={resolvedUserName}
                      currentUserPhone={userPhone}
                      partnerCompanyId={activePartnerInfo.partnerId || undefined}
                      partnerCompanyName={activePartnerInfo.partnerName}
                      currentDealId={activeIsGeneral ? null : activePartnerInfo.myDealId}
                      partnerDealId={activeIsGeneral ? null : activePartnerInfo.partnerDealId}
                      aliases={activeThread.aliases}
                      isSearchOpen={isChatSearchOpen}
                      onCloseSearch={() => setIsChatSearchOpen(false)}
                      onRead={handleActiveThreadRead}
                      onMessageSent={handleMessageSent}
                      showAlert={showAlert}
                    />
                  </>
                );
              })()
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
