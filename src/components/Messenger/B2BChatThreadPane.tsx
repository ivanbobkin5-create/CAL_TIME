import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  Send,
  Paperclip,
  Loader2,
  Trash2,
  Reply,
  Copy,
  Pencil,
  Check,
  CheckCheck,
  X,
  FileText,
  Download,
  ChevronDown,
  MessageSquare,
  Search,
  Upload,
  Forward,
  ArrowUpRight
} from "lucide-react";
import { cn } from "../../lib/utils";
import {
  B2BChatAttachment,
  B2BChatForwardedFrom,
  B2BChatMessage,
  B2BChatReplyPreview
} from "../../hooks/useB2BChatRealtime";
import { ChatImageLightbox, LightboxImageItem } from "./ChatImageLightbox";
import { buildGeneralChatOrderId, isGenericUserName, resolveChatUserName } from "../../lib/chatUser";
import { getBitrix24Context } from "../../services/bitrix24";

interface B2BChatThreadPaneProps {
  threadId?: string;
  orderId: string;
  orderName?: string;
  isGeneral?: boolean;
  currentCompanyId: string;
  currentCompanyName: string;
  currentCompanyType?: string;
  currentUserName?: string;
  currentUserPhone?: string;
  partnerCompanyId?: string;
  partnerCompanyName?: string;
  currentDealId?: string | number | null;
  partnerDealId?: string | number | null;
  aliases?: string[];
  isSearchOpen?: boolean;
  onCloseSearch?: () => void;
  onRead?: () => void;
  onMessageSent?: () => void;
  focusMessageRequest?: { messageId: string; nonce: number } | null;
  onJumpToOrderMessage?: (forwarded: B2BChatForwardedFrom) => void;
  showAlert?: (title: string, msg: string) => void;
  footerHint?: React.ReactNode;
}

function isImageAttachment(att: B2BChatAttachment): boolean {
  if (att.mimeType?.startsWith("image/")) return true;
  if (att.base64?.startsWith("data:image/")) return true;
  if (att.url && /\.(png|jpe?g|webp|gif|bmp|svg)(\?|$)/i.test(att.url)) return true;
  if (att.name && /\.(png|jpe?g|webp|gif|bmp)$/i.test(att.name)) return true;
  return false;
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function formatDateHeading(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const yesterday = new Date(now);
    yesterday.setDate(now.getDate() - 1);

    if (
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear()
    ) {
      return "Сегодня";
    }
    if (
      d.getDate() === yesterday.getDate() &&
      d.getMonth() === yesterday.getMonth() &&
      d.getFullYear() === yesterday.getFullYear()
    ) {
      return "Вчера";
    }
    return d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
  } catch {
    return "";
  }
}

