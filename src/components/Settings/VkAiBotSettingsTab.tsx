import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  Bot,
  Copy,
  Check,
  Wallet,
  RefreshCw,
  Save,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Link2,
  Sliders,
  BarChart3,
  PlusCircle,
  Send,
  KeyRound,
  ExternalLink,
  BookOpen,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  PauseCircle,
  PlayCircle,
  FlaskConical,
  ImagePlus,
  X,
  Trash2,
  Phone,
  Briefcase,
  FolderKanban,
  Clock,
  Sparkles,
} from "lucide-react";

interface VkAiBotSettingsTabProps {
  companyId?: string;
  companyData?: any;
  showAlert?: (title: string, message: string) => void;
}

interface PriceProfileOption {
  id: string;
  name: string;
  calcMethod: string;
}

interface UsageLogRow {
  id: string;
  vkGroupId: string;
  vkPeerId: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costRub: number;
  model: string | null;
  createdAt: string;
}

interface DialogSessionRow {
  vkPeerId: string;
  vkGroupId: string;
  vkDialogUrl: string;
  isPaused: boolean;
  pausedReason: string | null;
  pausedAt: string | null;
  clientName: string | null;
  clientPhone: string | null;
  leadTemperature: string | null;
  preferredCallTime: string | null;
  activeBitrixDealId: string | null;
  activeProjectId: string | null;
  lastEstimateSummary: string | null;
  dailyReplyCount: number;
  followUpStage: number;
  lastUserMessageAt: string | null;
  lastBotMessageAt: string | null;
  updatedAt: string;
}

interface SandboxMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  imageDataUrl?: string;
  meta?: {
    totalTokens: number;
    estimatedCostRub: number;
  };
}

