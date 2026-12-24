import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ImagePlus,
  Lightbulb,
  Plus,
  Search,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Trophy,
  Users,
  Wrench,
  X,
  ZoomIn,
} from "lucide-react";
import { getEffectiveAuthToken } from "../../lib/authMemory";

export type FeatureIdeaStatus = "new" | "in_progress" | "implemented" | "declined";

export interface FeatureIdeaItem {
  id: string;
  title: string;
  description: string;
  screenshots: string[];
  authorUid: string;
  authorName: string;
  authorPhoto?: string;
  companyId: string;
  companyName: string;
  status: FeatureIdeaStatus;
  adminComment?: string;
  rewardAmountRub?: number | null;
  rewardCreditedAt?: string | null;
  rewardCompanyName?: string | null;
  createdAt: string;
  updatedAt: string;
  votesUp: number;
  votesDown: number;
  score: number;
  myVote: "up" | "down" | null;
}

export interface LeaderboardEntry {
  rank: number;
  uid: string;
  name: string;
  photoUrl: string;
  companyId: string;
  companyName: string;
  ideasCount: number;
  implementedCount: number;
  votesUpFromOthers: number;
  votesDownFromOthers: number;
  score: number;
  totalRewardRub: number;
  isCurrentUser?: boolean;
}

export interface FeatureIdeasSettings {
  autoRewardOnImplement: boolean;
  rewardAmountRub: number;
}

interface FeatureIdeasViewProps {
  userData: any;
  companyData: any;
  b24AuthToken?: string | null;
  showAlert?: (title: string, message: string) => void;
}

function getAuthHeaders(explicitToken?: string | null): Record<string, string> {
  const token = getEffectiveAuthToken(explicitToken);
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  return headers;
}

function compressIdeaImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.onload = () => {
      const rawUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => reject(new Error("Файл не является корректным изображением"));
      img.onload = () => {
        const maxDim = 1280;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const webp = canvas.toDataURL("image/webp", 0.82);
        resolve(webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

function formatDateRu(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const AvatarWithFallback: React.FC<{
  photoUrl?: string;
  name: string;
  sizeClass?: string;
}> = ({ photoUrl, name, sizeClass = "w-11 h-11" }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const initials = useMemo(() => {
    const parts = String(name || "П").trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return (parts[0]?.[0] || "П").toUpperCase();
  }, [name]);

  if (photoUrl && !imgFailed) {
    return (
      <img
        src={photoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-xl object-cover border border-slate-200 shrink-0 bg-slate-100`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-xl bg-slate-100 border border-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center shrink-0 select-none`}
      aria-label={name}
    >
      {initials}
    </div>
  );
};

const STATUS_META: Record<
  FeatureIdeaStatus,
  { label: string; textClass: string; bgClass: string; borderClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  new: {
    label: "Голосование",
    textClass: "text-blue-700",
    bgClass: "bg-blue-50",
    borderClass: "border-blue-200",
    icon: ThumbsUp,
  },
  in_progress: {
    label: "В разработке",
    textClass: "text-amber-800",
    bgClass: "bg-amber-50",
    borderClass: "border-amber-200",
    icon: Wrench,
  },
  implemented: {
    label: "Реализовано",
    textClass: "text-emerald-800",
    bgClass: "bg-emerald-50",
    borderClass: "border-emerald-200",
    icon: CheckCircle2,
  },
  declined: {
    label: "Отклонено",
    textClass: "text-rose-800",
    bgClass: "bg-rose-50",
    borderClass: "border-rose-200",
    icon: X,
  },
};

export const FeatureIdeasView: React.FC<FeatureIdeasViewProps> = ({
  userData,
  companyData,
  b24AuthToken,
  showAlert,
}) => {
  const [ideas, setIdeas] = useState<FeatureIdeaItem[]>([]);
  const [top3, setTop3] = useState<LeaderboardEntry[]>([]);
  const [top100, setTop100] = useState<LeaderboardEntry[]>([]);
  const [totalAuthors, setTotalAuthors] = useState(0);
  const [myRankEntry, setMyRankEntry] = useState<LeaderboardEntry | null>(null);
  const [settings, setSettings] = useState<FeatureIdeasSettings>({
    autoRewardOnImplement: true,
    rewardAmountRub: 500,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [sortBy, setSortBy] = useState<"popular" | "newest">("popular");
  const [statusFilter, setStatusFilter] = useState<"all" | FeatureIdeaStatus | "mine">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [votingId, setVotingId] = useState<string | null>(null);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isTop100Open, setIsTop100Open] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [screenshots, setScreenshots] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const myRowRef = useRef<HTMLTableRowElement | null>(null);

  const currentUid = String(userData?.uid || "");

  const applyPayload = (data: any) => {
    if (Array.isArray(data?.ideas)) setIdeas(data.ideas);
    if (Array.isArray(data?.top3)) setTop3(data.top3);
    if (Array.isArray(data?.top100)) setTop100(data.top100);
    if (typeof data?.totalAuthors === "number") setTotalAuthors(data.totalAuthors);
    if (data?.myRankEntry !== undefined) setMyRankEntry(data.myRankEntry || null);
    if (data?.settings) setSettings(data.settings);
  };

  const loadIdeas = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/ideas", {
        headers: getAuthHeaders(b24AuthToken),
        cache: "no-store",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Не удалось загрузить идеи");
      applyPayload(data);
    } catch (e: any) {
      setError(e?.message || "Ошибка загрузки раздела «Предложения и идеи»");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIdeas();
  }, [currentUid]);

  const handleAttachScreenshots = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;
    setFormError(null);

    const remaining = Math.max(0, 4 - screenshots.length);
    const selected = files.slice(0, remaining);
    try {
      const encoded = await Promise.all(selected.map((f) => compressIdeaImage(f)));
      setScreenshots((prev) => [...prev, ...encoded].slice(0, 4));
    } catch (err: any) {
      setFormError(err?.message || "Не удалось обработать изображение");
    }
  };

  const handleCreateIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (title.trim().length < 3) {
      setFormError("Укажите понятный заголовок (минимум 3 символа).");
      return;
    }
    if (description.trim().length < 5) {
      setFormError("Подробно опишите ваше предложение (минимум 5 символов).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/ideas", {
        method: "POST",
        headers: getAuthHeaders(b24AuthToken),
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          screenshots,
          authorName: userData?.displayName || userData?.name || "",
          authorPhoto: userData?.photoURL || userData?.avatarUrl || userData?.photo || "",
          companyId: companyData?.id || userData?.companyId || "",
          companyName: companyData?.name || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Не удалось опубликовать идею");
      applyPayload(data);
      setTitle("");
      setDescription("");
      setScreenshots([]);
      setIsCreateOpen(false);
      showAlert?.("Идея добавлена", "Ваше предложение опубликовано в общий банк идей.");
    } catch (err: any) {
      setFormError(err?.message || "Ошибка при сохранении идеи");
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (idea: FeatureIdeaItem, dir: "up" | "down") => {
    if (!currentUid) {
      showAlert?.("Требуется вход", "Войдите в аккаунт, чтобы голосовать за идеи.");
      return;
    }
    if (idea.authorUid === currentUid) {
      showAlert?.("Голосование", "Нельзя голосовать за собственную идею.");
      return;
    }
    setVotingId(idea.id);
    try {
      const res = await fetch(`/api/ideas/${encodeURIComponent(idea.id)}/vote`, {
        method: "POST",
        headers: getAuthHeaders(b24AuthToken),
        body: JSON.stringify({ vote: dir }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Не удалось учесть голос");
      applyPayload(data);
    } catch (err: any) {
      showAlert?.("Ошибка", err?.message || "Не удалось обновить голос");
    } finally {
      setVotingId(null);
    }
  };

  const filteredIdeas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ideas.filter((item) => {
      if (statusFilter === "mine") {
        if (!currentUid || item.authorUid !== currentUid) return false;
      } else if (statusFilter !== "all") {
        if (item.status !== statusFilter) return false;
      }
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
  }, [ideas, statusFilter, sortBy, searchQuery, currentUid]);

  const scrollToMyRow = () => {
    myRowRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="w-full p-4 sm:p-6 lg:p-8 max-w-[1280px] mx-auto space-y-6 pb-20">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
              <Lightbulb className="w-5 h-5" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Предложения и идеи
            </h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Делитесь идеями по улучшению Мебель План, прикрепляйте скриншоты и голосуйте за лучшие предложения сообщества.
          </p>
          {settings.autoRewardOnImplement && settings.rewardAmountRub > 0 && (
            <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5 pt-0.5">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                За каждую реализованную идею компании автора автоматически начисляется{" "}
                <span className="font-bold tabular-nums">+{settings.rewardAmountRub.toLocaleString("ru-RU")} ₽</span> на баланс ИИ-бота
              </span>
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Предложить идею</span>
        </button>
      </div>

      {/* TOP-3 Leaderboard */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Trophy className="w-5 h-5 text-amber-500 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">ТОП-3 активных авторов</h2>
          </div>
          <div className="text-xs text-slate-500 tabular-nums">
            Всего идей в банке: <span className="font-semibold text-slate-800">{ideas.length}</span>
            <span className="mx-1.5">·</span>
            Авторов в рейтинге: <span className="font-semibold text-slate-800">{totalAuthors}</span>
          </div>
        </div>

        {loading && top3.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-24 rounded-xl bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : top3.length === 0 ? (
          <div className="py-6 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
            Пока нет авторов в рейтинге — предложите первую идею и займите 1-е место!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {top3.map((author) => {
              const rankStyle =
                author.rank === 1
                  ? "bg-amber-500 text-white"
                  : author.rank === 2
                    ? "bg-slate-600 text-white"
                    : "bg-orange-700 text-white";
              return (
                <div
                  key={author.uid}
                  className={`p-4 rounded-xl border transition-colors flex items-center gap-3.5 ${
                    author.isCurrentUser
                      ? "bg-blue-50/70 border-blue-300"
                      : "bg-slate-50/70 border-slate-200"
                  }`}
                >
                  <div className="relative shrink-0">
                    <AvatarWithFallback photoUrl={author.photoUrl} name={author.name} sizeClass="w-12 h-12" />
                    <span
                      className={`absolute -top-1.5 -left-1.5 w-5 h-5 rounded-md text-[11px] font-bold flex items-center justify-center tabular-nums shadow-xs ${rankStyle}`}
                    >
                      {author.rank}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-sm font-bold text-slate-900 truncate">{author.name}</span>
                      {author.isCurrentUser && (
                        <span className="text-[11px] font-semibold text-blue-700 shrink-0">(Вы)</span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {author.companyName || "Без компании"}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-600 mt-1.5 tabular-nums">
                      <span>
                        Идей: <strong className="text-slate-900">{author.ideasCount}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Голосов ЗА: <strong className="text-emerald-700">{author.votesUpFromOthers}</strong>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
          <div className="text-xs text-slate-600 tabular-nums">
            {myRankEntry ? (
              <>
                Ваша позиция в рейтинге:{" "}
                <strong className="text-slate-900">#{myRankEntry.rank}</strong>
                <span className="mx-1.5 text-slate-300">·</span>
                Идей: <strong className="text-slate-900">{myRankEntry.ideasCount}</strong>
                <span className="mx-1.5 text-slate-300">·</span>
                Голосов от других: <strong className="text-emerald-700">{myRankEntry.votesUpFromOthers}</strong>
              </>
            ) : (
              "Голосуйте и предлагайте идеи, чтобы попасть в ТОП авторов"
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsTop100Open(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 self-end sm:self-auto"
          >
            <Users className="w-4 h-4 text-blue-600" />
            <span>Общий список (ТОП-100)</span>
          </button>
        </div>
      </section>

      {/* Filters & Sort */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: `Все (${ideas.length})` },
              { id: "new", label: "Голосование" },
              { id: "in_progress", label: "В разработке" },
              { id: "implemented", label: "Реализовано" },
              { id: "mine", label: "Мои идеи" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.id
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <div className="relative flex-1 sm:w-60">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск по идеям, авторам..."
              className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setSortBy("popular")}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                sortBy === "popular"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Популярные
            </button>
            <button
              type="button"
              onClick={() => setSortBy("newest")}
              className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                sortBy === "newest"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Новые
            </button>
          </div>
        </div>
      </div>

      {/* Ideas Feed */}
      {error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-6 text-center space-y-3">
          <p className="text-sm font-medium text-rose-800">{error}</p>
          <button
            type="button"
            onClick={loadIdeas}
            className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
          >
            Повторить попытку
          </button>
        </div>
      ) : loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 rounded-2xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : filteredIdeas.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <Lightbulb className="w-10 h-10 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <h3 className="text-base font-bold text-slate-900">Идей по выбранному фильтру пока нет</h3>
            <p className="text-xs text-slate-500">
              Предложите улучшение — за реализованные идеи начисляются бонусы на баланс ИИ-бота вашей компании.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Создать предложение</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredIdeas.map((idea) => {
            const st = STATUS_META[idea.status] || STATUS_META.new;
            const StatusIcon = st.icon;
            const isOwn = Boolean(currentUid && idea.authorUid === currentUid);
            const busy = votingId === idea.id;

            return (
              <article
                key={idea.id}
                className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 transition-colors hover:border-slate-300"
              >
                <div className="flex flex-col sm:flex-row gap-4">
                  <div className="flex sm:flex-col items-center justify-between sm:justify-start gap-2 sm:w-24 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-100 pb-3 sm:pb-0 sm:pr-4">
                    <div className="flex sm:flex-col items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy || isOwn}
                        onClick={() => handleVote(idea, "up")}
                        title={isOwn ? "Нельзя голосовать за собственную идею" : "Проголосовать ЗА"}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors tabular-nums ${
                          isOwn
                            ? "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed"
                            : idea.myVote === "up"
                              ? "border-emerald-600 bg-emerald-600 text-white cursor-pointer"
                              : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700 cursor-pointer"
                        }`}
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                        <span>{idea.votesUp}</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy || isOwn}
                        onClick={() => handleVote(idea, "down")}
                        title={isOwn ? "Нельзя голосовать за собственную идею" : "Проголосовать ПРОТИВ"}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors tabular-nums ${
                          isOwn
                            ? "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed"
                            : idea.myVote === "down"
                              ? "border-rose-600 bg-rose-600 text-white cursor-pointer"
                              : "border-slate-200 bg-white text-slate-700 hover:border-rose-400 hover:text-rose-700 cursor-pointer"
                        }`}
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                        <span>{idea.votesDown}</span>
                      </button>
                    </div>

                    <div className="text-center">
                      <div
                        className={`text-sm font-bold tabular-nums ${
                          idea.score > 0
                            ? "text-emerald-700"
                            : idea.score < 0
                              ? "text-rose-700"
                              : "text-slate-500"
                        }`}
                      >
                        {idea.score > 0 ? `+${idea.score}` : idea.score}
                      </div>
                      <div className="text-[11px] text-slate-400">рейтинг</div>
                    </div>
                  </div>

                  <div className="flex-1 min-w-0 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900 leading-snug">{idea.title}</h3>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold shrink-0 ${st.bgClass} ${st.textClass} ${st.borderClass}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>{st.label}</span>
                      </span>
                    </div>

                    <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                      {idea.description}
                    </p>

                    {idea.screenshots.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
                        {idea.screenshots.map((src, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setLightboxUrl(src)}
                            className="group relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 cursor-pointer"
                          >
                            <img
                              src={src}
                              alt={`Скриншот ${idx + 1} к идее ${idea.title}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                            />
                            <div className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center">
                              <ZoomIn className="w-5 h-5 text-white opacity-0 group-hover:opacity-100 transition-opacity" />
                            </div>
                          </button>
                        ))}
                      </div>
                    )}

                    {idea.rewardCreditedAt && Number(idea.rewardAmountRub || 0) > 0 && (
                      <div className="text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>
                          Компании «{idea.rewardCompanyName || idea.companyName}» начислено{" "}
                          <strong className="tabular-nums">+{Number(idea.rewardAmountRub).toLocaleString("ru-RU")} ₽</strong>{" "}
                          на баланс ИИ-бота
                        </span>
                      </div>
                    )}

                    {idea.adminComment && (
                      <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                        <span className="font-semibold text-slate-900">Комментарий команды: </span>
                        <span>{idea.adminComment}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-slate-500">
                      <AvatarWithFallback
                        photoUrl={idea.authorPhoto}
                        name={idea.authorName}
                        sizeClass="w-6 h-6"
                      />
                      <span className="font-semibold text-slate-800">
                        {idea.authorName}
                        {isOwn ? " (Вы)" : ""}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{idea.companyName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatDateRu(idea.createdAt)}</span>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Create Idea Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !submitting && setIsCreateOpen(false)}
        >
          <div
            className="bg-white w-full max-w-xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Новое предложение или идея</h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setIsCreateOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateIdea} className="p-6 space-y-4 overflow-y-auto">
              {formError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Краткий заголовок *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={140}
                  placeholder="Например: Автоматический расчёт подсветки в верхних модулях"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Описание идеи *
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={5}
                  maxLength={4000}
                  placeholder="Опишите задачу, сценарий работы и какую пользу это принесёт салонам и производствам..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Скриншоты (до 4 изображений)
                  </label>
                  <button
                    type="button"
                    disabled={screenshots.length >= 4}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-700 disabled:text-slate-400 cursor-pointer"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>Прикрепить скрин</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleAttachScreenshots}
                    className="hidden"
                  />
                </div>

                {screenshots.length > 0 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {screenshots.map((src, idx) => (
                      <div
                        key={idx}
                        className="relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                      >
                        <img
                          src={src}
                          alt={`Превью ${idx + 1}`}
                          className="w-full h-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setScreenshots((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-slate-900/70 text-white hover:bg-rose-600 cursor-pointer"
                          title="Удалить скриншот"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full py-5 rounded-xl border border-dashed border-slate-300 text-xs text-slate-500 hover:border-blue-400 hover:text-blue-600 transition-colors cursor-pointer"
                  >
                    Нажмите, чтобы прикрепить скриншоты интерфейса или эскиз
                  </button>
                )}
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setIsCreateOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? "Публикация..." : "Опубликовать идею"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TOP-100 Modal */}
      {isTop100Open && (
        <div
          className="fixed inset-0 z-[120] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsTop100Open(false)}
        >
          <div
            className="bg-white w-full max-w-4xl rounded-2xl border border-slate-200 shadow-2xl overflow-hidden max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Общий рейтинг авторов идей (ТОП-100)
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Учитываются голоса других пользователей за все предложенные идеи
                </p>
              </div>

              <div className="flex items-center gap-2">
                {myRankEntry && top100.some((u) => u.isCurrentUser) && (
                  <button
                    type="button"
                    onClick={scrollToMyRow}
                    className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Показать меня (#{myRankEntry.rank})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsTop100Open(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-500">
                  <tr>
                    <th className="py-3 pl-5 pr-3 w-16">#</th>
                    <th className="py-3 px-3">Пользователь и компания</th>
                    <th className="py-3 px-3 text-right">Идей</th>
                    <th className="py-3 px-3 text-right">Реализовано</th>
                    <th className="py-3 px-3 text-right">Голосов ЗА</th>
                    <th className="py-3 pl-3 pr-5 text-right">Рейтинг</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {top100.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                        Пока никто не опубликовал идеи.
                      </td>
                    </tr>
                  ) : (
                    top100.map((entry) => (
                      <tr
                        key={entry.uid}
                        ref={entry.isCurrentUser ? myRowRef : undefined}
                        className={
                          entry.isCurrentUser
                            ? "bg-blue-50/90 ring-1 ring-inset ring-blue-300"
                            : "hover:bg-slate-50"
                        }
                      >
                        <td className="py-2.5 pl-5 pr-3 font-bold tabular-nums text-slate-700">
                          #{entry.rank}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <AvatarWithFallback
                              photoUrl={entry.photoUrl}
                              name={entry.name}
                              sizeClass="w-9 h-9"
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="font-semibold text-slate-900 truncate">
                                  {entry.name}
                                </span>
                                {entry.isCurrentUser && (
                                  <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] font-bold shrink-0">
                                    Это вы
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 truncate">
                                {entry.companyName || "Без компании"}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-medium text-slate-700 tabular-nums">
                          {entry.ideasCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-medium text-emerald-700 tabular-nums">
                          {entry.implementedCount}
                        </td>
                        <td className="py-2.5 px-3 text-right font-semibold text-slate-900 tabular-nums">
                          {entry.votesUpFromOthers}
                        </td>
                        <td className="py-2.5 pl-3 pr-5 text-right font-bold tabular-nums">
                          <span
                            className={
                              entry.score > 0
                                ? "text-emerald-700"
                                : entry.score < 0
                                  ? "text-rose-700"
                                  : "text-slate-600"
                            }
                          >
                            {entry.score > 0 ? `+${entry.score}` : entry.score}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {myRankEntry && !top100.some((u) => u.isCurrentUser) && (
              <div className="px-6 py-3 bg-blue-50 border-t border-blue-200 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-bold text-blue-800 tabular-nums">#{myRankEntry.rank}</span>
                  <AvatarWithFallback
                    photoUrl={myRankEntry.photoUrl}
                    name={myRankEntry.name}
                    sizeClass="w-8 h-8"
                  />
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">
                      {myRankEntry.name} (Это вы)
                    </div>
                    <div className="text-slate-600 truncate">{myRankEntry.companyName}</div>
                  </div>
                </div>
                <div className="text-slate-700 tabular-nums shrink-0">
                  Идей: <strong>{myRankEntry.ideasCount}</strong> · Голосов ЗА:{" "}
                  <strong>{myRankEntry.votesUpFromOthers}</strong>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[130] bg-black/85 flex items-center justify-center p-4"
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