function renderMessageTextWithLinks(text: string, isMe: boolean): React.ReactNode {
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  const parts = text.split(urlRegex);
  return parts.map((part, idx) => {
    if (/^https?:\/\//.test(part)) {
      return (
        <a
          key={idx}
          href={part}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "underline underline-offset-2 break-all",
            isMe ? "text-blue-100 hover:text-white" : "text-blue-600 hover:text-blue-800"
          )}
        >
          {part}
        </a>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

// Module-level cache for instant dialog switching without spinner flicker
const threadMessagesCache = new Map<string, { messages: B2BChatMessage[]; lastReadAtByCompany: Record<string, string>; updatedAt: number }>();

export const B2BChatThreadPane: React.FC<B2BChatThreadPaneProps> = ({
  threadId,
  orderId,
  orderName,
  isGeneral = false,
  currentCompanyId,
  currentCompanyName,
  currentCompanyType = "Салон",
  currentUserName,
  currentUserPhone = "",
  partnerCompanyId,
  partnerCompanyName = "Партнер",
  currentDealId,
  partnerDealId,
  aliases = [],
  isSearchOpen = false,
  onCloseSearch,
  onRead,
  onMessageSent,
  focusMessageRequest = null,
  onJumpToOrderMessage,
  showAlert = (t, m) => console.warn(`${t}: ${m}`),
  footerHint
}) => {
  const initialCacheKey = `${String(orderId).trim()}|${String(currentDealId || partnerDealId || "").trim()}`;
  const initialCached = threadMessagesCache.get(initialCacheKey);
  const [messages, setMessages] = useState<B2BChatMessage[]>(() => initialCached?.messages || []);
  const [lastReadAtByCompany, setLastReadAtByCompany] = useState<Record<string, string>>(
    () => initialCached?.lastReadAtByCompany || {}
  );
  const [isLoading, setIsLoading] = useState(() => !initialCached);
  const [inputText, setInputText] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [forwardingId, setForwardingId] = useState<string | null>(null);
  const [forwardedBanner, setForwardedBanner] = useState<string | null>(null);
  const [attachments, setAttachments] = useState<B2BChatAttachment[]>([]);
  const [replyTo, setReplyTo] = useState<B2BChatReplyPreview | null>(null);
  const [editingMessage, setEditingMessage] = useState<B2BChatMessage | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [lightboxState, setLightboxState] = useState<{ index: number } | null>(null);
  const [b24LiveUserName, setB24LiveUserName] = useState<string>("");

  const b24Ctx = getBitrix24Context();
  const effectiveUserName = useMemo(
    () => resolveChatUserName(currentUserName, b24LiveUserName || b24Ctx?.userName),
    [currentUserName, b24LiveUserName, b24Ctx?.userName]
  );

  // If running inside Bitrix24 and userName is still generic, fetch live from BX24.callMethod("user.current")
  useEffect(() => {
    if (!isGenericUserName(effectiveUserName)) return;
    const w = window as any;
    if (!w?.BX24 || typeof w.BX24.callMethod !== "function") return;
    try {
      w.BX24.callMethod("user.current", {}, (res: any) => {
        try {
          const u = res && typeof res.data === "function" ? res.data() : null;
          if (!u) return;
          const full = [u.NAME, u.LAST_NAME].filter(Boolean).join(" ").trim() || String(u.NAME || "").trim();
          if (full) setB24LiveUserName(full);
        } catch (_) {}
      });
    } catch (_) {}
  }, [effectiveUserName]);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const msgRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dragCounterRef = useRef(0);

  const normalizedType = String(currentCompanyType || "").toLowerCase();
  const isProduction =
    normalizedType.includes("производ") ||
    normalizedType.includes("фабрик") ||
    normalizedType === "manufacturer";
  const senderType: "salon" | "production" = isProduction ? "production" : "salon";
  const linkedDeal = currentDealId || partnerDealId || null;

  const aliasesKey = useMemo(() => aliases.join("|"), [aliases]);

  const matchSet = useMemo(() => {
    const set = new Set<string>([String(orderId).trim(), ...aliases.map(String)]);
    const s = String(orderId).trim();
    if (s.startsWith("b24_deal_")) set.add(s.replace(/^b24_deal_/, ""));
    else if (/^\d+$/.test(s)) set.add(`b24_deal_${s}`);
    if (linkedDeal) {
      const d = String(linkedDeal).trim().replace(/^b24_deal_/, "");
      if (d) {
        set.add(d);
        set.add(`b24_deal_${d}`);
      }
    }
    return set;
  }, [orderId, linkedDeal, aliasesKey]);

  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;
  const onMessageSentRef = useRef(onMessageSent);
  onMessageSentRef.current = onMessageSent;
  const showAlertRef = useRef(showAlert);
  showAlertRef.current = showAlert;

  const lastMarkedReadAtRef = useRef<number>(0);

  const markAsRead = useCallback(async (force = false) => {
    if (!currentCompanyId) return;
    const now = Date.now();
    if (!force && now - lastMarkedReadAtRef.current < 1500) return;
    lastMarkedReadAtRef.current = now;
    try {
      if (onReadRef.current) {
        onReadRef.current();
      } else {
        await fetch("/api/bitrix24/b2b-chat/mark-read", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            companyId: currentCompanyId,
            orderId,
            dealId: linkedDeal
          })
        });
      }
    } catch (_) {}
  }, [currentCompanyId, orderId, linkedDeal]);

  const cacheKey = `${String(orderId).trim()}|${String(linkedDeal || "").trim()}`;

  const loadMessages = useCallback(async (showSpinner = true) => {
    if (showSpinner) setIsLoading(true);
    try {
      const url = `/api/bitrix24/b2b-chat/messages?orderId=${encodeURIComponent(orderId)}${
        linkedDeal ? `&dealId=${encodeURIComponent(String(linkedDeal))}` : ""
      }`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        const nextMessages: B2BChatMessage[] = data.messages || [];
        const nextReadMap: Record<string, string> = data.lastReadAtByCompany || {};
        setMessages(nextMessages);
        if (data.lastReadAtByCompany) {
          setLastReadAtByCompany(nextReadMap);
        }
        threadMessagesCache.set(cacheKey, {
          messages: nextMessages,
          lastReadAtByCompany: nextReadMap,
          updatedAt: Date.now()
        });
      }
    } catch (e) {
      console.error("Error loading chat messages:", e);
    } finally {
      setIsLoading(false);
    }
  }, [orderId, linkedDeal, cacheKey]);

  useEffect(() => {
    setReplyTo(null);
    setEditingMessage(null);
    setSearchTerm("");
    lastMarkedReadAtRef.current = 0;
    const cached = threadMessagesCache.get(cacheKey);
    if (cached) {
      setMessages(cached.messages);
      setLastReadAtByCompany(cached.lastReadAtByCompany);
      setIsLoading(false);
      loadMessages(false);
    } else {
      loadMessages(true);
    }
    markAsRead(true);
  }, [orderId, linkedDeal, cacheKey, loadMessages, markAsRead]);

  // Real-time SSE stream for message create, edit, delete, and read receipts
  useEffect(() => {
    if (!currentCompanyId) return;
    let es: EventSource | null = null;
    try {
      es = new EventSource(`/api/bitrix24/b2b-chat/stream?companyId=${encodeURIComponent(currentCompanyId)}`);

      es.addEventListener("chat:message", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const msg: B2BChatMessage | undefined = payload?.message;
          const evAliases: string[] = Array.isArray(payload?.aliases) ? payload.aliases.map(String) : [];
          if (!msg) return;

          const belongs =
            matchSet.has(String(msg.orderId)) ||
            evAliases.some((a) => matchSet.has(a));
          if (!belongs) return;

          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          if (msg.senderCompanyId !== currentCompanyId) {
            markAsRead();
          }
        } catch (_) {}
      });

      es.addEventListener("chat:edit", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const msg: B2BChatMessage | undefined = payload?.message;
          if (!msg) return;
          setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, text: msg.text, editedAt: msg.editedAt } : m)));
        } catch (_) {}
      });

      es.addEventListener("chat:delete", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const delId = payload?.messageId;
          if (!delId) return;
          setMessages((prev) => prev.filter((m) => m.id !== delId));
        } catch (_) {}
      });

      es.addEventListener("chat:read", (ev: MessageEvent) => {
        try {
          const payload = JSON.parse(ev.data);
          const readerCompanyId = String(payload?.companyId || "");
          const readAt = String(payload?.readAt || new Date().toISOString());
          const threadIds: string[] = Array.isArray(payload?.threadIds) ? payload.threadIds.map(String) : [];
          const matchesThread = threadIds.length === 0 || threadIds.some((id) => matchSet.has(id));
          if (readerCompanyId && matchesThread) {
            setLastReadAtByCompany((prev) => ({ ...prev, [readerCompanyId]: readAt }));
          }
        } catch (_) {}
      });

      es.addEventListener("connected", () => {
        loadMessages(false);
      });
    } catch (_) {}

    return () => {
      if (es) es.close();
    };
  }, [currentCompanyId, matchSet, loadMessages, markAsRead]);

  // Auto-scroll when new messages arrive if user is near bottom
  const prevMsgCountRef = useRef(0);
  const handledFocusNonceRef = useRef<number | null>(null);
  useEffect(() => {
    const container = scrollContainerRef.current;
    const isInitialLoad = prevMsgCountRef.current === 0 && messages.length > 0;
    const grew = messages.length > prevMsgCountRef.current;
    prevMsgCountRef.current = messages.length;

    if (!container) return;
    if (focusMessageRequest && handledFocusNonceRef.current !== focusMessageRequest.nonce) {
      return;
    }
    const distFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    if (isInitialLoad || (grew && distFromBottom < 220)) {
      messagesEndRef.current?.scrollIntoView({ behavior: isInitialLoad ? "auto" : "smooth" });
    }
  }, [messages.length, focusMessageRequest]);

  // Jump & highlight a specific message when navigating from a forwarded link in General Chat
  useEffect(() => {
    if (!focusMessageRequest?.messageId || isLoading) return;
    if (handledFocusNonceRef.current === focusMessageRequest.nonce) return;
    const exists = messages.some((m) => m.id === focusMessageRequest.messageId);
    if (!exists) return;

    handledFocusNonceRef.current = focusMessageRequest.nonce;
    setSearchTerm("");

    const scrollTimer = setTimeout(() => {
      const el = msgRefs.current[focusMessageRequest.messageId];
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setHighlightedId(focusMessageRequest.messageId);
        setTimeout(() => {
          setHighlightedId((curr) => (curr === focusMessageRequest.messageId ? null : curr));
        }, 2800);
      }
    }, 90);

    return () => clearTimeout(scrollTimer);
  }, [focusMessageRequest, isLoading, messages]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollDown(dist > 260);
  };

  // All images in the conversation for gallery lightbox navigation
  const galleryImages = useMemo(() => {
    const items: Array<LightboxImageItem & { key: string }> = [];
    messages.forEach((msg) => {
      (msg.attachments || []).forEach((att, idx) => {
        const src = att.base64 || att.url;
        if (src && isImageAttachment(att)) {
          items.push({
            key: `${msg.id}_${idx}`,
            src,
            name: att.name,
            sender: `${msg.senderCompanyName} · ${msg.senderUserName}`,
            createdAt: msg.createdAt
          });
        }
      });
    });
    return items;
  }, [messages]);

  const openImageInLightbox = (msgId: string, attIdx: number) => {
    const key = `${msgId}_${attIdx}`;
    const idx = galleryImages.findIndex((img) => img.key === key);
    if (idx !== -1) {
      setLightboxState({ index: idx });
    }
  };

  const partnerReadTimestamp = useMemo(() => {
    let maxTs = 0;
    for (const [cid, iso] of Object.entries(lastReadAtByCompany)) {
      if (cid === currentCompanyId) continue;
      if (partnerCompanyId && cid !== partnerCompanyId) continue;
      const t = new Date(iso).getTime();
      if (t > maxTs) maxTs = t;
    }
    if (maxTs === 0) {
      for (const [cid, iso] of Object.entries(lastReadAtByCompany)) {
        if (cid === currentCompanyId) continue;
        const t = new Date(iso).getTime();
        if (t > maxTs) maxTs = t;
      }
    }
    return maxTs;
  }, [lastReadAtByCompany, currentCompanyId, partnerCompanyId]);

  const readFilesIntoAttachments = (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    files.forEach((file) => {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        showAlert("Файл слишком большой", `Файл «${file.name}» превышает лимит 10 МБ.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        const result = ev.target?.result as string;
        if (result) {
          setAttachments((prev) => [
            ...prev,
            {
              name: file.name || `screenshot_${Date.now()}.png`,
              base64: result,
              mimeType: file.type || undefined,
              size: file.size
            }
          ]);
        }
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      readFilesIntoAttachments(e.target.files);
    }
    e.target.value = "";
  };

  // Clipboard paste (Ctrl+V screenshots straight from Snipping Tool / macOS screenshot / Bazis)
  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === "file") {
        const file = item.getAsFile();
        if (file) pastedFiles.push(file);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      readFilesIntoAttachments(pastedFiles);
    }
  };

  // Drag & Drop files onto chat
  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer?.types?.includes("Files")) {
      setIsDraggingFiles(true);
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingFiles(false);
    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      readFilesIntoAttachments(e.dataTransfer.files);
    }
  };

  const jumpToMessage = (messageId: string) => {
    const el = msgRefs.current[messageId];
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedId(messageId);
    setTimeout(() => {
      setHighlightedId((curr) => (curr === messageId ? null : curr));
    }, 1800);
  };

  const startReply = (msg: B2BChatMessage) => {
    setEditingMessage(null);
    setReplyTo({
      id: msg.id,
      senderUserName: msg.senderUserName,
      senderCompanyName: msg.senderCompanyName,
      text: msg.text || (msg.attachments?.length ? `Вложение (${msg.attachments.length})` : "")
    });
    textareaRef.current?.focus();
  };

  const startEdit = (msg: B2BChatMessage) => {
    setReplyTo(null);
    setEditingMessage(msg);
    setInputText(msg.text || "");
    setTimeout(() => textareaRef.current?.focus(), 20);
  };

  const cancelEditOrReply = () => {
    if (editingMessage) {
      setEditingMessage(null);
      setInputText("");
    }
    setReplyTo(null);
  };

  const handleCopyText = async (msg: B2BChatMessage) => {
    if (!msg.text) return;
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId((curr) => (curr === msg.id ? null : curr)), 1500);
    } catch (_) {}
  };

  const handleDeleteMessage = async (msg: B2BChatMessage) => {
    try {
      const res = await fetch(
        `/api/bitrix24/b2b-chat/messages/${encodeURIComponent(msg.id)}?senderCompanyId=${encodeURIComponent(currentCompanyId)}`,
        { method: "DELETE" }
      );
      if (res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== msg.id));
        if (editingMessage?.id === msg.id) {
          setEditingMessage(null);
          setInputText("");
        }
      } else {
        showAlert("Ошибка", "Не удалось удалить сообщение");
      }
    } catch (err: any) {
      showAlert("Ошибка", err.message || "Сбой удаления сообщения");
    }
  };

  const canForwardToGeneral = Boolean(
    !isGeneral &&
      !String(orderId || "").startsWith("general__") &&
      partnerCompanyId &&
      partnerCompanyId !== currentCompanyId
  );

  const handleForwardToGeneralChat = async (msg: B2BChatMessage) => {
    if (!canForwardToGeneral || !partnerCompanyId || forwardingId) return;
    setForwardingId(msg.id);
    try {
      const generalOrderId = buildGeneralChatOrderId(currentCompanyId, partnerCompanyId);
      const forwardedFrom: B2BChatForwardedFrom = {
        messageId: msg.id,
        orderId: String(orderId),
        orderName: orderName || `Заказ #${String(orderId).slice(0, 8)}`,
        threadId: threadId || String(orderId),
        dealId: linkedDeal ? String(linkedDeal).replace(/^b24_deal_/, "") : undefined,
        senderUserName: msg.senderUserName || "Сотрудник",
        senderCompanyName: msg.senderCompanyName,
        text: msg.text || (msg.attachments?.length ? `Вложение (${msg.attachments.length})` : ""),
        createdAt: msg.createdAt
      };

      const res = await fetch("/api/bitrix24/b2b-chat/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: generalOrderId,
          orderName: `Общий чат · ${partnerCompanyName}`,
          isGeneral: true,
          senderCompanyId: currentCompanyId,
          senderCompanyName: currentCompanyName,
          senderType,
          senderUserName: effectiveUserName,
          senderUserPhone: currentUserPhone,
          text: "",
          attachments: msg.attachments || [],
          forwardedFrom,
          targetCompanyId: partnerCompanyId,
          targetCompanyName: partnerCompanyName
        })
      });

      if (res.ok) {
        onMessageSentRef.current?.();
        setForwardedBanner(`Сообщение переслано в Общий чат с «${partnerCompanyName}»`);
        setTimeout(() => {
          setForwardedBanner((curr) => (curr?.includes(partnerCompanyName) ? null : curr));
        }, 2800);
      } else {
        showAlertRef.current("Ошибка", "Не удалось переслать сообщение в Общий чат");
      }
    } catch (err: any) {
      showAlertRef.current("Ошибка", err.message || "Сбой пересылки сообщения");
    } finally {
      setForwardingId(null);
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanText = inputText.trim();

    // Edit mode
    if (editingMessage) {
      if (!cleanText) return;
      setIsSending(true);
      try {
        const res = await fetch(`/api/bitrix24/b2b-chat/messages/${encodeURIComponent(editingMessage.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            senderCompanyId: currentCompanyId,
            text: cleanText
          })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.message) {
            setMessages((prev) => prev.map((m) => (m.id === data.message.id ? data.message : m)));
          }
          setEditingMessage(null);
          setInputText("");
          onMessageSentRef.current?.();
        } else {
          showAlertRef.current("Ошибка", "Не удалось изменить сообщение");
        }
      } catch (err: any) {
        showAlertRef.current("Ошибка", err.message || "Сбой редактирования");
      } finally {
        setIsSending(false);
      }
      return;
    }

    // Normal send mode
    if (!cleanText && attachments.length === 0) return;
    setIsSending(true);
    try {
      const payload = {
        orderId,
        orderName,
        isGeneral: Boolean(isGeneral || String(orderId).startsWith("general__")),
        senderCompanyId: currentCompanyId,
        senderCompanyName: currentCompanyName,
        senderType,
        senderUserName: effectiveUserName,
        senderUserPhone: currentUserPhone,
        text: cleanText,
        attachments,
        replyTo,
        targetCompanyId: partnerCompanyId,
        targetCompanyName: partnerCompanyName,
        targetDealId: partnerDealId,
        currentDealId,
        dealId: linkedDeal
      };

      const res = await fetch("/api/bitrix24/b2b-chat/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });

      if (res.ok) {
        const data = await res.json();
        if (data.success && data.message) {
          setMessages((prev) => (prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]));
          setInputText("");
          setAttachments([]);
          setReplyTo(null);
          onMessageSentRef.current?.();
          setTimeout(() => {
            messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
          }, 40);
        }
      } else {
        showAlertRef.current("Ошибка", "Не удалось отправить сообщение");
      }
    } catch (err: any) {
      showAlertRef.current("Ошибка", err.message || "Сбой отправки сообщения");
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape" && (editingMessage || replyTo)) {
      e.preventDefault();
      cancelEditOrReply();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const visibleMessages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        String(m.text || "").toLowerCase().includes(q) ||
        String(m.senderUserName || "").toLowerCase().includes(q) ||
        (m.attachments || []).some((a) => String(a.name || "").toLowerCase().includes(q))
    );
  }, [messages, searchTerm]);

  return (
    <div
      className="flex-1 min-h-0 flex flex-col relative overflow-hidden"
      onDragEnter={handleDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* Inline Search Bar */}
      {isSearchOpen && (
        <div className="px-4 py-2 bg-white border-b border-slate-200 flex items-center gap-2 shrink-0">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Поиск по сообщениям и файлам..."
            className="flex-1 text-xs text-slate-900 bg-transparent focus:outline-none"
          />
          {searchTerm && (
            <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
              Найдено: {visibleMessages.length}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setSearchTerm("");
              onCloseSearch?.();
            }}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Forwarded Feedback Notice */}
      {forwardedBanner && (
        <div className="px-4 py-1.5 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2 shrink-0">
          <span className="flex items-center gap-1.5 truncate">
            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="truncate">{forwardedBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setForwardedBanner(null)}
            className="p-0.5 text-emerald-600 hover:text-emerald-900 cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Drag-and-drop overlay */}
      {isDraggingFiles && (
        <div className="absolute inset-0 z-30 bg-blue-600/12 backdrop-blur-[1px] border-2 border-dashed border-blue-500 m-2 rounded-xl flex flex-col items-center justify-center pointer-events-none">
          <div className="bg-white px-5 py-3.5 rounded-xl shadow-lg border border-blue-200 flex items-center gap-2.5 text-blue-700 font-semibold text-sm">
            <Upload className="w-4 h-4" />
            <span>Отпустите файлы или фото, чтобы прикрепить к сообщению</span>
          </div>
        </div>
      )}

      {/* Messages Stream */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-1.5 bg-slate-50 relative"
      >
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-full py-12">
            <Loader2 className="w-6 h-6 animate-spin text-blue-600 mb-2" />
            <p className="text-xs text-slate-500 font-medium">Загрузка переписки...</p>
          </div>
        ) : visibleMessages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full py-12 text-center space-y-2">
            <div className="w-11 h-11 rounded-xl bg-white text-blue-600 flex items-center justify-center border border-slate-200">
              <MessageSquare className="w-5 h-5" />
            </div>
            <h4 className="font-semibold text-slate-800 text-sm">
              {searchTerm ? "Ничего не найдено" : "Переписка по заказу пока пуста"}
            </h4>
            <p className="text-xs text-slate-500 max-w-sm leading-relaxed">
              {searchTerm
                ? "Попробуйте другой запрос."
                : "Напишите сообщение, вставьте скриншот через Ctrl+V или перетащите файл."}
            </p>
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            const isMe = msg.senderCompanyId === currentCompanyId;
            const prevMsg = idx > 0 ? visibleMessages[idx - 1] : null;
            const currDay = new Date(msg.createdAt).toDateString();
            const prevDay = prevMsg ? new Date(prevMsg.createdAt).toDateString() : "";
            const showDateDivider = currDay !== prevDay;

            // Telegram-style compact grouping for messages by the same sender within 3 minutes
            const isGroupedWithPrev =
              !showDateDivider &&
              prevMsg &&
              prevMsg.senderCompanyId === msg.senderCompanyId &&
              prevMsg.senderUserName === msg.senderUserName &&
              new Date(msg.createdAt).getTime() - new Date(prevMsg.createdAt).getTime() < 3 * 60 * 1000;

            const isReadByPartner =
              isMe && partnerReadTimestamp > 0 && partnerReadTimestamp >= new Date(msg.createdAt).getTime();

            const imageAtts = (msg.attachments || [])
              .map((att, attIdx) => ({ att, attIdx }))
              .filter(({ att }) => Boolean(att.base64 || att.url) && isImageAttachment(att));
            const fileAtts = (msg.attachments || [])
              .map((att, attIdx) => ({ att, attIdx }))
              .filter(({ att }) => !isImageAttachment(att));

            return (
              <React.Fragment key={msg.id}>
                {showDateDivider && (
                  <div className="flex items-center justify-center py-2.5">
                    <span className="px-2.5 py-0.5 text-[11px] font-medium text-slate-500 bg-white border border-slate-200 rounded-md">
                      {formatDateHeading(msg.createdAt)}
                    </span>
                  </div>
                )}

                <div
                  ref={(el) => {
                    msgRefs.current[msg.id] = el;
                  }}
                  onDoubleClick={() => startReply(msg)}
                  className={cn(
                    "group flex items-end gap-1.5 transition-colors rounded-xl px-1 py-0.5",
                    isMe ? "justify-end" : "justify-start",
                    !isGroupedWithPrev && "mt-2.5",
                    highlightedId === msg.id && "bg-blue-100/80"
                  )}
                >
                  {/* Hover actions on LEFT for own messages */}
                  {isMe && (
                    <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 mb-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startReply(msg)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                        title="Ответить"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      {canForwardToGeneral && (
                        <button
                          type="button"
                          disabled={forwardingId === msg.id}
                          onClick={() => handleForwardToGeneralChat(msg)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer disabled:opacity-40"
                          title="Переслать в Общий чат"
                        >
                          {forwardingId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Forward className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      {msg.text && (
                        <button
                          type="button"
                          onClick={() => handleCopyText(msg)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                          title="Копировать текст"
                        >
                          {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      )}
                      {msg.text && (
                        <button
                          type="button"
                          onClick={() => startEdit(msg)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-200/70 cursor-pointer"
                          title="Редактировать"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteMessage(msg)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        title="Удалить"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {/* Message Column */}
                  <div
                    className={cn(
                      "flex flex-col max-w-[82%] sm:max-w-[74%]",
                      isMe ? "items-end" : "items-start"
                    )}
                  >
                    {!isGroupedWithPrev && (
                      <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1 px-1">
                        <span className="font-semibold text-slate-700">{msg.senderUserName || "Сотрудник"}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-slate-500">{msg.senderCompanyName}</span>
                      </div>
                    )}

                    <div
                      className={cn(
                        "rounded-2xl text-[13px] leading-relaxed overflow-hidden",
                        isMe
                          ? "bg-blue-600 text-white rounded-tr-sm"
                          : "bg-white text-slate-900 border border-slate-200 rounded-tl-sm"
                      )}
                    >
                      {/* Forwarded Source Quote Card */}
                      {msg.forwardedFrom && (
                        <div
                          className={cn(
                            "mx-2.5 mt-2 rounded-xl border px-3 py-2 text-xs space-y-1",
                            isMe
                              ? "bg-white/12 border-white/20 text-white"
                              : "bg-blue-50/70 border-blue-200/80 text-slate-800"
                          )}
                        >
                          <div
                            className={cn(
                              "flex items-center gap-1 text-[11px] font-semibold truncate",
                              isMe ? "text-blue-100" : "text-blue-700"
                            )}
                          >
                            <Forward className="w-3 h-3 shrink-0" />
                            <span className="truncate">Из заказа: {msg.forwardedFrom.orderName}</span>
                          </div>
                          <div className={cn("text-[11px]", isMe ? "text-blue-50/90" : "text-slate-600")}>
                            <span className="font-semibold">{msg.forwardedFrom.senderUserName}</span>
                            {msg.forwardedFrom.senderCompanyName ? (
                              <span className="opacity-75"> · {msg.forwardedFrom.senderCompanyName}</span>
                            ) : null}
                          </div>
                          {msg.forwardedFrom.text && (
                            <p
                              className={cn(
                                "text-xs whitespace-pre-wrap break-words line-clamp-4",
                                isMe ? "text-white" : "text-slate-800"
                              )}
                            >
                              {msg.forwardedFrom.text}
                            </p>
                          )}
                          {onJumpToOrderMessage && (
                            <button
                              type="button"
                              onClick={() => onJumpToOrderMessage(msg.forwardedFrom!)}
                              className={cn(
                                "mt-1 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer",
                                isMe
                                  ? "bg-white/18 hover:bg-white/28 text-white"
                                  : "bg-white hover:bg-blue-100/70 text-blue-700 border border-blue-200"
                              )}
                            >
                              <span>Показать в чате заказа</span>
                              <ArrowUpRight className="w-3 h-3 shrink-0" />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Quoted Reply Block */}
                      {msg.replyTo && (
                        <button
                          type="button"
                          onClick={() => jumpToMessage(msg.replyTo!.id)}
                          className={cn(
                            "w-full text-left px-3 py-1.5 text-xs border-l-2 transition-colors cursor-pointer block",
                            isMe
                              ? "bg-white/12 hover:bg-white/18 border-blue-200 text-blue-50"
                              : "bg-slate-50 hover:bg-slate-100 border-blue-500 text-slate-700"
                          )}
                        >
                          <div className={cn("font-semibold text-[11px] truncate", isMe ? "text-white" : "text-blue-700")}>
                            {msg.replyTo.senderUserName}
                          </div>
                          <div className="truncate opacity-85 text-[11px]">{msg.replyTo.text}</div>
                        </button>
                      )}

                      {/* Image Gallery inside Bubble */}
                      {imageAtts.length > 0 && (
                        <div
                          className={cn(
                            "p-1.5",
                            imageAtts.length === 1 ? "grid grid-cols-1" : "grid grid-cols-2 gap-1.5"
                          )}
                        >
                          {imageAtts.map(({ att, attIdx }) => {
                            const src = att.base64 || att.url || "";
                            return (
                              <button
                                key={attIdx}
                                type="button"
                                onClick={() => openImageInLightbox(msg.id, attIdx)}
                                className={cn(
                                  "relative rounded-xl overflow-hidden bg-black/10 cursor-zoom-in block group/img",
                                  imageAtts.length === 1 ? "max-h-72" : "h-36"
                                )}
                                title="Открыть изображение"
                              >
                                <img
                                  src={src}
                                  alt={att.name}
                                  className="w-full h-full object-cover group-hover/img:brightness-95 transition-all"
                                />
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Non-Image File Cards */}
                      {fileAtts.length > 0 && (
                        <div className="px-3 pt-2 space-y-1.5">
                          {fileAtts.map(({ att, attIdx }) => {
                            const href = att.base64 || att.url;
                            return (
                              <a
                                key={attIdx}
                                href={href}
                                download={att.name}
                                className={cn(
                                  "flex items-center gap-2.5 p-2 rounded-xl border transition-colors",
                                  isMe
                                    ? "bg-white/12 hover:bg-white/20 border-white/15 text-white"
                                    : "bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800"
                                )}
                              >
                                <div
                                  className={cn(
                                    "w-8 h-8 rounded-lg flex items-center justify-center shrink-0",
                                    isMe ? "bg-white/15 text-white" : "bg-blue-50 text-blue-600"
                                  )}
                                >
                                  <FileText className="w-4 h-4" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-semibold truncate">{att.name}</div>
                                  {att.size ? (
                                    <div className={cn("text-[10px] tabular-nums", isMe ? "text-blue-100" : "text-slate-400")}>
                                      {formatFileSize(att.size)}
                                    </div>
                                  ) : null}
                                </div>
                                <Download className="w-3.5 h-3.5 opacity-75 shrink-0" />
                              </a>
                            );
                          })}
                        </div>
                      )}

                      {/* Text + Inline Timestamp / Edited / Read Checkmarks */}
                      <div className="px-3.5 py-2">
                        {msg.text && (
                          <p className="whitespace-pre-wrap break-words">
                            {renderMessageTextWithLinks(msg.text, isMe)}
                          </p>
                        )}
                        <div
                          className={cn(
                            "flex items-center justify-end gap-1 mt-1 text-[10px] tabular-nums select-none",
                            isMe ? "text-blue-100/90" : "text-slate-400"
                          )}
                        >
                          {msg.editedAt && <span className="italic">изм.</span>}
                          <span>
                            {new Date(msg.createdAt).toLocaleTimeString("ru-RU", {
                              hour: "2-digit",
                              minute: "2-digit"
                            })}
                          </span>
                          {isMe && (
                            isReadByPartner ? (
                              <span title="Прочитано партнером" className="inline-flex items-center">
                                <CheckCheck className="w-3.5 h-3.5 text-sky-200" />
                              </span>
                            ) : (
                              <span title="Доставлено" className="inline-flex items-center">
                                <Check className="w-3.5 h-3.5 opacity-80" />
                              </span>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Hover actions on RIGHT for incoming messages */}
                  {!isMe && (
                    <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 mb-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startReply(msg)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                        title="Ответить"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      {canForwardToGeneral && (
                        <button
                          type="button"
                          disabled={forwardingId === msg.id}
                          onClick={() => handleForwardToGeneralChat(msg)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-pointer disabled:opacity-40"
                          title="Переслать в Общий чат"
                        >
                          {forwardingId === msg.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Forward className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      {msg.text && (
                        <button
                          type="button"
                          onClick={() => handleCopyText(msg)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                          title="Копировать текст"
                        >
                          {copiedId === msg.id ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </React.Fragment>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Scroll-to-Bottom Button */}
      {showScrollDown && (
        <button
          type="button"
          onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })}
          className="absolute right-5 bottom-24 z-20 w-9 h-9 rounded-full bg-white hover:bg-slate-50 border border-slate-200 shadow-md text-slate-700 flex items-center justify-center transition-colors cursor-pointer"
          title="Вниз к новым сообщениям"
        >
          <ChevronDown className="w-4 h-4" />
        </button>
      )}

      {/* Reply or Edit Context Strip */}
      {(replyTo || editingMessage) && (
        <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 border-l-2 border-blue-600 pl-2.5">
            {editingMessage ? (
              <Pencil className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            ) : (
              <Reply className="w-3.5 h-3.5 text-blue-600 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-blue-700 truncate">
                {editingMessage ? "Редактирование сообщения" : `Ответ: ${replyTo?.senderUserName}`}
              </div>
              <div className="text-xs text-slate-600 truncate">
                {editingMessage ? editingMessage.text : replyTo?.text}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={cancelEditOrReply}
            className="p-1 text-slate-400 hover:text-slate-700 rounded cursor-pointer shrink-0"
            title="Отменить (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Attachments Preview Strip */}
      {attachments.length > 0 && (
        <div className="px-4 py-2 bg-slate-100 border-t border-slate-200 flex items-center gap-2 overflow-x-auto shrink-0">
          {attachments.map((att, idx) => {
            const isImg = isImageAttachment(att) && Boolean(att.base64);
            return (
              <div
                key={idx}
                className={cn(
                  "relative rounded-lg overflow-hidden border border-slate-300 shrink-0 group bg-white",
                  isImg ? "w-14 h-14" : "h-12 px-2.5 flex items-center gap-2 max-w-[180px]"
                )}
              >
                {isImg ? (
                  <img src={att.base64} alt={att.name} className="w-full h-full object-cover" />
                ) : (
                  <>
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="text-[11px] font-medium text-slate-700 truncate">{att.name}</span>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-900/80 text-white flex items-center justify-center opacity-90 hover:opacity-100 cursor-pointer"
                  title="Удалить вложение"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Composer */}
      <div className="p-3 sm:p-3.5 bg-white border-t border-slate-200 shrink-0">
        <form onSubmit={handleSubmit} className="flex items-end gap-2">
          <input
            type="file"
            ref={fileInputRef}
            accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.xlsm,.zip,.rar,.b3d,.sto,.k3,.dxf"
            multiple
            onChange={handleFileUpload}
            className="hidden"
          />

          {!editingMessage && (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center transition-colors cursor-pointer shrink-0"
              title="Прикрепить фото или файл (также работает Ctrl+V и перетаскивание)"
            >
              <Paperclip className="w-4 h-4" />
            </button>
          )}

          <textarea
            ref={textareaRef}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            rows={1}
            placeholder={
              editingMessage
                ? "Измените текст сообщения..."
                : "Напишите сообщение или вставьте скриншот (Ctrl+V)..."
            }
            className="flex-1 px-3 py-2.5 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:bg-white focus:border-blue-500 focus:outline-none resize-none text-slate-900 max-h-32 leading-snug"
          />

          <button
            type="submit"
            disabled={isSending || (!inputText.trim() && (editingMessage ? true : attachments.length === 0))}
            className="w-10 h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-40"
            title={editingMessage ? "Сохранить (Enter)" : "Отправить (Enter)"}
          >
            {isSending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : editingMessage ? (
              <Check className="w-4 h-4" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </form>

        {footerHint && <div className="mt-1.5">{footerHint}</div>}
      </div>

      {/* Portal Full-Screen Image Gallery Lightbox */}
      {lightboxState && galleryImages.length > 0 && (
        <ChatImageLightbox
          images={galleryImages}
          initialIndex={lightboxState.index}
          onClose={() => setLightboxState(null)}
        />
      )}
    </div>
  );
};