function getAuthHeaders(): Record<string, string> {
  const token =
    localStorage.getItem("auth_token") ||
    localStorage.getItem("token") ||
    "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

function getCurrentMonthStr(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export const VkAiBotSettingsTab: React.FC<VkAiBotSettingsTabProps> = ({
  companyId,
  companyData,
  showAlert,
}) => {
  const effectiveCompanyId = companyId || companyData?.id || "";

  const [loading, setLoading] = useState(true);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [testingVk, setTestingVk] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);

  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState("https://mebel-plan.ru/api/vk/webhook");
  const [bitrix24Connected, setBitrix24Connected] = useState(false);
  const [tariffs, setTariffs] = useState({ inputRubPer1k: 0.45, outputRubPer1k: 1.8 });
  const [availableProfiles, setAvailableProfiles] = useState<PriceProfileOption[]>([
    { id: "retail", name: "Розница (частный клиент)", calcMethod: "coefficients" },
    { id: "wholesale", name: "Опт / Салон", calcMethod: "coefficients" },
    { id: "designer", name: "Дизайнер", calcMethod: "coefficients" },
  ]);

  // Config form state
  const [vkGroupId, setVkGroupId] = useState("");
  const [vkAccessToken, setVkAccessToken] = useState("");
  const [vkAccessTokenMasked, setVkAccessTokenMasked] = useState("");
  const [hasAccessToken, setHasAccessToken] = useState(false);
  const [vkConfirmationToken, setVkConfirmationToken] = useState("");
  const [vkSecretKey, setVkSecretKey] = useState("");
  const [vkSecretKeyMasked, setVkSecretKeyMasked] = useState("");
  const [hasSecretKey, setHasSecretKey] = useState(false);
  const [defaultPriceProfile, setDefaultPriceProfile] = useState("retail");
  const [defaultCalcMethod, setDefaultCalcMethod] = useState("auto");
  const [isActive, setIsActive] = useState(false);
  const [sendToBitrix24, setSendToBitrix24] = useState(false);
  const [followUpEnabled, setFollowUpEnabled] = useState(false);
  const [leadMagnetText, setLeadMagnetText] = useState("");
  const [customPromptNote, setCustomPromptNote] = useState("");
  const [aiBalanceRub, setAiBalanceRub] = useState(0);
  const [totalTokensUsed, setTotalTokensUsed] = useState(0);

  // Feedback banner
  const [statusBanner, setStatusBanner] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);

  // Top-up UI state
  const [showTopupPanel, setShowTopupPanel] = useState(false);
  const [topupAmount, setTopupAmount] = useState("1000");
  const [topupContact, setTopupContact] = useState("");
  const [topupNote, setTopupNote] = useState("");
  const [topupBusy, setTopupBusy] = useState(false);
  const balanceSectionRef = useRef<HTMLElement | null>(null);

  // Dialogs & Auto-pause state (Task 5)
  const [dialogs, setDialogs] = useState<DialogSessionRow[]>([]);
  const [dialogsLoading, setDialogsLoading] = useState(false);
  const [togglingPeerId, setTogglingPeerId] = useState<string | null>(null);

  // Sandbox Chat state (Task 12)
  const [sandboxMessages, setSandboxMessages] = useState<SandboxMessage[]>([]);
  const [sandboxInput, setSandboxInput] = useState("");
  const [sandboxImage, setSandboxImage] = useState<string | null>(null);
  const [sandboxBusy, setSandboxBusy] = useState(false);
  const [sandboxError, setSandboxError] = useState<string | null>(null);
  const sandboxFileInputRef = useRef<HTMLInputElement | null>(null);
  const sandboxScrollRef = useRef<HTMLDivElement | null>(null);

  // Usage log state
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthStr());
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageLogs, setUsageLogs] = useState<UsageLogRow[]>([]);
  const [usageSummary, setUsageSummary] = useState({
    totalRequests: 0,
    totalTokens: 0,
    totalCostRub: 0,
  });

  const notify = (type: "success" | "error" | "info", title: string, text: string) => {
    setStatusBanner({ type, text });
    if (showAlert && type === "error") {
      showAlert(title, text);
    }
  };

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadConfig = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setLoadError(null);
    const maxAttempts = 3;
    const retryDelays = [600, 1200];

    try {
      let lastErrMsg = "Не удалось загрузить настройки ИИ-бота.";
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (!mountedRef.current) return;
        try {
          const qs = effectiveCompanyId ? `?companyId=${encodeURIComponent(effectiveCompanyId)}` : "";
          const res = await fetch(`/api/vk-bot/config${qs}`, {
            headers: getAuthHeaders(),
            cache: "no-store",
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            lastErrMsg = data.error || "Не удалось загрузить настройки ИИ-бота.";
            const shouldRetry =
              attempt < maxAttempts - 1 && (res.status >= 500 || res.status === 401 || res.status === 429);
            if (shouldRetry) {
              await new Promise((r) => setTimeout(r, retryDelays[attempt] || 1000));
              continue;
            }
            if (mountedRef.current) {
              setLoadError(lastErrMsg);
              setStatusBanner({ type: "error", text: lastErrMsg });
            }
            return;
          }

          if (!mountedRef.current) return;
          setIsSuperAdmin(Boolean(data.isSuperAdmin));
          if (data.webhookUrl) setWebhookUrl(data.webhookUrl);
          setBitrix24Connected(Boolean(data.bitrix24Connected));
          if (data.tariffs) setTariffs(data.tariffs);
          if (Array.isArray(data.availablePriceProfiles) && data.availablePriceProfiles.length > 0) {
            setAvailableProfiles(data.availablePriceProfiles);
          }

          const cfg = data.config || {};
          const loadedGroupId = cfg.vkGroupId || "";
          setVkGroupId(loadedGroupId);
          setHasAccessToken(Boolean(cfg.hasAccessToken));
          setVkAccessTokenMasked(cfg.vkAccessTokenMasked || "");
          setVkAccessToken("");
          setVkConfirmationToken(cfg.vkConfirmationToken || "");
          setHasSecretKey(Boolean(cfg.hasSecretKey));
          setVkSecretKeyMasked(cfg.vkSecretKeyMasked || "");
          setVkSecretKey("");
          setDefaultPriceProfile(cfg.defaultPriceProfile || "retail");
          setDefaultCalcMethod(cfg.defaultCalcMethod || "auto");
          setIsActive(Boolean(cfg.isActive));
          setSendToBitrix24(Boolean(cfg.sendToBitrix24));
          setFollowUpEnabled(Boolean(cfg.followUpEnabled));
          setLeadMagnetText(cfg.leadMagnetText || "");
          setCustomPromptNote(cfg.customPromptNote || "");
          setAiBalanceRub(Number(cfg.aiBalanceRub ?? 0));
          setTotalTokensUsed(Number(cfg.totalTokensUsed ?? 0));
          setConfigLoaded(true);
          setLoadError(null);
          setStatusBanner((prev) => (prev?.type === "error" && prev.text.includes("настройки") ? null : prev));

          // Auto-expand the 3-minute onboarding guide if group is not connected yet
          if (!loadedGroupId && !cfg.hasAccessToken) {
            setGuideOpen(true);
          }
          return;
        } catch (e: any) {
          lastErrMsg = e?.message || "Ошибка сети при загрузке настроек.";
          if (attempt < maxAttempts - 1) {
            await new Promise((r) => setTimeout(r, retryDelays[attempt] || 1000));
            continue;
          }
          if (mountedRef.current) {
            setLoadError(lastErrMsg);
            setStatusBanner({ type: "error", text: lastErrMsg });
          }
          return;
        }
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [effectiveCompanyId]);

  const loadDialogs = useCallback(async () => {
    setDialogsLoading(true);
    try {
      const qs = effectiveCompanyId ? `?companyId=${encodeURIComponent(effectiveCompanyId)}` : "";
      const res = await fetch(`/api/vk-bot/dialogs${qs}`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.dialogs)) {
        setDialogs(data.dialogs);
      }
    } catch {
      // Keep previous dialogs on transient error
    } finally {
      setDialogsLoading(false);
    }
  }, [effectiveCompanyId]);

  const loadUsage = useCallback(
    async (month: string) => {
      setUsageLoading(true);
      try {
        const params = new URLSearchParams({ month });
        if (effectiveCompanyId) params.set("companyId", effectiveCompanyId);
        const res = await fetch(`/api/vk-bot/usage?${params.toString()}`, {
          headers: getAuthHeaders(),
          cache: "no-store",
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setUsageLogs(Array.isArray(data.logs) ? data.logs : []);
          setUsageSummary(
            data.summary || { totalRequests: 0, totalTokens: 0, totalCostRub: 0 },
          );
        }
      } catch {
        // Keep previous state on transient network error
      } finally {
        setUsageLoading(false);
      }
    },
    [effectiveCompanyId],
  );

  useEffect(() => {
    setConfigLoaded(false);
    setLoadError(null);
    loadConfig();
    loadDialogs();
  }, [loadConfig, loadDialogs]);

  useEffect(() => {
    loadUsage(selectedMonth);
  }, [selectedMonth, loadUsage]);

  useEffect(() => {
    if (sandboxScrollRef.current) {
      sandboxScrollRef.current.scrollTop = sandboxScrollRef.current.scrollHeight;
    }
  }, [sandboxMessages, sandboxBusy]);

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      notify("info", "URL вебхука", webhookUrl);
    }
  };

  const openTopupFromAlert = () => {
    setShowTopupPanel(true);
    balanceSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const handleSave = async () => {
    setSaving(true);
    setStatusBanner(null);
    try {
      const res = await fetch("/api/vk-bot/config", {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          companyId: effectiveCompanyId || undefined,
          vkGroupId: vkGroupId.trim(),
          vkAccessToken: vkAccessToken.trim() || undefined,
          vkConfirmationToken: vkConfirmationToken.trim(),
          vkSecretKey: vkSecretKey.trim() || undefined,
          defaultPriceProfile,
          defaultCalcMethod,
          isActive,
          sendToBitrix24,
          followUpEnabled,
          leadMagnetText,
          customPromptNote,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify("error", "Ошибка сохранения", data.error || "Не удалось сохранить настройки.");
        return;
      }
      const cfg = data.config || {};
      setHasAccessToken(Boolean(cfg.hasAccessToken));
      setVkAccessTokenMasked(cfg.vkAccessTokenMasked || "");
      setVkAccessToken("");
      setHasSecretKey(Boolean(cfg.hasSecretKey));
      setVkSecretKeyMasked(cfg.vkSecretKeyMasked || "");
      setVkSecretKey("");
      setFollowUpEnabled(Boolean(cfg.followUpEnabled));
      setLeadMagnetText(cfg.leadMagnetText || "");
      setAiBalanceRub(Number(cfg.aiBalanceRub ?? aiBalanceRub));
      notify("success", "Сохранено", "Настройки ИИ-менеджера ВКонтакте успешно сохранены.");
    } catch (e: any) {
      notify("error", "Ошибка сети", e?.message || "Не удалось подключиться к серверу.");
    } finally {
      setSaving(false);
    }
  };

  const handleTestVk = async () => {
    setTestingVk(true);
    setStatusBanner(null);
    try {
      const res = await fetch("/api/vk-bot/test-vk", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          companyId: effectiveCompanyId || undefined,
          vkGroupId: vkGroupId.trim(),
          vkAccessToken: vkAccessToken.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        notify("error", "Проверка ВКонтакте", data.error || "Не удалось подключиться к сообществу ВК.");
        return;
      }
      notify(
        "success",
        "Сообщество найдено",
        `Подключение успешно! Группа ВК: «${data.groupName}»${data.screenName ? ` (vk.com/${data.screenName})` : ""}.`,
      );
    } catch (e: any) {
      notify("error", "Ошибка проверки", e?.message || "Ошибка соединения с сервером.");
    } finally {
      setTestingVk(false);
    }
  };

  const handleToggleDialogPause = async (dialog: DialogSessionRow) => {
    setTogglingPeerId(dialog.vkPeerId);
    try {
      const nextPaused = !dialog.isPaused;
      const res = await fetch(`/api/vk-bot/dialogs/${encodeURIComponent(dialog.vkPeerId)}/toggle-pause`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          companyId: effectiveCompanyId || undefined,
          isPaused: nextPaused,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify("error", "Ошибка", data.error || "Не удалось изменить статус паузы.");
        return;
      }
      setDialogs((prev) =>
        prev.map((d) =>
          d.vkPeerId === dialog.vkPeerId
            ? {
                ...d,
                isPaused: Boolean(data.isPaused),
                pausedReason: data.pausedReason || null,
                pausedAt: data.isPaused ? new Date().toISOString() : null,
              }
            : d,
        ),
      );
      notify(
        "success",
        data.isPaused ? "Бот на паузе" : "Бот возвращен в диалог",
        data.isPaused
          ? `Диалог #${dialog.vkPeerId} поставлен на паузу — отвечает только менеджер.`
          : `Пауза снята для диалога #${dialog.vkPeerId} — ИИ-менеджер снова отвечает клиенту.`,
      );
    } catch (e: any) {
      notify("error", "Ошибка сети", e?.message || "Не удалось обновить статус диалога.");
    } finally {
      setTogglingPeerId(null);
    }
  };

  const handleSandboxImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpeg|jpg|webp)$/i.test(file.type)) {
      setSandboxError("Поддерживаются только изображения PNG, JPG или WEBP.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setSandboxError("Размер фотографии не должен превышать 5 МБ.");
      return;
    }
    setSandboxError(null);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSandboxImage(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSendSandbox = async (overrideText?: string) => {
    const textToSend = (overrideText !== undefined ? overrideText : sandboxInput).trim();
    const imgToSend = overrideText !== undefined ? null : sandboxImage;
    if ((!textToSend && !imgToSend) || sandboxBusy) return;

    setSandboxError(null);
    const userMsg: SandboxMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: textToSend || "[Прикреплено фото мебели]",
      imageDataUrl: imgToSend || undefined,
    };

    const historyPayload = sandboxMessages.slice(-10).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    setSandboxMessages((prev) => [...prev, userMsg]);
    if (overrideText === undefined) {
      setSandboxInput("");
      setSandboxImage(null);
    }
    setSandboxBusy(true);

    try {
      const res = await fetch("/api/vk-bot/sandbox-chat", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          companyId: effectiveCompanyId || undefined,
          message: textToSend,
          imageDataUrl: imgToSend || undefined,
          history: historyPayload,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSandboxError(data.error || "Не удалось получить ответ от ИИ-менеджера.");
        return;
      }
      const botMsg: SandboxMessage = {
        id: `a_${Date.now()}`,
        role: "assistant",
        content: String(data.reply || "Ответ пуст."),
        meta:
          data.usage && typeof data.usage.totalTokens === "number"
            ? {
                totalTokens: data.usage.totalTokens,
                estimatedCostRub: Number(data.estimatedCostRub || 0),
              }
            : undefined,
      };
      setSandboxMessages((prev) => [...prev, botMsg]);
    } catch (e: any) {
      setSandboxError(e?.message || "Ошибка сети при обращении к песочнице.");
    } finally {
      setSandboxBusy(false);
    }
  };

  const handleTopupRequest = async () => {
    setTopupBusy(true);
    setStatusBanner(null);
    try {
      const amount = Number(topupAmount);
      const res = await fetch("/api/vk-bot/topup-request", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          companyId: effectiveCompanyId || undefined,
          amountRub: amount,
          contact: topupContact.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify("error", "Заявка на пополнение", data.error || "Не удалось отправить заявку.");
        return;
      }
      setShowTopupPanel(false);
      notify("success", "Заявка принята", data.message || "Заявка на пополнение отправлена.");
    } catch (e: any) {
      notify("error", "Ошибка сети", e?.message || "Не удалось отправить заявку.");
    } finally {
      setTopupBusy(false);
    }
  };

  const handleAdminDirectTopup = async () => {
    setTopupBusy(true);
    setStatusBanner(null);
    try {
      const amount = Number(topupAmount);
      const res = await fetch("/api/vk-bot/topup", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          companyId: effectiveCompanyId || undefined,
          amountRub: amount,
          note: topupNote.trim() || "Пополнение ИИ-баланса администратором",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify("error", "Пополнение баланса", data.error || "Ошибка начисления средств.");
        return;
      }
      setAiBalanceRub(Number(data.aiBalanceRub ?? aiBalanceRub));
      setTopupNote("");
      setShowTopupPanel(false);
      notify(
        "success",
        "Баланс пополнен",
        `Начислено ${amount.toLocaleString("ru-RU")} ₽. Текущий баланс: ${Number(data.aiBalanceRub).toLocaleString("ru-RU")} ₽.`,
      );
    } catch (e: any) {
      notify("error", "Ошибка сети", e?.message || "Не удалось начислить баланс.");
    } finally {
      setTopupBusy(false);
    }
  };

  const cleanGroupId = vkGroupId.replace(/\D+/g, "");
  const vkMessagesLink = cleanGroupId ? `https://vk.com/club${cleanGroupId}?act=messages` : null;
  const vkTokensLink = cleanGroupId ? `https://vk.com/club${cleanGroupId}?act=tokens` : null;
  const vkApiLink = cleanGroupId ? `https://vk.com/club${cleanGroupId}?act=api` : null;

  const balanceState: "zero" | "low" | "ok" =
    aiBalanceRub <= 0 ? "zero" : aiBalanceRub < 50 ? "low" : "ok";

  const pausedCount = dialogs.filter((d) => d.isPaused).length;

  const botStatusLabel = !isActive
    ? "Приостановлен"
    : aiBalanceRub <= 0
      ? "Остановлен (баланс 0 ₽)"
      : "Активен и отвечает клиентам";

  const botStatusColor = !isActive
    ? "bg-gray-100 text-gray-600 border-gray-200"
    : aiBalanceRub <= 0
      ? "bg-red-50 text-red-700 border-red-200"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";

  if (loading || (!configLoaded && !loadError)) {
    return (
      <div className="flex items-center justify-center py-20 text-gray-500 gap-3">
        <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm font-medium">Загрузка настроек ИИ-менеджера ВКонтакте...</span>
      </div>
    );
  }

  if (!configLoaded && loadError) {
    return (
      <div className="space-y-6 animate-in fade-in duration-200">
        <div className="border-b border-gray-200 pb-5 flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-100 shrink-0">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-xl font-black text-gray-900 tracking-tight">
              Бот ВКонтакте (ИИ-менеджер)
            </h3>
            <p className="text-xs sm:text-sm text-gray-500">
              Настройки временно не загрузились — данные не сброшены и не изменены.
            </p>
          </div>
        </div>
        <div className="p-5 rounded-2xl border border-red-200 bg-red-50 text-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm leading-relaxed">
              <strong className="font-extrabold block text-red-800">
                Не удалось загрузить настройки ИИ-бота
              </strong>
              {loadError}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              loadConfig();
              loadDialogs();
              loadUsage(selectedMonth);
            }}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-all shrink-0 self-start sm:self-center inline-flex items-center gap-2"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Повторить загрузку
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {/* Header */}
      <div className="border-b border-gray-200 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-blue-600 text-white flex items-center justify-center shadow-md shadow-blue-100 shrink-0">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-xl font-black text-gray-900 tracking-tight">
              Бот ВКонтакте (ИИ-менеджер)
            </h3>
            <p className="text-xs sm:text-sm text-gray-500">
              Считает мебель в 3 комплектациях, создает черновик проекта и сделку в Битрикс24, перехватывает комментарии и сам ставится на паузу при ответе менеджера.
            </p>
          </div>
        </div>
        <div className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold self-start sm:self-center shrink-0 ${botStatusColor}`}>
          {botStatusLabel}
        </div>
      </div>

      {/* Task 12: Prominent Low / Zero Balance Alert Banner */}
      {balanceState === "zero" && (
        <div className="p-4 rounded-2xl border border-red-300 bg-red-50 text-red-900 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm leading-relaxed">
              <strong className="font-extrabold block text-red-800">
                Баланс ИИ-менеджера исчерпан (0 ₽) — бот остановлен
              </strong>
              Ответы покупателям в сообщениях и комментариях ВКонтакте временно приостановлены. Пополните баланс, чтобы возобновить обработку заявок.
            </div>
          </div>
          <button
            type="button"
            onClick={openTopupFromAlert}
            className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 transition-all shrink-0 self-start sm:self-center"
          >
            Пополнить баланс
          </button>
        </div>
      )}

      {balanceState === "low" && (
        <div className="p-4 rounded-2xl border border-amber-300 bg-amber-50 text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs sm:text-sm leading-relaxed">
              <strong className="font-extrabold block text-amber-900">
                Низкий баланс ИИ-менеджера — осталось {aiBalanceRub.toFixed(2)} ₽ (меньше 50 ₽)
              </strong>
              Рекомендуем пополнить баланс заранее, чтобы бот не остановился в разгар диалога с покупателем.
            </div>
          </div>
          <button
            type="button"
            onClick={openTopupFromAlert}
            className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-all shrink-0 self-start sm:self-center"
          >
            Пополнить баланс
          </button>
        </div>
      )}

      {/* Feedback Banner */}
      {statusBanner && (
        <div
          className={`p-4 rounded-2xl border flex items-start justify-between gap-3 text-sm ${
            statusBanner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : statusBanner.type === "error"
                ? "bg-red-50 border-red-200 text-red-800"
                : "bg-blue-50 border-blue-200 text-blue-800"
          }`}
        >
          <div className="flex items-start gap-3">
            {statusBanner.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            )}
            <span className="font-medium leading-relaxed">{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-current opacity-60 hover:opacity-100 shrink-0"
            aria-label="Закрыть уведомление"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 1. AI Balance & Activity Status */}
      <section
        ref={balanceSectionRef}
        className="rounded-2xl border border-gray-200 bg-gradient-to-br from-slate-50 to-white p-6 space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-gray-400 block">
                Баланс ИИ-менеджера
              </span>
              <div className="flex items-baseline gap-3 flex-wrap">
                <span className="text-3xl font-black text-gray-900">
                  {aiBalanceRub.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽
                </span>
                <span className="text-xs font-semibold text-gray-500">
                  Всего токенов: {totalTokensUsed.toLocaleString("ru-RU")}
                </span>
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Тариф: {tariffs.inputRubPer1k} ₽ / 1K вх. токенов · {tariffs.outputRubPer1k} ₽ / 1K вых. токенов. Уведомление на email владельца при остатке &lt; 50 ₽ и 0 ₽.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowTopupPanel((v) => !v)}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-all flex items-center gap-2 shadow-sm"
            >
              <PlusCircle className="w-4 h-4" />
              {isSuperAdmin ? "Пополнить баланс" : "Запросить пополнение"}
            </button>

            <label className="inline-flex items-center gap-3 px-4 py-2.5 rounded-xl bg-white border border-gray-200 cursor-pointer select-none">
              <span className="text-xs font-bold text-gray-700">
                {isActive ? "Бот включен" : "Бот выключен"}
              </span>
              <div className="relative">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-300 rounded-full peer peer-checked:bg-blue-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
              </div>
            </label>
          </div>
        </div>

        {/* Inline Top-up Form */}
        {showTopupPanel && (
          <div className="pt-4 border-t border-gray-200 space-y-4 animate-in fade-in duration-200">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Сумма пополнения (₽)
                </label>
                <input
                  type="number"
                  min={100}
                  step={100}
                  value={topupAmount}
                  onChange={(e) => setTopupAmount(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {isSuperAdmin ? (
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    Комментарий к начислению (суперадмин)
                  </label>
                  <input
                    type="text"
                    value={topupNote}
                    onChange={(e) => setTopupNote(e.target.value)}
                    placeholder="Например: Оплата по счету №45 или стартовый бонус"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              ) : (
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-gray-700 mb-1.5">
                    Контакт для выставления счета (телефон, Telegram или email)
                  </label>
                  <input
                    type="text"
                    value={topupContact}
                    onChange={(e) => setTopupContact(e.target.value)}
                    placeholder="+7 (999) 123-45-67 или email"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTopupPanel(false)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-100"
              >
                Отмена
              </button>
              {isSuperAdmin ? (
                <button
                  type="button"
                  disabled={topupBusy}
                  onClick={handleAdminDirectTopup}
                  className="px-5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-2"
                >
                  <Wallet className="w-4 h-4" />
                  {topupBusy ? "Начисление..." : "Начислить на баланс сейчас"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={topupBusy}
                  onClick={handleTopupRequest}
                  className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-50 flex items-center gap-2"
                >
                  <Send className="w-4 h-4" />
                  {topupBusy ? "Отправка..." : "Отправить заявку на пополнение"}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* 2. Task 13: Interactive Collapsible 3-Minute VK Setup Guide */}
      <section className="rounded-2xl border border-blue-200 bg-blue-50/40 overflow-hidden">
        <button
          type="button"
          onClick={() => setGuideOpen((v) => !v)}
          className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-blue-50/80 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm sm:text-base font-bold text-gray-900">
                Пошаговая инструкция: как подключить группу ВК за 3 минуты
              </h4>
              <p className="text-xs text-gray-600">
                4 простых шага с прямыми ссылками в нужные разделы вашей группы ВКонтакте.
              </p>
            </div>
          </div>
          <span className="text-blue-700 shrink-0">
            {guideOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
          </span>
        </button>

        {guideOpen && (
          <div className="px-6 pb-6 pt-2 space-y-4 border-t border-blue-100 bg-white">
            {/* Quick Group ID hint if empty */}
            {!cleanGroupId ? (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
                <span>
                  Введите <strong>ID вашей группы ВК</strong> (только цифры, например из ссылки <code>vk.com/club224567890</code>), и все ссылки ниже станут кликабельными:
                </span>
                <input
                  type="text"
                  value={vkGroupId}
                  onChange={(e) => setVkGroupId(e.target.value.replace(/\D+/g, ""))}
                  placeholder="ID группы, напр. 224567890"
                  className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-mono text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 sm:w-52 shrink-0"
                />
              </div>
            ) : (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Прямые ссылки сформированы для вашего сообщества <strong>club{cleanGroupId}</strong> — просто кликайте по шагам!
                </span>
              </div>
            )}

            <ol className="space-y-3 text-xs sm:text-sm text-gray-700">
              {/* Step 1 */}
              <li className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-gray-900">
                    Шаг 1. Включите сообщения сообщества
                  </span>
                  {vkMessagesLink ? (
                    <a
                      href={vkMessagesLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                    >
                      Открыть раздел «Сообщения» в ВК
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-gray-400 font-medium">
                      Управление → Сообщения
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Переключите пункт «Сообщения сообщества» в положение <strong>Включены</strong> и нажмите «Сохранить».
                </p>
              </li>

              {/* Step 2 */}
              <li className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-gray-900">
                    Шаг 2. Создайте ключ доступа сообщества (Access Token)
                  </span>
                  {vkTokensLink ? (
                    <a
                      href={vkTokensLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                    >
                      Открыть «Ключи доступа» в ВК
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-gray-400 font-medium">
                      Управление → Работа с API → Ключи доступа
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  Нажмите «Создать ключ» и отметьте <strong>ТОЛЬКО два права</strong>:{" "}
                  <strong className="text-gray-900 underline decoration-blue-400">
                    «Доступ к сообщениям сообщества»
                  </strong>{" "}
                  и{" "}
                  <strong className="text-gray-900 underline decoration-blue-400">
                    «Доступ к управлению сообществом»
                  </strong>{" "}
                  (нужно, чтобы бот мог перехватывать комментарии под постами). Скопируйте созданный ключ и вставьте его в поле «Токен доступа сообщества» ниже.
                </p>
              </li>

              {/* Step 3 */}
              <li className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-gray-900">
                    Шаг 3. Настройте Callback API и подтвердите сервер
                  </span>
                  {vkApiLink ? (
                    <a
                      href={vkApiLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
                    >
                      Открыть «Callback API» в ВК
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : (
                    <span className="text-[11px] text-gray-400 font-medium">
                      Управление → Работа с API → Callback API
                    </span>
                  )}
                </div>
                <div className="text-xs text-gray-600 leading-relaxed space-y-1.5">
                  <p>
                    1) Выберите версию API: <strong className="text-gray-900">5.199</strong>.
                  </p>
                  <p>
                    2) Скопируйте в ВК значение из поля <em>«Строка, которую должен вернуть сервер»</em> → вставьте на нашем сайте в поле <strong>Confirmation Token</strong> ниже → нажмите синюю кнопку <strong>«Сохранить настройки ИИ-бота»</strong>.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <span>
                      3) Вставьте наш адрес сервера в поле <em>«Адрес»</em> в ВК и нажмите <strong>«Подтвердить»</strong>:
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyWebhook}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-blue-300 text-blue-700 font-mono text-[11px] font-bold hover:bg-blue-50"
                    >
                      {webhookUrl}
                      {copiedWebhook ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </li>

              {/* Step 4 */}
              <li className="p-4 rounded-xl bg-gray-50 border border-gray-200 space-y-2">
                <span className="font-bold text-gray-900 block">
                  Шаг 4. Вкладка «Типы событий» — поставьте ровно 3 галочки
                </span>
                <p className="text-xs text-gray-600">
                  В том же разделе Callback API перейдите на вкладку «Типы событий» и отметьте:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <div className="p-2.5 rounded-lg bg-white border border-gray-200 text-xs">
                    <div className="font-bold text-gray-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      Входящие сообщения
                    </div>
                    <span className="text-[11px] text-gray-500">Чтобы бот отвечал клиентам в личке</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-gray-200 text-xs">
                    <div className="font-bold text-gray-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      Исходящие сообщения
                    </div>
                    <span className="text-[11px] text-gray-500">Для автопаузы при ответе менеджера из Битрикс24</span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-white border border-gray-200 text-xs">
                    <div className="font-bold text-gray-900 flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      Комментарии на стене
                    </div>
                    <span className="text-[11px] text-gray-500">«Добавление комментариев» — расчет по фото поста в личку</span>
                  </div>
                </div>
              </li>
            </ol>
          </div>
        )}
      </section>

      {/* 3. VK Group Connection */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Link2 className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-gray-900">
              Подключение сообщества ВКонтакте (Callback API)
            </h4>
            <p className="text-xs text-gray-500">
              Скопируйте адрес вебхука в раздел «Управление → Работа с API → Callback API» вашей группы ВК.
            </p>
          </div>
        </div>

        {/* Webhook URL Copy Box */}
        <div className="p-4 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
          <label className="block text-xs font-bold text-blue-900">
            Адрес сервера (Webhook URL для ВКонтакте)
          </label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              readOnly
              value={webhookUrl}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-blue-200 bg-white text-sm font-mono text-gray-800 select-all"
            />
            <button
              type="button"
              onClick={handleCopyWebhook}
              className="px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 transition-all flex items-center justify-center gap-2 shrink-0"
            >
              {copiedWebhook ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copiedWebhook ? "Скопировано" : "Скопировать URL"}
            </button>
          </div>
          <p className="text-[11px] text-blue-800/80 leading-relaxed">
            Версия Callback API: <strong>5.199</strong> · Типы событий: <strong>message_new</strong>, <strong>message_reply</strong>, <strong>wall_reply_new</strong>.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              ID группы ВКонтакте (только цифры) *
            </label>
            <input
              type="text"
              value={vkGroupId}
              onChange={(e) => setVkGroupId(e.target.value.replace(/\D+/g, ""))}
              placeholder="Например: 224567890"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-gray-400" />
                Токен доступа сообщества (Access Token) *
              </label>
              {hasAccessToken && (
                <span className="text-[11px] font-semibold text-emerald-700">
                  Сохранен: {vkAccessTokenMasked}
                </span>
              )}
            </div>
            <input
              type="password"
              value={vkAccessToken}
              onChange={(e) => setVkAccessToken(e.target.value)}
              placeholder={
                hasAccessToken
                  ? "Оставьте пустым, чтобы сохранить текущий токен, или вставьте новый"
                  : "vk1.a...."
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-gray-400 mt-1">
              Необходимые права ключа: <strong>Доступ к сообщениям сообщества</strong> и <strong>Доступ к управлению сообществом</strong>.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              Строка подтверждения сервера (Confirmation Token) *
            </label>
            <input
              type="text"
              value={vkConfirmationToken}
              onChange={(e) => setVkConfirmationToken(e.target.value)}
              placeholder="Например: 8a1b2c3d"
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-gray-700">
                Секретный ключ Callback API (необязательно, рекомендуется)
              </label>
              {hasSecretKey && (
                <span className="text-[11px] font-semibold text-emerald-700">
                  Задан: {vkSecretKeyMasked}
                </span>
              )}
            </div>
            <input
              type="password"
              value={vkSecretKey}
              onChange={(e) => setVkSecretKey(e.target.value)}
              placeholder={
                hasSecretKey
                  ? "Оставьте пустым, чтобы не менять секретный ключ"
                  : "Произвольная секретная строка, совпадающая с полем «Секретный ключ» в ВК"
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={testingVk}
              onClick={handleTestVk}
              className="px-4 py-2.5 rounded-xl border border-gray-300 bg-gray-50 text-gray-700 text-xs font-bold hover:bg-gray-100 disabled:opacity-50 flex items-center gap-2"
            >
              <ShieldCheck className="w-4 h-4 text-blue-600" />
              {testingVk ? "Проверка..." : "Проверить подключение к ВК"}
            </button>
          </div>
        </div>
      </section>

      {/* 4. Calculation Parameters, Bitrix24, Follow-up & Lead Magnet */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-gray-900">
              Прайс, Битрикс24, автодожим и условия компании
            </h4>
            <p className="text-xs text-gray-500">
              ИИ-менеджер считает сразу в 3 комплектациях (Базовый / Оптима / Премиум) строго по вашим прайсам и создает черновик Проекта в Мебель План без дублей.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              Прайс-профиль по умолчанию для покупателей из ВК
            </label>
            <select
              value={defaultPriceProfile}
              onChange={(e) => setDefaultPriceProfile(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {availableProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              Метод расчета стоимости по умолчанию
            </label>
            <select
              value={defaultCalcMethod}
              onChange={(e) => setDefaultCalcMethod(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="auto">Автоматически (как в общих настройках компании)</option>
              <option value="area">По площади (за м²)</option>
              <option value="sheet">По листам (за лист)</option>
              <option value="coefficients">По коэффициентам</option>
            </select>
          </div>

          {/* Bitrix24 toggle */}
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-bold text-gray-800">
                  Интеграция с Битрикс24 (1 диалог = 1 сделка + переписка в таймлайн)
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                    bitrix24Connected
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-amber-100 text-amber-700"
                  }`}
                >
                  {bitrix24Connected ? "Битрикс24 подключен" : "Битрикс24 не настроен"}
                </span>
              </div>
              <p className="text-xs text-gray-500">
                Создает/обновляет Контакт и Сделку без дублей, записывает историю чата ВК в таймлайн сделки и автоматически ставит бота на паузу, когда менеджер берет сделку в работу.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={sendToBitrix24}
                onChange={(e) => setSendToBitrix24(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 rounded-full peer peer-checked:bg-blue-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
            </label>
          </div>

          {/* Task 11: Follow-up toggle */}
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-sm font-bold text-gray-800">
                  Автоматический дожим «молчунов» (через 2 ч и 24 ч)
                </span>
              </div>
              <p className="text-xs text-gray-500">
                Если клиент получил расчет, но не оставил телефон — бот мягко напомнит через 2 часа (09:00–21:00 МСК) и повторно через 24 часа строго в 10:00–20:00 МСК с предложением бесплатного замера. Не беспокоит диалоги на паузе.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={followUpEnabled}
                onChange={(e) => setFollowUpEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-gray-300 rounded-full peer peer-checked:bg-blue-600 after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:after:translate-x-full" />
            </label>
          </div>

          {/* Task 11: Lead Magnet */}
          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              Лид-магнит для клиентов (необязательно)
            </label>
            <textarea
              rows={2}
              value={leadMagnetText}
              onChange={(e) => setLeadMagnetText(e.target.value)}
              placeholder="Например: Бесплатный гайд «7 ошибок при заказе кухни» + каталог выполненных работ: https://vk.com/albums-..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-gray-400 mt-1">
              Бот предложит этот материал, если покупатель пока не готов оставить телефон, а также во втором сообщении автодожима.
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold text-gray-700 mb-1.5">
              Дополнительные условия компании для ИИ-менеджера (необязательно)
            </label>
            <textarea
              rows={3}
              value={customPromptNote}
              onChange={(e) => setCustomPromptNote(e.target.value)}
              placeholder="Например: Работаем в Казани и области. Замер бесплатный при заказе. Срок изготовления кухни от 21 рабочего дня. Предоплата 50%, возможна рассрочка."
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <p className="text-[11px] text-gray-400 mt-1">
              Передается в системный контекст агента при каждом диалоге вместе с ID вашей группы ВК.
            </p>
          </div>
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="px-6 py-3 rounded-xl bg-blue-600 text-white text-sm font-bold hover:bg-blue-700 shadow-lg shadow-blue-100 transition-all flex items-center gap-2 disabled:opacity-50 active:scale-95"
          >
            <Save className="w-4 h-4" />
            {saving ? "Сохранение..." : "Сохранить настройки ИИ-бота"}
          </button>
        </div>
      </section>

      {/* 5. Task 12: Built-in Sandbox Mini-Chat */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
              <FlaskConical className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-base font-bold text-gray-900">
                Песочница: протестировать бота прямо здесь
              </h4>
              <p className="text-xs text-gray-500">
                Работает по вашим реальным прайсам даже до подключения группы ВК. Тестовые расчеты не создают сделки в Битрикс24 и черновики проектов.
              </p>
            </div>
          </div>
          {sandboxMessages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setSandboxMessages([]);
                setSandboxError(null);
              }}
              className="px-3 py-1.5 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-100 flex items-center gap-1.5 self-start sm:self-center shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Очистить чат
            </button>
          )}
        </div>

        {/* Quick test prompts */}
        {sandboxMessages.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {[
              "Посчитайте прямую кухню 3 метра, высота 2400, фасады МДФ пленка",
              "Нужен шкаф-купе в прихожую 2400х2500х600, ЛДСП Egger",
              "Угловая кухня 3000 на 1800 с антресолями, фасады эмаль",
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                disabled={sandboxBusy}
                onClick={() => handleSendSandbox(sample)}
                className="px-3 py-1.5 rounded-xl bg-violet-50 border border-violet-200 text-violet-800 text-xs font-semibold hover:bg-violet-100 transition-colors flex items-center gap-1.5 text-left"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-violet-500" />
                {sample}
              </button>
            ))}
          </div>
        )}

        {/* Chat History Box */}
        <div
          ref={sandboxScrollRef}
          className="h-80 overflow-y-auto rounded-xl border border-gray-200 bg-slate-50/70 p-4 space-y-3"
        >
          {sandboxMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-gray-400 px-4 space-y-2">
              <Bot className="w-8 h-8 text-gray-300" />
              <p className="text-xs font-medium max-w-md">
                Напишите запрос как покупатель или прикрепите фото кухни/шкафа — ИИ-менеджер проанализирует запрос и посчитает смету в 3 комплектациях по вашим прайсам.
              </p>
            </div>
          ) : (
            sandboxMessages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === "user"
                      ? "bg-blue-600 text-white rounded-br-md"
                      : "bg-white border border-gray-200 text-gray-800 rounded-bl-md shadow-xs"
                  }`}
                >
                  {m.imageDataUrl && (
                    <img
                      src={m.imageDataUrl}
                      alt="Прикрепленное фото мебели"
                      className="max-h-44 rounded-lg mb-2 object-cover border border-white/20"
                    />
                  )}
                  <div>{m.content}</div>
                  {m.meta && (
                    <div className="mt-2 pt-1.5 border-t border-gray-100 text-[10px] text-gray-400 font-mono">
                      Токены: {m.meta.totalTokens.toLocaleString("ru-RU")} · Оценка стоимости ответа: ~{m.meta.estimatedCostRub.toFixed(2)} ₽
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {sandboxBusy && (
            <div className="flex justify-start">
              <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-md px-4 py-2.5 text-xs text-gray-500 flex items-center gap-2 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
                ИИ-менеджер изучает запрос и считает смету...
              </div>
            </div>
          )}
        </div>

        {sandboxError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{sandboxError}</span>
          </div>
        )}

        {/* Attached Image Preview */}
        {sandboxImage && (
          <div className="flex items-center gap-3 p-2.5 rounded-xl bg-violet-50 border border-violet-200">
            <img
              src={sandboxImage}
              alt="Предпросмотр"
              className="w-12 h-12 rounded-lg object-cover border border-violet-200 shrink-0"
            />
            <span className="text-xs font-semibold text-violet-900 flex-1">
              Фотография прикреплена и будет отправлена на анализ боту
            </span>
            <button
              type="button"
              onClick={() => setSandboxImage(null)}
              className="p-1.5 rounded-lg text-violet-700 hover:bg-violet-100"
              title="Убрать фото"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Input Row */}
        <div className="flex items-center gap-2">
          <input
            ref={sandboxFileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleSandboxImageSelect}
            className="hidden"
          />
          <button
            type="button"
            disabled={sandboxBusy}
            onClick={() => sandboxFileInputRef.current?.click()}
            className="p-2.5 rounded-xl border border-gray-300 bg-gray-50 text-gray-700 hover:bg-gray-100 disabled:opacity-50 shrink-0"
            title="Прикрепить фото кухни или шкафа (PNG/JPG/WEBP до 5 МБ)"
          >
            <ImagePlus className="w-5 h-5" />
          </button>
          <input
            type="text"
            value={sandboxInput}
            onChange={(e) => setSandboxInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSendSandbox();
              }
            }}
            placeholder="Напишите сообщение от лица покупателя (Enter — отправить)..."
            className="flex-1 px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
          <button
            type="button"
            disabled={sandboxBusy || (!sandboxInput.trim() && !sandboxImage)}
            onClick={() => handleSendSandbox()}
            className="px-4 py-2.5 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 disabled:opacity-50 flex items-center gap-1.5 shrink-0"
          >
            <Send className="w-4 h-4" />
            Отправить
          </button>
        </div>
      </section>

      {/* 6. Task 5: Active Dialogs & Smart Auto-Pause Management */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-base font-bold text-gray-900">
                Диалоги ВКонтакте и управление автопаузой
              </h4>
              <p className="text-xs text-gray-500">
                Бот автоматически замолкает, если в чат ответил живой менеджер (в ВК или через Битрикс24) или сделка перешла на следующую стадию. Здесь можно вернуть бота в любой диалог.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
            {dialogs.length > 0 && (
              <span className="text-xs font-semibold text-gray-500 mr-1">
                Всего: {dialogs.length} · На паузе: {pausedCount}
              </span>
            )}
            <button
              type="button"
              onClick={loadDialogs}
              className="px-3 py-2 rounded-xl border border-gray-200 text-xs font-bold text-gray-600 hover:bg-gray-100 flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${dialogsLoading ? "animate-spin" : ""}`} />
              Обновить
            </button>
          </div>
        </div>

        {dialogs.length === 0 ? (
          <div className="py-10 text-center text-gray-400 text-xs font-medium rounded-xl border border-dashed border-gray-200">
            Активных диалогов ВКонтакте пока нет. Как только покупатель напишет в подключенную группу, диалог появится здесь.
          </div>
        ) : (
          <div className="space-y-3">
            {dialogs.map((d) => {
              const busy = togglingPeerId === d.vkPeerId;
              return (
                <div
                  key={d.vkPeerId}
                  className={`p-4 rounded-xl border transition-colors flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                    d.isPaused
                      ? "bg-amber-50/40 border-amber-200"
                      : "bg-gray-50/60 border-gray-200"
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {d.vkDialogUrl ? (
                        <a
                          href={d.vkDialogUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-sm font-bold text-blue-600 hover:underline"
                        >
                          {d.clientName || `Покупатель ВК #${d.vkPeerId}`}
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ) : (
                        <span className="text-sm font-bold text-gray-900">
                          {d.clientName || `Покупатель ВК #${d.vkPeerId}`}
                        </span>
                      )}

                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          d.isPaused
                            ? "bg-amber-100 text-amber-800"
                            : "bg-emerald-100 text-emerald-700"
                        }`}
                      >
                        {d.isPaused ? "На паузе (менеджер)" : "Бот активен"}
                      </span>

                      {d.leadTemperature && (
                        <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-800 text-[11px] font-bold">
                          {d.leadTemperature}
                        </span>
                      )}
                    </div>

                    {d.isPaused && d.pausedReason && (
                      <p className="text-xs text-amber-800 font-medium">
                        Причина паузы: {d.pausedReason}
                      </p>
                    )}

                    {d.lastEstimateSummary && (
                      <p className="text-xs text-gray-700 font-medium truncate">
                        Расчет: {d.lastEstimateSummary}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500">
                      {d.clientPhone && (
                        <span className="inline-flex items-center gap-1 font-semibold text-gray-700">
                          <Phone className="w-3 h-3 text-emerald-600" />
                          {d.clientPhone}
                        </span>
                      )}
                      {d.activeBitrixDealId && (
                        <span className="inline-flex items-center gap-1">
                          <Briefcase className="w-3 h-3 text-blue-600" />
                          Сделка Б24 #{d.activeBitrixDealId}
                        </span>
                      )}
                      {d.activeProjectId && (
                        <span className="inline-flex items-center gap-1">
                          <FolderKanban className="w-3 h-3 text-indigo-600" />
                          Черновик проекта создан
                        </span>
                      )}
                      <span>Сообщений сегодня: {d.dailyReplyCount} / 20</span>
                      {d.followUpStage > 0 && <span>Дожим: касание {d.followUpStage}/2</span>}
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleToggleDialogPause(d)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 disabled:opacity-50 ${
                        d.isPaused
                          ? "bg-emerald-600 text-white hover:bg-emerald-700 shadow-xs"
                          : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-100"
                      }`}
                    >
                      {d.isPaused ? (
                        <>
                          <PlayCircle className="w-4 h-4" />
                          {busy ? "Обновление..." : "Снять паузу / Вернуть бота"}
                        </>
                      ) : (
                        <>
                          <PauseCircle className="w-4 h-4" />
                          {busy ? "Обновление..." : "Поставить на паузу"}
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 7. Monthly Token & Cost Usage Log */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-base font-bold text-gray-900">
                Расход токенов и списания за месяц
              </h4>
              <p className="text-xs text-gray-500">
                Детализация каждого ответа ИИ-менеджера в ВКонтакте по данным API usage.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-2 rounded-xl border border-gray-300 text-xs font-bold text-gray-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => loadUsage(selectedMonth)}
              className="p-2 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-100"
              title="Обновить журнал"
            >
              <RefreshCw className={`w-4 h-4 ${usageLoading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {/* Summary KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200">
            <span className="text-[11px] font-bold uppercase text-gray-400 block">
              Ответов за месяц
            </span>
            <span className="text-xl font-black text-gray-900">
              {usageSummary.totalRequests.toLocaleString("ru-RU")}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200">
            <span className="text-[11px] font-bold uppercase text-gray-400 block">
              Израсходовано токенов
            </span>
            <span className="text-xl font-black text-gray-900">
              {usageSummary.totalTokens.toLocaleString("ru-RU")}
            </span>
          </div>
          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200">
            <span className="text-[11px] font-bold uppercase text-gray-400 block">
              Списано с баланса
            </span>
            <span className="text-xl font-black text-emerald-700">
              {usageSummary.totalCostRub.toLocaleString("ru-RU", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}{" "}
              ₽
            </span>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-xl border border-gray-200">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-gray-50 text-gray-500 border-b border-gray-200">
                <th className="py-3 px-4 font-bold">Дата и время</th>
                <th className="py-3 px-4 font-bold">Диалог ВК</th>
                <th className="py-3 px-4 font-bold text-right">Вход. токены</th>
                <th className="py-3 px-4 font-bold text-right">Выход. токены</th>
                <th className="py-3 px-4 font-bold text-right">Всего</th>
                <th className="py-3 px-4 font-bold text-right">Списано ₽</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {usageLogs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-400 font-medium">
                    За выбранный месяц списаний пока не было.
                  </td>
                </tr>
              ) : (
                usageLogs.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50/70">
                    <td className="py-3 px-4 text-gray-700 whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString("ru-RU", {
                        day: "2-digit",
                        month: "2-digit",
                        year: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="py-3 px-4">
                      <a
                        href={`https://vk.com/gim${row.vkGroupId}?sel=${row.vkPeerId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-blue-600 hover:underline"
                      >
                        #{row.vkPeerId}
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-gray-600">
                      {row.promptTokens.toLocaleString("ru-RU")}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-gray-600">
                      {row.completionTokens.toLocaleString("ru-RU")}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-gray-900">
                      {row.totalTokens.toLocaleString("ru-RU")}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-emerald-700">
                      {row.costRub.toFixed(2)} ₽
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
