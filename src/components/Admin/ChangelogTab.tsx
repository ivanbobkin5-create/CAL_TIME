import React, { useMemo, useRef, useState } from "react";
import {
  History,
  Sparkles,
  Plus,
  Edit3,
  Trash2,
  Send,
  Globe,
  Bell,
  Calendar,
  Search,
  Upload,
  X,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Wand2,
  Eye,
  ExternalLink,
  Copy,
  Check,
  Image as ImageIcon
} from "lucide-react";
import { cn } from "../../lib/utils";

export interface ChangelogBeforeAfterItem {
  id: string;
  before: string;
  after: string;
}

export interface ChangelogPublishChannelResult {
  ok: boolean;
  message: string;
}

export interface ReleaseChangelogEntry {
  id: string;
  version: string;
  title: string;
  highlights: string[];
  beforeAfter: ChangelogBeforeAfterItem[];
  imageUrl?: string;
  screenshotHint?: string;
  releaseDate: string;
  status: "draft" | "published";
  ctaText?: string;
  ctaUrl?: string;
  hashtags?: string;
  createdAt?: string;
  updatedAt?: string;
  publishedAt?: string;
  publishResults?: Record<string, ChangelogPublishChannelResult>;
}

export interface ChangelogSocialConfig {
  telegramBotToken: string;
  telegramChatId: string;
  telegramChannelTitle?: string;
  vkAccessToken: string;
  vkGroupId: string;
  vkGroupName?: string;
  defaultCtaText?: string;
  defaultCtaUrl?: string;
  defaultHashtags?: string;
}

export interface ChangelogTabProps {
  entries: ReleaseChangelogEntry[];
  setEntries: React.Dispatch<React.SetStateAction<ReleaseChangelogEntry[]>>;
  socialConfig: ChangelogSocialConfig;
  onOpenSocialSettings: () => void;
  onPublishedToSocials?: (payload: {
    post?: any;
    newsItem?: any;
    results?: Record<string, ChangelogPublishChannelResult>;
  }) => void;
  showToast: (text: string, type?: "success" | "error") => void;
}

interface EditorFormState {
  id: string | null;
  version: string;
  title: string;
  releaseDate: string;
  status: "draft" | "published";
  highlights: string[];
  beforeAfter: ChangelogBeforeAfterItem[];
  imageUrl: string;
  screenshotHint: string;
  ctaText: string;
  ctaUrl: string;
  hashtags: string;
  rawNotes: string;
}

const QUICK_EMOJIS = ["🧩", "📦", "🚀", "⚡", "💬", "✅", "🛠️", "📐"];

function getAuthHeaders(withJson = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (withJson) headers["Content-Type"] = "application/json";
  try {
    const token = localStorage.getItem("auth_token");
    if (token) headers["Authorization"] = `Bearer ${token}`;
  } catch {
    // ignore storage errors
  }
  return headers;
}

function formatRussianDate(dateStr?: string): string {
  if (!dateStr) return "—";
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric"
  });
}

function sortEntriesChronologically(list: ReleaseChangelogEntry[]): ReleaseChangelogEntry[] {
  return [...list].sort((a, b) => {
    const da = new Date(b.releaseDate || b.createdAt || 0).getTime();
    const db = new Date(a.releaseDate || a.createdAt || 0).getTime();
    if (da !== db) return da - db;
    return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
  });
}

