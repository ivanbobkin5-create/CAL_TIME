import React, { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Coins,
  Lightbulb,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Wrench,
  X,
  ZoomIn,
} from "lucide-react";
import { getEffectiveAuthToken } from "../../lib/authMemory";
import type {
  FeatureIdeaItem,
  FeatureIdeasSettings,
  FeatureIdeaStatus,
} from "../Ideas/FeatureIdeasView";

interface IdeasAdminTabProps {
  showToast: (text: string, type?: "success" | "error") => void;
  onIdeasCountChange?: (count: number) => void;
}

function getAdminAuthHeaders(): Record<string, string> {
  const token = getEffectiveAuthToken();
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

function formatDateRu(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const STATUS_LABEL: Record<FeatureIdeaStatus, { label: string; cls: string }> = {
  new: { label: "Голосование", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  in_progress: { label: "В разработке", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  implemented: { label: "Реализовано", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  declined: { label: "Отклонено", cls: "bg-rose-50 text-rose-800 border-rose-200" },
};

export const IdeasAdminTab: React.FC<IdeasAdminTabProps> = ({
  showToast,
  onIdeasCountChange,
}) => {
  const [ideas, setIdeas] = useState<FeatureIdeaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<FeatureIdeasSettings>({
    autoRewardOnImplement: true,
    rewardAmountRub: 500,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  const [statusFilter, setStatusFilter] = useState<"all" | FeatureIdeaStatus>("all");
  const [sortBy, setSortBy] = useState<"popular" | "newest">("popular");
  const [searchQuery, setSearchQuery] = useState("");

  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FeatureIdeaItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [ideasRes, settingsRes] = await Promise.all([
        fetch("/api/ideas", { headers: getAdminAuthHeaders(), cache: "no-store" }),
        fetch("/api/admin/ideas/settings", { headers: getAdminAuthHeaders(), cache: "no-store" }),
      ]);
      const ideasJson = await ideasRes.json();
      if (ideasRes.ok && Array.isArray(ideasJson.ideas)) {
        setIdeas(ideasJson.ideas);
        onIdeasCountChange?.(ideasJson.ideas.length);
        const drafts: Record<string, string> = {};
        for (const item of ideasJson.ideas) {
          drafts[item.id] = item.adminComment || "";
        }
        setCommentDrafts(drafts);
      }
      const settingsJson = await settingsRes.json();
      if (settingsRes.ok && settingsJson.settings) {
        setSettings(settingsJson.settings);
      }
    } catch (e: any) {
      showToast(e?.message || "Ошибка загрузки идей", "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/admin/ideas/settings", {
        method: "PATCH",
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          autoRewardOnImplement: settings.autoRewardOnImplement,
          rewardAmountRub: Number(settings.rewardAmountRub || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Не удалось сохранить настройки");
      if (data.settings) setSettings(data.settings);
      showToast("Настройки вознаграждения за идеи сохранены", "success");
    } catch (err: any) {
      showToast(err?.message || "Ошибка сохранения настроек", "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const handleChangeStatus = async (idea: FeatureIdeaItem, nextStatus: FeatureIdeaStatus) => {
    setUpdatingId(idea.id);
    try {
      const res = await fetch(`/api/admin/ideas/${encodeURIComponent(idea.id)}/status`, {
        method: "PATCH",
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          status: nextStatus,
          adminComment: commentDrafts[idea.id] ?? idea.adminComment ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Не удалось обновить статус");
      if (Array.isArray(data.ideas)) {
        setIdeas(data.ideas);
        onIdeasCountChange?.(data.ideas.length);
      }

      if (data.creditedReward) {
        showToast(
          `Статус «Реализовано» установлен! Компании «${data.creditedReward.companyName}» начислено +${data.creditedReward.amountRub.toLocaleString("ru-RU")} ₽ на ИИ-баланс.`,
          "success",
        );
      } else if (data.rewardWarning) {
        showToast(data.rewardWarning, "error");
      } else {
        showToast(`Статус изменён на «${STATUS_LABEL[nextStatus].label}»`, "success");
      }
    } catch (err: any) {
      showToast(err?.message || "Ошибка обновления статуса", "error");
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDeleteIdea = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/ideas/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
        headers: getAdminAuthHeaders(),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Не удалось удалить идею");
      if (Array.isArray(data.ideas)) {
        setIdeas(data.ideas);
        onIdeasCountChange?.(data.ideas.length);
      }
      setDeleteTarget(null);
      showToast("Идея удалена", "success");
    } catch (err: any) {
      showToast(err?.message || "Ошибка удаления", "error");
    } finally {
      setDeleting(false);
    }
  };

  const filteredIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ideas.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.authorName.toLowerCase().includes(q) ||
        item.companyName.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === "popular") {
        if (b.score !== a.score) return b.score - a.score;
        if (b.votesUp !== a.votesUp) return b.votesUp - a.votesUp;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [ideas, statusFilter, sortBy, searchQuery]);

  const counts = useMemo(
    () => ({
      all: ideas.length,
      new: ideas.filter((i) => i.status === "new").length,
      in_progress: ideas.filter((i) => i.status === "in_progress").length,
      implemented: ideas.filter((i) => i.status === "implemented").length,
      declined: ideas.filter((i) => i.status === "declined").length,
    }),
    [ideas],
  );

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-200">
      <form
        onSubmit={handleSaveSettings}
        className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Награждение за реализованные идеи (баланс ИИ-бота)
              </h2>
              <p className="text-xs text-slate-500">
                При переводе идеи в статус «Реализовано» компании, в которой зарегистрирован автор, автоматически начисляется указанная сумма.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Обновить</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end pt-1">
          <div className="md:col-span-6">
            <label className="flex items-center gap-3 p-3 rounded-xl border border-slate-200 bg-slate-50/70 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.autoRewardOnImplement}
                onChange={(e) =>
                  setSettings((prev) => ({
                    ...prev,
                    autoRewardOnImplement: e.target.checked,
                  }))
                }
                className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
              />
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Автоматически начислять бонус при статусе «Реализовано»
                </div>
                <div className="text-[11px] text-slate-500">
                  Начисление срабатывает один раз для каждой идеи, если у автора указана компания
                </div>
              </div>
            </label>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Сумма начисления компании (₽)
            </label>
            <input
              type="number"
              min={0}
              max={1000000}
              step={50}
              value={settings.rewardAmountRub}
              onChange={(e) =>
                setSettings((prev) => ({
                  ...prev,
                  rewardAmountRub: Number(e.target.value || 0),
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={savingSettings}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{savingSettings ? "Сохранение..." : "Сохранить настройки"}</span>
            </button>
          </div>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: `Все (${counts.all})` },
              { id: "new", label: `Голосование (${counts.new})` },
              { id: "in_progress", label: `В разработке (${counts.in_progress})` },
              { id: "implemented", label: `Реализовано (${counts.implemented})` },
              { id: "declined", label: `Отклонено (${counts.declined})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === f.id
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по названию, компании, автору..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setSortBy("popular")}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                sortBy === "popular" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
              }`}
            >
              Популярные
            </button>
            <button
              type="button"
              onClick={() => setSortBy("newest")}
              className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                sortBy === "newest" ? "bg-white text-slate-900 shadow-2xs" : "text-slate-600"
              }`}
            >
              Новые
            </button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filteredIdeas.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <Lightbulb className="w-9 h-9 text-slate-300 mx-auto" />
          <div className="text-sm font-bold text-slate-800">Идей не найдено</div>
          <p className="text-xs text-slate-500">
            Измените фильтр или дождитесь новых предложений от пользователей.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredIdeas.map((idea) => {
            const st = STATUS_LABEL[idea.status] || STATUS_LABEL.new;
            const busy = updatingId === idea.id;

            return (
              <div
                key={idea.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-lg border text-xs font-semibold ${st.cls}`}
                      >
                        {st.label}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {formatDateRu(idea.createdAt)}
                      </span>
                      <span className="text-slate-300">·</span>
                      <span className="text-xs font-semibold text-slate-800">{idea.authorName}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-xs text-blue-700 font-medium">
                        {idea.companyName || "Без компании"}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{idea.title}</h3>
                    <p className="text-sm text-slate-700 whitespace-pre-line">{idea.description}</p>
                  </div>

                  <div className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 shrink-0 tabular-nums text-xs">
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                      <ThumbsUp className="w-3.5 h-3.5" />
                      {idea.votesUp}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                      <ThumbsDown className="w-3.5 h-3.5" />
                      {idea.votesDown}
                    </span>
                    <span className="font-bold text-slate-900 border-l border-slate-200 pl-2.5">
                      {idea.score > 0 ? `+${idea.score}` : idea.score}
                    </span>
                  </div>
                </div>

                {idea.screenshots.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {idea.screenshots.map((src, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setLightboxUrl(src)}
                        className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 cursor-pointer"
                      >
                        <img
                          src={src}
                          alt={`Скрин ${idx + 1}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                          <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-100" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {idea.rewardCreditedAt && Number(idea.rewardAmountRub || 0) > 0 && (
                  <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>
                      Награда начислена: <strong>+{Number(idea.rewardAmountRub).toLocaleString("ru-RU")} ₽</strong>{" "}
                      на ИИ-баланс компании «{idea.rewardCompanyName || idea.companyName}» ({formatDateRu(idea.rewardCreditedAt)})
                    </span>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 flex flex-col lg:flex-row lg:items-center gap-3">
                  <input
                    type="text"
                    value={commentDrafts[idea.id] ?? ""}
                    onChange={(e) =>
                      setCommentDrafts((prev) => ({ ...prev, [idea.id]: e.target.value }))
                    }
                    placeholder="Комментарий суперадминистратора для пользователей (необязательно)"
                    className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleChangeStatus(idea, "new")}
                      className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        idea.status === "new"
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100"
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span>Голосование</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleChangeStatus(idea, "in_progress")}
                      className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        idea.status === "in_progress"
                          ? "bg-amber-600 text-white border-amber-600"
                          : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                      }`}
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>В разработке</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleChangeStatus(idea, "implemented")}
                      className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        idea.status === "implemented"
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                      }`}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        Реализовано
                        {settings.autoRewardOnImplement &&
                        settings.rewardAmountRub > 0 &&
                        !idea.rewardCreditedAt
                          ? ` (+${settings.rewardAmountRub} ₽)`
                          : ""}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleChangeStatus(idea, "declined")}
                      className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                        idea.status === "declined"
                          ? "bg-rose-600 text-white border-rose-600"
                          : "bg-white text-rose-700 border-rose-200 hover:bg-rose-50"
                      }`}
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Отклонить</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setDeleteTarget(idea)}
                      className="p-2 rounded-xl border border-slate-200 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 cursor-pointer"
                      title="Удалить идею"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {deleteTarget && (
        <div
          className="fixed inset-0 z-[130] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !deleting && setDeleteTarget(null)}
        >
          <div
            className="bg-white w-full max-w-md rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-slate-900">Удалить предложение?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Идея «<strong>{deleteTarget.title}</strong>» будет безвозвратно удалена из общего банка.
            </p>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDeleteIdea}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
              >
                {deleting ? "Удаление..." : "Удалить"}
              </button>
            </div>
          </div>
        </div>
      )}

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[140] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxUrl}
            alt="Скриншот идеи"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[90vh] rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
};
