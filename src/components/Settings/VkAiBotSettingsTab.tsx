import React, { useState, useEffect, useCallback } from "react";
import {
  Bot,
  Copy,
  Check,
  Wallet,
  RefreshCw,
  Save,
  ShieldCheck,
  AlertCircle,
  CheckCircle2,
  Link2,
  Sliders,
  BarChart3,
  PlusCircle,
  Send,
  KeyRound,
  ExternalLink,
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
  const [saving, setSaving] = useState(false);
  const [testingVk, setTestingVk] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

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

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const qs = effectiveCompanyId ? `?companyId=${encodeURIComponent(effectiveCompanyId)}` : "";
      const res = await fetch(`/api/vk-bot/config${qs}`, {
        headers: getAuthHeaders(),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatusBanner({ type: "error", text: data.error || "Не удалось загрузить настройки ИИ-бота." });
        return;
      }

      setIsSuperAdmin(Boolean(data.isSuperAdmin));
      if (data.webhookUrl) setWebhookUrl(data.webhookUrl);
      setBitrix24Connected(Boolean(data.bitrix24Connected));
      if (data.tariffs) setTariffs(data.tariffs);
      if (Array.isArray(data.availablePriceProfiles) && data.availablePriceProfiles.length > 0) {
        setAvailableProfiles(data.availablePriceProfiles);
      }

      const cfg = data.config || {};
      setVkGroupId(cfg.vkGroupId || "");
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
      setCustomPromptNote(cfg.customPromptNote || "");
      setAiBalanceRub(Number(cfg.aiBalanceRub ?? 0));
      setTotalTokensUsed(Number(cfg.totalTokensUsed ?? 0));
    } catch (e: any) {
      setStatusBanner({ type: "error", text: e?.message || "Ошибка сети при загрузке настроек." });
    } finally {
      setLoading(false);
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
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setUsageLogs(Array.isArray(data.logs) ? data.logs : []);
          setUsageSummary(
            data.summary || { totalRequests: 0, totalTokens: 0, totalCostRub: 0 },
          );
        }
      } catch (_) {
        // Keep previous state on transient network error
      } finally {
        setUsageLoading(false);
      }
    },
    [effectiveCompanyId],
  );

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    loadUsage(selectedMonth);
  }, [selectedMonth, loadUsage]);

  const handleCopyWebhook = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    } catch {
      notify("info", "URL вебхука", webhookUrl);
    }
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

  const botStatusLabel = !isActive
    ? "Приостановлен"
    : aiBalanceRub <= 0
      ? "Остановлен (баланс 0 ₽)"
      : "Активен и отвечает клиентам";

  const botStatusColor = !isActive
    ? "bg-gray-100 text-gray-600 border-gray-200"
    : aiBalanceRub <= 0
      ? "bg-amber-50 text-amber-700 border-amber-200"
      : "bg-emerald-50 text-emerald-700 border-emerald-200";

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-gray-500 gap-3">
        <div className="w-5 h-5 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <span className="text-sm font-medium">Загрузка настроек ИИ-менеджера ВКонтакте...</span>
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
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
              Принимает сообщения и фото в группе ВК, уточняет размеры и считает точную смету по вашим прайсам.
            </p>
          </div>
        </div>
        <div className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold self-start sm:self-center ${botStatusColor}`}>
          {botStatusLabel}
        </div>
      </div>

      {/* Feedback Banner */}
      {statusBanner && (
        <div
          className={`p-4 rounded-2xl border flex items-start gap-3 text-sm ${
            statusBanner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : statusBanner.type === "error"
                ? "bg-red-50 border-red-200 text-red-800"
                : "bg-blue-50 border-blue-200 text-blue-800"
          }`}
        >
          {statusBanner.type === "success" ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <span className="font-medium leading-relaxed">{statusBanner.text}</span>
        </div>
      )}

      {/* 1. AI Balance & Activity Status */}
      <section className="rounded-2xl border border-gray-200 bg-gradient-to-br from-slate-50 to-white p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-gray-400 block">
                Баланс ИИ-менеджера
              </span>
              <div className="flex items-baseline gap-3">
                <span className="text-3xl font-black text-gray-900">
                  {aiBalanceRub.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₽
                </span>
                <span className="text-xs font-semibold text-gray-500">
                  Всего токенов: {totalTokensUsed.toLocaleString("ru-RU")}
                </span>
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Тариф: {tariffs.inputRubPer1k} ₽ / 1K вх. токенов · {tariffs.outputRubPer1k} ₽ / 1K вых. токенов. При балансе 0 ₽ бот автоматически останавливается.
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

      {/* 2. VK Group Connection */}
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
            В настройках Callback API ВКонтакте выберите версию API <strong>5.199</strong>, вставьте строку подтверждения ниже и включите тип события <strong>«Входящее сообщение (message_new)»</strong>.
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
              Создайте ключ в «Управление → Работа с API → Ключи доступа» с правами на сообщения сообщества и фотографии.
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

      {/* 3. Calculation Parameters & Bitrix24 */}
      <section className="rounded-2xl border border-gray-200 bg-white p-6 space-y-5">
        <div className="flex items-center gap-3 border-b border-gray-100 pb-4">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <Sliders className="w-5 h-5" />
          </div>
          <div>
            <h4 className="text-base font-bold text-gray-900">
              Прайс, метод расчета и интеграция с Битрикс24
            </h4>
            <p className="text-xs text-gray-500">
              ИИ-менеджер использует исключительно прайс-листы и формулы вашей компании без раскрытия закупочных цен.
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

          <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-gray-800">
                  Отправлять лиды и сметы в Битрикс24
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
                После расчета мебели бот создаст Контакт и Сделку в вашем Битрикс24 с подробной сметой и прямой ссылкой на диалог ВКонтакте.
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

      {/* 4. Monthly Token & Cost Usage Log */}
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