export const ChangelogTab: React.FC<ChangelogTabProps> = ({
  entries,
  setEntries,
  socialConfig,
  onOpenSocialSettings,
  onPublishedToSocials,
  showToast
}) => {
  const [statusFilter, setStatusFilter] = useState<"all" | "draft" | "published">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [targetsById, setTargetsById] = useState<
    Record<string, { telegram: boolean; vk: boolean; internalNews: boolean }>
  >({});
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [uploadingImageForId, setUploadingImageForId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [savingForm, setSavingForm] = useState(false);
  const [aiBusyMode, setAiBusyMode] = useState<"screenshot_hint" | "polish_draft" | null>(null);
  const [form, setForm] = useState<EditorFormState>({
    id: null,
    version: "",
    title: "",
    releaseDate: new Date().toISOString().slice(0, 10),
    status: "draft",
    highlights: ["🧩 "],
    beforeAfter: [{ id: `ba_${Date.now()}`, before: "", after: "" }],
    imageUrl: "",
    screenshotHint: "",
    ctaText: "Попробовать в Мебель План",
    ctaUrl: "https://mebel-plan.ru",
    hashtags: "#мебельплан #обновление #мебельноепроизводство",
    rawNotes: ""
  });

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<ReleaseChangelogEntry | null>(null);
  const [deleting, setDeleting] = useState(false);

  const inlineUploadInputRef = useRef<HTMLInputElement | null>(null);
  const pendingInlineUploadEntryRef = useRef<ReleaseChangelogEntry | null>(null);

  const isTelegramReady = Boolean(
    socialConfig?.telegramBotToken?.trim() && socialConfig?.telegramChatId?.trim()
  );
  const isVkReady = Boolean(
    socialConfig?.vkAccessToken?.trim() && socialConfig?.vkGroupId?.trim()
  );

  const stats = useMemo(() => {
    const total = entries.length;
    const drafts = entries.filter((e) => e.status === "draft").length;
    const published = entries.filter((e) => e.status === "published").length;
    return { total, drafts, published };
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortEntriesChronologically(entries).filter((entry) => {
      if (statusFilter !== "all" && entry.status !== statusFilter) return false;
      if (!q) return true;
      const haystack = [
        entry.version,
        entry.title,
        ...(entry.highlights || []),
        ...(entry.beforeAfter || []).flatMap((b) => [b.before, b.after]),
        entry.hashtags || ""
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [entries, statusFilter, searchQuery]);

  const getTargetsForEntry = (entryId: string) => {
    return (
      targetsById[entryId] || {
        telegram: true,
        vk: true,
        internalNews: false
      }
    );
  };

  const setEntryTarget = (
    entryId: string,
    key: "telegram" | "vk" | "internalNews",
    value: boolean
  ) => {
    setTargetsById((prev) => ({
      ...prev,
      [entryId]: {
        ...getTargetsForEntry(entryId),
        [key]: value
      }
    }));
  };

  const buildPreviewText = (entry: {
    version?: string;
    title?: string;
    highlights?: string[];
    beforeAfter?: ChangelogBeforeAfterItem[];
    ctaText?: string;
    ctaUrl?: string;
    hashtags?: string;
  }) => {
    const version = (entry.version || "").trim();
    const rawTitle = (entry.title || "").trim();
    const header =
      version && !rawTitle.toLowerCase().includes(version.toLowerCase())
        ? `${version}: ${rawTitle}`
        : rawTitle;
    const blocks: string[] = [];
    if (header) blocks.push(header);
    const hl = (entry.highlights || []).map((h) => h.trim()).filter(Boolean);
    if (hl.length > 0) {
      blocks.push(`✨ Что нового:\n${hl.join("\n")}`);
    }
    const ba = (entry.beforeAfter || []).filter(
      (b) => b.before.trim() || b.after.trim()
    );
    if (ba.length > 0) {
      const baLines = ba.map((b) => {
        const parts: string[] = [];
        if (b.before.trim()) parts.push(`❌ Было: ${b.before.trim()}`);
        if (b.after.trim()) parts.push(`✅ Стало: ${b.after.trim()}`);
        return parts.join("\n");
      });
      blocks.push(`🔄 Было → Стало:\n${baLines.join("\n\n")}`);
    }
    if ((entry.ctaText || "").trim() && (entry.ctaUrl || "").trim()) {
      blocks.push(`👉 ${entry.ctaText!.trim()}: ${entry.ctaUrl!.trim()}`);
    }
    if ((entry.hashtags || "").trim()) {
      blocks.push(entry.hashtags!.trim());
    }
    return blocks.join("\n\n");
  };

  const openCreateModal = () => {
    const nextPatchNum = entries.length + 5;
    setForm({
      id: null,
      version: `v1.${nextPatchNum}`,
      title: "",
      releaseDate: new Date().toISOString().slice(0, 10),
      status: "draft",
      highlights: ["🧩 ", "⚡ "],
      beforeAfter: [{ id: `ba_${Date.now()}`, before: "", after: "" }],
      imageUrl: "",
      screenshotHint: "",
      ctaText: socialConfig?.defaultCtaText || "Попробовать в Мебель План",
      ctaUrl: socialConfig?.defaultCtaUrl || "https://mebel-plan.ru",
      hashtags:
        socialConfig?.defaultHashtags ||
        "#мебельплан #обновление #мебельноепроизводство",
      rawNotes: ""
    });
    setEditorOpen(true);
  };

  const openEditModal = (entry: ReleaseChangelogEntry) => {
    setForm({
      id: entry.id,
      version: entry.version || "",
      title: entry.title || "",
      releaseDate: (entry.releaseDate || new Date().toISOString()).slice(0, 10),
      status: entry.status === "published" ? "published" : "draft",
      highlights:
        Array.isArray(entry.highlights) && entry.highlights.length > 0
          ? [...entry.highlights]
          : ["🧩 "],
      beforeAfter:
        Array.isArray(entry.beforeAfter) && entry.beforeAfter.length > 0
          ? entry.beforeAfter.map((b) => ({ ...b }))
          : [{ id: `ba_${Date.now()}`, before: "", after: "" }],
      imageUrl: entry.imageUrl || "",
      screenshotHint: entry.screenshotHint || "",
      ctaText: entry.ctaText || socialConfig?.defaultCtaText || "Попробовать в Мебель План",
      ctaUrl: entry.ctaUrl || socialConfig?.defaultCtaUrl || "https://mebel-plan.ru",
      hashtags:
        entry.hashtags ||
        socialConfig?.defaultHashtags ||
        "#мебельплан #обновление #мебельноепроизводство",
      rawNotes: ""
    });
    setEditorOpen(true);
  };

  const readImageFileAsDataUrl = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      if (!file.type.startsWith("image/")) {
        reject(new Error("Выберите файл изображения (PNG, JPG, WEBP или GIF)"));
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        reject(new Error("Размер изображения не должен превышать 5 МБ"));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === "string") {
          resolve(reader.result);
        } else {
          reject(new Error("Не удалось прочитать изображение"));
        }
      };
      reader.onerror = () => reject(new Error("Ошибка чтения файла"));
      reader.readAsDataURL(file);
    });
  };

  const handleModalImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      setForm((prev) => ({ ...prev, imageUrl: dataUrl }));
      showToast("Скриншот загружен в форму", "success");
    } catch (err: any) {
      showToast(err?.message || "Ошибка загрузки изображения", "error");
    }
  };

  const triggerInlineImageUpload = (entry: ReleaseChangelogEntry) => {
    pendingInlineUploadEntryRef.current = entry;
    inlineUploadInputRef.current?.click();
  };

  const handleInlineImageSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    const targetEntry = pendingInlineUploadEntryRef.current;
    pendingInlineUploadEntryRef.current = null;
    if (!file || !targetEntry) return;

    setUploadingImageForId(targetEntry.id);
    try {
      const dataUrl = await readImageFileAsDataUrl(file);
      const res = await fetch(`/api/system/changelog/${targetEntry.id}`, {
        method: "PATCH",
        headers: getAuthHeaders(),
        body: JSON.stringify({ imageUrl: dataUrl })
      });
      const data = await res.json();
      if (!res.ok || !data.entry) {
        throw new Error(data.error || "Не удалось сохранить скриншот");
      }
      setEntries((prev) =>
        sortEntriesChronologically(
          prev.map((item) => (item.id === targetEntry.id ? data.entry : item))
        )
      );
      showToast("Скриншот сохранён в карточку обновления", "success");
    } catch (err: any) {
      showToast(err?.message || "Ошибка загрузки скриншота", "error");
    } finally {
      setUploadingImageForId(null);
    }
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.version.trim()) {
      showToast("Укажите номер версии (например, v1.6)", "error");
      return;
    }
    if (!form.title.trim()) {
      showToast("Укажите заголовок новости обновления", "error");
      return;
    }

    setSavingForm(true);
    try {
      const payload = {
        version: form.version.trim(),
        title: form.title.trim(),
        releaseDate: form.releaseDate || new Date().toISOString().slice(0, 10),
        status: form.status,
        highlights: form.highlights.map((h) => h.trim()).filter(Boolean),
        beforeAfter: form.beforeAfter
          .map((b) => ({
            id: b.id || `ba_${Date.now()}`,
            before: b.before.trim(),
            after: b.after.trim()
          }))
          .filter((b) => b.before || b.after),
        imageUrl: form.imageUrl.trim(),
        screenshotHint: form.screenshotHint.trim(),
        ctaText: form.ctaText.trim(),
        ctaUrl: form.ctaUrl.trim(),
        hashtags: form.hashtags.trim()
      };

      const isEdit = Boolean(form.id);
      const url = isEdit
        ? `/api/system/changelog/${form.id}`
        : "/api/system/changelog";
      const method = isEdit ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: getAuthHeaders(),
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.entry) {
        throw new Error(data.error || "Ошибка сохранения записи");
      }

      setEntries((prev) => {
        const next = isEdit
          ? prev.map((item) => (item.id === form.id ? data.entry : item))
          : [data.entry, ...prev];
        return sortEntriesChronologically(next);
      });
      setEditorOpen(false);
      showToast(
        isEdit ? "Запись обновления сохранена" : "Новая запись добавлена в хронологию",
        "success"
      );
    } catch (err: any) {
      showToast(err?.message || "Не удалось сохранить запись", "error");
    } finally {
      setSavingForm(false);
    }
  };

  const handleAiAssist = async (mode: "screenshot_hint" | "polish_draft") => {
    setAiBusyMode(mode);
    try {
      const res = await fetch("/api/system/changelog/ai-assist", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          mode,
          version: form.version,
          title: form.title,
          highlights: form.highlights.filter((h) => h.trim()),
          beforeAfter: form.beforeAfter.filter((b) => b.before.trim() || b.after.trim()),
          rawNotes: form.rawNotes
        })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Ошибка ИИ-помощника");
      }

      if (mode === "screenshot_hint") {
        setForm((prev) => ({
          ...prev,
          screenshotHint: data.screenshotHint || prev.screenshotHint
        }));
        showToast("ИИ подготовил рекомендацию по скриншоту", "success");
      } else {
        setForm((prev) => ({
          ...prev,
          title: data.title || prev.title,
          highlights:
            Array.isArray(data.highlights) && data.highlights.length > 0
              ? data.highlights
              : prev.highlights,
          beforeAfter:
            Array.isArray(data.beforeAfter) && data.beforeAfter.length > 0
              ? data.beforeAfter.map((b: any, idx: number) => ({
                  id: `ba_ai_${Date.now()}_${idx}`,
                  before: String(b.before || ""),
                  after: String(b.after || "")
                }))
              : prev.beforeAfter,
          screenshotHint: data.screenshotHint || prev.screenshotHint
        }));
        showToast("ИИ оформил релиз в новостной формат", "success");
      }
    } catch (err: any) {
      showToast(err?.message || "Не удалось выполнить ИИ-подсказку", "error");
    } finally {
      setAiBusyMode(null);
    }
  };

  const handlePublishEntry = async (entry: ReleaseChangelogEntry) => {
    const targets = getTargetsForEntry(entry.id);
    if (!targets.telegram && !targets.vk && !targets.internalNews) {
      showToast("Выберите хотя бы одну площадку для публикации", "error");
      return;
    }

    setPublishingId(entry.id);
    try {
      const res = await fetch(`/api/system/changelog/${entry.id}/publish`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ targets })
      });
      const data = await res.json();
      if (!res.ok || !data.entry) {
        throw new Error(data.error || "Не удалось опубликовать обновление");
      }

      setEntries((prev) =>
        sortEntriesChronologically(
          prev.map((item) => (item.id === entry.id ? data.entry : item))
        )
      );

      if (onPublishedToSocials) {
        onPublishedToSocials({
          post: data.post,
          newsItem: data.newsItem,
          results: data.results
        });
      }

      const results = (data.results || {}) as Record<string, ChangelogPublishChannelResult>;
      const entriesRes = Object.entries(results);
      const okCount = entriesRes.filter(([, r]) => r.ok).length;
      const failMsgs = entriesRes
        .filter(([, r]) => !r.ok)
        .map(([k, r]) => `${k.toUpperCase()}: ${r.message}`);

      if (okCount > 0 && failMsgs.length === 0) {
        showToast("Новость об обновлении успешно опубликована!", "success");
      } else if (okCount > 0) {
        showToast(
          `Опубликовано частично. Ошибки: ${failMsgs.join("; ")}`,
          "error"
        );
      } else {
        showToast(
          failMsgs[0] || "Не удалось отправить пост — проверьте настройки TG/ВК",
          "error"
        );
      }
    } catch (err: any) {
      showToast(err?.message || "Ошибка при публикации", "error");
    } finally {
      setPublishingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/system/changelog/${deleteTarget.id}`, {
        method: "DELETE",
        headers: getAuthHeaders()
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Ошибка удаления");
      }
      setEntries((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      showToast("Запись удалена из хронологии", "success");
    } catch (err: any) {
      showToast(err?.message || "Не удалось удалить запись", "error");
    } finally {
      setDeleting(false);
    }
  };

  const handleCopyPostText = async (entry: ReleaseChangelogEntry) => {
    try {
      await navigator.clipboard.writeText(buildPreviewText(entry));
      setCopiedId(entry.id);
      setTimeout(() => setCopiedId((curr) => (curr === entry.id ? null : curr)), 2000);
      showToast("Текст новости скопирован", "success");
    } catch {
      showToast("Не удалось скопировать текст", "error");
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <input
        ref={inlineUploadInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleInlineImageSelected}
        className="hidden"
      />

      {/* Top Header & KPI Bar */}
      <div className="bg-white rounded-3xl border border-gray-200/80 p-6 shadow-xs space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-600 to-blue-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-gray-900">
                Хронология обновлений «Мебель План»
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Готовые релиз-новости для мебельщиков с блоком «Было → Стало», ИИ-подсказками по скриншотам и публикацией в Telegram и ВКонтакте в один клик
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenSocialSettings}
              className="px-3.5 py-2.5 rounded-2xl border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700 text-xs font-bold flex items-center gap-2 transition-all cursor-pointer"
            >
              <Send className="w-3.5 h-3.5 text-sky-600" />
              <span>
                {isTelegramReady || isVkReady
                  ? `TG ${isTelegramReady ? "✓" : "—"} · ВК ${isVkReady ? "✓" : "—"}`
                  : "Настроить TG / ВК"}
              </span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-extrabold flex items-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Новая запись</span>
            </button>
          </div>
        </div>

        {/* KPIs + Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-4 border-t border-gray-100">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={cn(
                "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer",
                statusFilter === "all"
                  ? "bg-gray-900 text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              )}
            >
              Все ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("draft")}
              className={cn(
                "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer",
                statusFilter === "draft"
                  ? "bg-amber-500 text-white"
                  : "bg-amber-50 text-amber-700 hover:bg-amber-100"
              )}
            >
              Черновики ({stats.drafts})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter("published")}
              className={cn(
                "px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer",
                statusFilter === "published"
                  ? "bg-emerald-600 text-white"
                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
              )}
            >
              Опубликовано ({stats.published})
            </button>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по версии или тексту..."
              className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      </div>

      {/* Warning banner if neither TG nor VK is configured */}
      {!isTelegramReady && !isVkReady && (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-extrabold">Токены Telegram и ВКонтакте ещё не настроены.</span>{" "}
              <span className="text-amber-800">
                Вы можете редактировать релиз и прикладывать скриншоты сейчас, а перед отправкой в соцсети укажите ключи в разделе «Мультипостинг».
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSocialSettings}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold shrink-0 cursor-pointer transition-all"
          >
            Настроить сейчас
          </button>
        </div>
      )}

      {/* Chronological Feed */}
      {filteredEntries.length === 0 ? (
        <div className="bg-white rounded-3xl border border-gray-200/80 p-12 text-center space-y-3">
          <History className="w-10 h-10 text-gray-300 mx-auto" />
          <div className="text-sm font-extrabold text-gray-800">
            Записей в хронологии пока нет
          </div>
          <p className="text-xs text-gray-500 max-w-md mx-auto">
            Создайте первую новость об обновлении платформы или сбросьте фильтр поиска.
          </p>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Создать запись</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredEntries.map((entry) => {
            const targets = getTargetsForEntry(entry.id);
            const isPublishing = publishingId === entry.id;
            const isUploading = uploadingImageForId === entry.id;
            const isPublished = entry.status === "published";

            return (
              <article
                key={entry.id}
                className="bg-white rounded-3xl border border-gray-200/80 shadow-xs overflow-hidden"
              >
                {/* Metadata Strip */}
                <div className="px-6 py-4 bg-gray-50/70 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="px-3 py-1 rounded-xl bg-indigo-600 text-white text-xs font-black tracking-wide">
                      {entry.version}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-gray-500">
                      <Calendar className="w-3.5 h-3.5 text-gray-400" />
                      {formatRussianDate(entry.releaseDate)}
                    </span>
                    <span
                      className={cn(
                        "px-2.5 py-1 rounded-xl text-[11px] font-extrabold inline-flex items-center gap-1",
                        isPublished
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-800"
                      )}
                    >
                      {isPublished ? (
                        <>
                          <CheckCircle2 className="w-3 h-3" />
                          Опубликовано
                        </>
                      ) : (
                        <>Черновик</>
                      )}
                    </span>

                    {entry.publishResults &&
                      Object.entries(entry.publishResults).map(([channel, res]) => (
                        <span
                          key={channel}
                          title={res.message}
                          className={cn(
                            "px-2 py-0.5 rounded-lg text-[10px] font-extrabold border",
                            res.ok
                              ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                              : "bg-rose-50 border-rose-200 text-rose-700"
                          )}
                        >
                          {channel === "telegram"
                            ? "TG"
                            : channel === "vk"
                              ? "ВК"
                              : "Платформа"}{" "}
                          {res.ok ? "✓" : "✕"}
                        </span>
                      ))}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleCopyPostText(entry)}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-gray-500 hover:text-gray-800 hover:bg-gray-100 inline-flex items-center gap-1.5 cursor-pointer transition-all"
                      title="Скопировать готовый текст новости"
                    >
                      {copiedId === entry.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-600">Скопировано</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Копировать</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => openEditModal(entry)}
                      className="px-3 py-1.5 rounded-xl bg-white border border-gray-200 hover:border-blue-300 hover:bg-blue-50/50 text-gray-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-all"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-blue-600" />
                      <span>Редактировать</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDeleteTarget(entry)}
                      className="p-1.5 rounded-xl text-gray-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer transition-all"
                      title="Удалить запись"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Body Content */}
                <div className="p-6 space-y-6">
                  <h3 className="text-lg sm:text-xl font-black text-gray-900 leading-snug">
                    {entry.title}
                  </h3>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Left Column: Highlights + Before/After */}
                    <div className="lg:col-span-7 space-y-5">
                      {Array.isArray(entry.highlights) && entry.highlights.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="text-xs font-black uppercase tracking-wider text-indigo-600">
                            Суть обновления
                          </div>
                          <ul className="space-y-2">
                            {entry.highlights.map((item, idx) => (
                              <li
                                key={idx}
                                className="p-3 rounded-2xl bg-slate-50/80 border border-slate-100 text-xs sm:text-[13px] text-gray-800 leading-relaxed font-medium"
                              >
                                {item}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {Array.isArray(entry.beforeAfter) && entry.beforeAfter.length > 0 && (
                        <div className="space-y-2.5">
                          <div className="text-xs font-black uppercase tracking-wider text-gray-500 flex items-center gap-1.5">
                            <span>Было</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                            <span className="text-emerald-600">Стало</span>
                          </div>
                          <div className="space-y-2.5">
                            {entry.beforeAfter.map((ba) => (
                              <div
                                key={ba.id}
                                className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                              >
                                <div className="p-3 rounded-2xl bg-rose-50/70 border border-rose-100 text-xs text-rose-950 leading-relaxed">
                                  <div className="text-[10px] font-black uppercase tracking-wider text-rose-600 mb-1">
                                    Было
                                  </div>
                                  {ba.before || "—"}
                                </div>
                                <div className="p-3 rounded-2xl bg-emerald-50/80 border border-emerald-200/80 text-xs text-emerald-950 leading-relaxed">
                                  <div className="text-[10px] font-black uppercase tracking-wider text-emerald-700 mb-1">
                                    Стало
                                  </div>
                                  {ba.after || "—"}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Right Column: Screenshot & AI Hint */}
                    <div className="lg:col-span-5 space-y-3">
                      <div className="text-xs font-black uppercase tracking-wider text-gray-500">
                        Скриншот для поста
                      </div>

                      {entry.imageUrl ? (
                        <div className="rounded-2xl border border-gray-200 overflow-hidden bg-gray-50 space-y-2">
                          <img
                            src={entry.imageUrl}
                            alt={entry.title}
                            className="w-full max-h-64 object-cover"
                          />
                          <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 bg-white border-t border-gray-100">
                            <span className="text-[11px] font-bold text-emerald-700 flex items-center gap-1.5">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Готово к отправке в TG и ВК
                            </span>
                            <button
                              type="button"
                              onClick={() => triggerInlineImageUpload(entry)}
                              disabled={isUploading}
                              className="text-xs font-bold text-blue-600 hover:text-blue-700 cursor-pointer"
                            >
                              {isUploading ? "Загрузка..." : "Заменить"}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50/70 p-5 text-center space-y-3">
                          <div className="w-10 h-10 rounded-2xl bg-white border border-gray-200 text-gray-400 flex items-center justify-center mx-auto">
                            <ImageIcon className="w-5 h-5" />
                          </div>
                          <div className="text-xs font-bold text-gray-700">
                            Скриншот пока не прикреплён
                          </div>
                          <button
                            type="button"
                            onClick={() => triggerInlineImageUpload(entry)}
                            disabled={isUploading}
                            className="px-3.5 py-2 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 text-xs font-extrabold text-gray-800 inline-flex items-center gap-1.5 cursor-pointer transition-all"
                          >
                            <Upload className="w-3.5 h-3.5 text-blue-600" />
                            <span>
                              {isUploading ? "Загрузка..." : "Загрузить скриншот"}
                            </span>
                          </button>
                        </div>
                      )}

                      {entry.screenshotHint && (
                        <div className="p-3.5 rounded-2xl bg-indigo-50/70 border border-indigo-100 text-xs text-indigo-950 leading-relaxed space-y-1">
                          <div className="flex items-center gap-1.5 text-[11px] font-black text-indigo-700">
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Подсказка ИИ для скриншота</span>
                          </div>
                          <p>{entry.screenshotHint}</p>
                        </div>
                      )}

                      {(entry.hashtags || entry.ctaUrl) && (
                        <div className="p-3 rounded-2xl bg-gray-50 border border-gray-100 text-[11px] text-gray-500 space-y-1">
                          {entry.ctaUrl && (
                            <div className="flex items-center gap-1.5 truncate">
                              <ExternalLink className="w-3 h-3 shrink-0 text-gray-400" />
                              <span className="font-bold text-gray-700">{entry.ctaText}:</span>
                              <span className="truncate">{entry.ctaUrl}</span>
                            </div>
                          )}
                          {entry.hashtags && (
                            <div className="text-blue-600 font-semibold">{entry.hashtags}</div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* One-Click Publish Footer */}
                <div className="px-6 py-4 bg-slate-50/90 border-t border-gray-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="text-xs font-extrabold text-gray-600 mr-1">
                      Куда отправить:
                    </span>
                    <label
                      className={cn(
                        "px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer select-none transition-all",
                        targets.telegram
                          ? "bg-sky-50 border-sky-300 text-sky-900"
                          : "bg-white border-gray-200 text-gray-500"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={targets.telegram}
                        onChange={(e) =>
                          setEntryTarget(entry.id, "telegram", e.target.checked)
                        }
                        className="w-3.5 h-3.5 rounded text-sky-600"
                      />
                      <Send className="w-3.5 h-3.5 text-sky-600" />
                      <span>Telegram</span>
                    </label>

                    <label
                      className={cn(
                        "px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer select-none transition-all",
                        targets.vk
                          ? "bg-blue-50 border-blue-300 text-blue-900"
                          : "bg-white border-gray-200 text-gray-500"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={targets.vk}
                        onChange={(e) => setEntryTarget(entry.id, "vk", e.target.checked)}
                        className="w-3.5 h-3.5 rounded text-blue-600"
                      />
                      <Globe className="w-3.5 h-3.5 text-blue-600" />
                      <span>ВКонтакте</span>
                    </label>

                    <label
                      className={cn(
                        "px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-2 cursor-pointer select-none transition-all",
                        targets.internalNews
                          ? "bg-indigo-50 border-indigo-300 text-indigo-900"
                          : "bg-white border-gray-200 text-gray-500"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={targets.internalNews}
                        onChange={(e) =>
                          setEntryTarget(entry.id, "internalNews", e.target.checked)
                        }
                        className="w-3.5 h-3.5 rounded text-indigo-600"
                      />
                      <Bell className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Лента «Мебель План»</span>
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePublishEntry(entry)}
                    disabled={isPublishing}
                    className={cn(
                      "px-5 py-2.5 rounded-2xl text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer shrink-0",
                      isPublishing
                        ? "bg-gray-400 text-white cursor-not-allowed"
                        : isPublished
                          ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                          : "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white"
                    )}
                  >
                    <Send className="w-4 h-4" />
                    <span>
                      {isPublishing
                        ? "Отправляем..."
                        : isPublished
                          ? "Опубликовать повторно"
                          : "Опубликовать"}
                    </span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* CREATE / EDIT MODAL */}
      {editorOpen && (
        <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-white rounded-3xl shadow-2xl border border-gray-200 w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden my-auto">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/70">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
                  <History className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-gray-900">
                    {form.id ? "Редактировать запись обновления" : "Новая запись обновления"}
                  </h3>
                  <p className="text-[11px] text-gray-500">
                    Оформите релиз как новость для мебельщиков и прикрепите скриншот
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                className="p-2 rounded-xl text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <form
              onSubmit={handleSaveEntry}
              className="flex-1 overflow-y-auto p-6 space-y-6"
            >
              {/* AI Assistant Bar */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-50 to-sky-50 border border-indigo-200/80 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-indigo-900">
                    <Sparkles className="w-4 h-4 text-indigo-600" />
                    <span>ИИ-помощник редактора</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleAiAssist("polish_draft")}
                      disabled={aiBusyMode !== null}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>
                        {aiBusyMode === "polish_draft"
                          ? "Оформляем..."
                          : "Оформить новость с ИИ"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAiAssist("screenshot_hint")}
                      disabled={aiBusyMode !== null}
                      className="px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-100/70 border border-indigo-200 text-indigo-800 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                      <span>
                        {aiBusyMode === "screenshot_hint"
                          ? "Думаем..."
                          : "Подсказать скриншот"}
                      </span>
                    </button>
                  </div>
                </div>
                <textarea
                  rows={2}
                  value={form.rawNotes}
                  onChange={(e) => setForm({ ...form, rawNotes: e.target.value })}
                  placeholder="Необязательно: вставьте сюда сырые заметки или список правок, и нажмите «Оформить новость с ИИ»..."
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-indigo-200/80 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left 7 cols: Form Fields */}
                <div className="lg:col-span-7 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Версия
                      </label>
                      <input
                        type="text"
                        value={form.version}
                        onChange={(e) => setForm({ ...form, version: e.target.value })}
                        placeholder="v1.6"
                        required
                        className="w-full px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Дата релиза
                      </label>
                      <input
                        type="date"
                        value={form.releaseDate}
                        onChange={(e) => setForm({ ...form, releaseDate: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Статус
                      </label>
                      <select
                        value={form.status}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            status: e.target.value === "published" ? "published" : "draft"
                          })
                        }
                        className="w-full px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs font-bold focus:outline-none focus:border-blue-500"
                      >
                        <option value="draft">Черновик</option>
                        <option value="published">Опубликовано</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Заголовок новости
                    </label>
                    <input
                      type="text"
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                      placeholder="Например: Обновление v1.6: Ускорили распил ЛДСП и обновили экспорт смет"
                      required
                      className="w-full px-3.5 py-2.5 rounded-xl bg-gray-50 border border-gray-200 text-xs font-semibold focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  {/* Highlights List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-gray-700">
                        Суть обновления (пункты с эмодзи)
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            highlights: [...prev.highlights, "✨ "]
                          }))
                        }
                        className="text-xs font-extrabold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        + Добавить пункт
                      </button>
                    </div>

                    <div className="space-y-2">
                      {form.highlights.map((h, idx) => (
                        <div key={idx} className="space-y-1">
                          <div className="flex items-start gap-2">
                            <textarea
                              rows={2}
                              value={h}
                              onChange={(e) => {
                                const next = [...form.highlights];
                                next[idx] = e.target.value;
                                setForm({ ...form, highlights: next });
                              }}
                              placeholder="🚀 Что улучшилось и какую пользу это даёт мебельщикам..."
                              className="flex-1 px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs focus:outline-none focus:border-blue-500"
                            />
                            {form.highlights.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    highlights: prev.highlights.filter((_, i) => i !== idx)
                                  }))
                                }
                                className="p-2 text-gray-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            {QUICK_EMOJIS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => {
                                  const next = [...form.highlights];
                                  const current = next[idx].trimStart();
                                  next[idx] = current.startsWith(em)
                                    ? current
                                    : `${em} ${current}`;
                                  setForm({ ...form, highlights: next });
                                }}
                                className="px-1.5 py-0.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-xs cursor-pointer"
                              >
                                {em}
                              </button>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Before -> After Pairs */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-gray-700">
                        Блок «Было → Стало»
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((prev) => ({
                            ...prev,
                            beforeAfter: [
                              ...prev.beforeAfter,
                              { id: `ba_${Date.now()}`, before: "", after: "" }
                            ]
                          }))
                        }
                        className="text-xs font-extrabold text-blue-600 hover:text-blue-700 cursor-pointer"
                      >
                        + Добавить сравнение
                      </button>
                    </div>
                    <div className="space-y-2.5">
                      {form.beforeAfter.map((ba, idx) => (
                        <div
                          key={ba.id}
                          className="p-3 rounded-2xl bg-gray-50 border border-gray-200 space-y-2"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <span className="text-[10px] font-black uppercase text-rose-600">
                                Было
                              </span>
                              <textarea
                                rows={2}
                                value={ba.before}
                                onChange={(e) => {
                                  const next = [...form.beforeAfter];
                                  next[idx] = { ...next[idx], before: e.target.value };
                                  setForm({ ...form, beforeAfter: next });
                                }}
                                placeholder="Как было раньше..."
                                className="w-full mt-1 px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-xs focus:outline-none focus:border-rose-400"
                              />
                            </div>
                            <div>
                              <span className="text-[10px] font-black uppercase text-emerald-700">
                                Стало
                              </span>
                              <textarea
                                rows={2}
                                value={ba.after}
                                onChange={(e) => {
                                  const next = [...form.beforeAfter];
                                  next[idx] = { ...next[idx], after: e.target.value };
                                  setForm({ ...form, beforeAfter: next });
                                }}
                                placeholder="Как удобно теперь..."
                                className="w-full mt-1 px-3 py-1.5 rounded-xl bg-white border border-emerald-200 text-xs focus:outline-none focus:border-emerald-400"
                              />
                            </div>
                          </div>
                          {form.beforeAfter.length > 1 && (
                            <div className="flex justify-end">
                              <button
                                type="button"
                                onClick={() =>
                                  setForm((prev) => ({
                                    ...prev,
                                    beforeAfter: prev.beforeAfter.filter(
                                      (_, i) => i !== idx
                                    )
                                  }))
                                }
                                className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
                              >
                                Удалить сравнение
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Screenshot Upload + AI Hint */}
                  <div className="space-y-3 p-4 rounded-2xl bg-gray-50 border border-gray-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-gray-700">
                        Изображение (скриншот)
                      </label>
                      <label className="px-3 py-1.5 rounded-xl bg-white hover:bg-gray-100 border border-gray-200 text-xs font-extrabold text-gray-800 inline-flex items-center gap-1.5 cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-blue-600" />
                        <span>Загрузить файл</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={handleModalImageUpload}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <input
                      type="text"
                      value={
                        form.imageUrl.startsWith("data:")
                          ? "[Загруженный скриншот (файл)]"
                          : form.imageUrl
                      }
                      onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                      readOnly={form.imageUrl.startsWith("data:")}
                      placeholder="Или вставьте https:// ссылку на картинку..."
                      className="w-full px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs focus:outline-none focus:border-blue-500"
                    />

                    {form.imageUrl && (
                      <div className="relative rounded-xl overflow-hidden border border-gray-200 bg-white">
                        <img
                          src={form.imageUrl}
                          alt="Превью скриншота"
                          className="w-full max-h-48 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setForm({ ...form, imageUrl: "" })}
                          className="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-slate-900/80 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Убрать
                        </button>
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Подсказка ИИ, какой скриншот лучше приложить
                      </label>
                      <textarea
                        rows={3}
                        value={form.screenshotHint}
                        onChange={(e) =>
                          setForm({ ...form, screenshotHint: e.target.value })
                        }
                        placeholder="Опишите или сгенерируйте подсказку через кнопку «Подсказать скриншот» выше..."
                        className="w-full px-3.5 py-2 rounded-xl bg-white border border-gray-200 text-xs focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  {/* CTA & Hashtags */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        Текст кнопки / ссылки
                      </label>
                      <input
                        type="text"
                        value={form.ctaText}
                        onChange={(e) => setForm({ ...form, ctaText: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-gray-700 mb-1">
                        URL перехода
                      </label>
                      <input
                        type="url"
                        value={form.ctaUrl}
                        onChange={(e) => setForm({ ...form, ctaUrl: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">
                      Хештеги
                    </label>
                    <input
                      type="text"
                      value={form.hashtags}
                      onChange={(e) => setForm({ ...form, hashtags: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl bg-gray-50 border border-gray-200 text-xs focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                {/* Right 5 cols: Live Telegram / VK Preview */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-gray-700">
                    <Eye className="w-4 h-4 text-blue-600" />
                    <span>Предпросмотр поста для Telegram и ВК</span>
                  </div>
                  <div className="rounded-3xl bg-slate-900 text-slate-100 p-4 space-y-3 border border-slate-800 sticky top-0">
                    {form.imageUrl && (
                      <img
                        src={form.imageUrl}
                        alt="Превью поста"
                        className="w-full max-h-44 object-cover rounded-2xl border border-slate-700"
                      />
                    )}
                    <div className="text-xs whitespace-pre-wrap leading-relaxed font-normal text-slate-100">
                      {buildPreviewText(form) ||
                        "Заполните заголовок и пункты обновления, чтобы увидеть готовый пост..."}
                    </div>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="px-4 py-2.5 rounded-2xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="px-5 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {savingForm ? "Сохранение..." : "Сохранить запись"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteTarget && (
        <div className="fixed inset-0 z-[110] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-gray-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-extrabold text-gray-900">
                  Удалить запись «{deleteTarget.version}»?
                </h4>
                <p className="text-xs text-gray-500 mt-0.5">
                  Запись будет удалена из хронологии обновлений. Уже отправленные посты в Telegram и ВК останутся в ленте соцсетей.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                {deleting ? "Удаление..." : "Удалить"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
