import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Mail,
  Phone,
  Send,
  User,
} from "lucide-react";
import { DetailedCuttingWorkspace } from "./DetailedCuttingWorkspace";
import {
  DetailedCuttingMaterialGroup,
  DetailedCuttingPartRow,
  downloadDetailedCuttingTemplate,
} from "./detailedCuttingExcel";

interface PublicDetailedCuttingWidgetProps {
  companyId: string;
}

export const PublicDetailedCuttingWidget: React.FC<PublicDetailedCuttingWidgetProps> = ({
  companyId,
}) => {
  const [loading, setLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [companyName, setCompanyName] = useState("");
  const [catalogMaterials, setCatalogMaterials] = useState<Record<string, string[]>>({});
  const [ldspBrands, setLdspBrands] = useState<Array<{ brand: string; format?: string; type?: string }>>([]);
  const [trimming, setTrimming] = useState(10);
  const [kerf, setKerf] = useState(4);
  const [cuttingType, setCuttingType] = useState<"saw" | "nesting">("saw");

  const [groups, setGroups] = useState<DetailedCuttingMaterialGroup[]>([]);
  const [parts, setParts] = useState<DetailedCuttingPartRow[]>([]);

  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [clientComment, setClientComment] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedOrder, setSubmittedOrder] = useState<{
    projectId: string;
    emailSent: boolean;
    emailError?: string;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    async function loadConfig() {
      const cleanId = (companyId || "").trim();
      if (!cleanId || ["default", "company", "undefined", "null"].includes(cleanId.toLowerCase())) {
        if (mounted) {
          setConfigError("Виджет распила не привязан к компании. Используйте персональную ссылку вида /имя-компании/raspil.");
          setLoading(false);
        }
        return;
      }

      setConfigError(null);
      try {
        const res = await fetch(`/api/widget/detailed-cutting/${encodeURIComponent(cleanId)}/config`);
        const data = await res.json().catch(() => ({}));
        if (!mounted) return;
        if (!res.ok) {
          setConfigError(
            data?.error ||
              "Компания по этой ссылке не найдена. Проверьте корректность адреса виджета распила."
          );
          return;
        }
        setCompanyName(data.companyName || "Мебельное производство");
        if (data.catalogMaterials && typeof data.catalogMaterials === "object") {
          setCatalogMaterials(data.catalogMaterials);
        }
        if (Array.isArray(data.ldspBrands)) {
          setLdspBrands(data.ldspBrands);
        }
        if (typeof data.trimming === "number") setTrimming(data.trimming);
        if (typeof data.kerf === "number") setKerf(data.kerf);
        if (data.cuttingType === "nesting" || data.cuttingType === "saw") {
          setCuttingType(data.cuttingType);
        }
      } catch {
        if (mounted) {
          setConfigError("Не удалось загрузить настройки компании. Попробуйте обновить страницу позже.");
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }
    loadConfig();
    return () => {
      mounted = false;
    };
  }, [companyId]);

  const validPartsCount = parts.filter((p) => p.length > 0 && p.width > 0).length;

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!clientName.trim() || !clientPhone.trim()) {
      setSubmitError("Пожалуйста, укажите ваше имя и номер телефона.");
      return;
    }
    if (groups.length === 0 || validPartsCount === 0) {
      setSubmitError("Добавьте хотя бы один материал и одну деталь с размерами перед отправкой заявки.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/widget/detailed-cutting/${encodeURIComponent(companyId.trim())}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientName: clientName.trim(),
          clientPhone: clientPhone.trim(),
          clientEmail: clientEmail.trim(),
          clientComment: clientComment.trim(),
          groups,
          parts,
          trimming,
          kerf,
          cuttingType,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Не удалось отправить заявку");
      }
      setSubmittedOrder({
        projectId: data.projectId || "",
        emailSent: Boolean(data.emailSent),
        emailError: data.emailError,
      });
    } catch (err: any) {
      setSubmitError(err?.message || "Ошибка отправки заказа. Попробуйте ещё раз.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="flex items-center gap-2.5 text-sm font-bold text-gray-600">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
          <span>Загрузка калькулятора раскроя...</span>
        </div>
      </div>
    );
  }

  if (configError) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-amber-200 rounded-2xl p-6 text-center shadow-sm space-y-3">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-extrabold text-gray-900">
            Компания не найдена
          </h1>
          <p className="text-xs text-gray-600 leading-relaxed">
            {configError}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-5 px-3 sm:px-6">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* Header */}
        <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-extrabold text-gray-900">
                Онлайн-заказ распила и кромления — {companyName}
              </h1>
              <p className="text-xs text-gray-500">
                Заполните таблицу деталей или загрузите Excel-шаблон, чтобы отправить заказ на точный расчёт
              </p>
            </div>
          </div>
          <div className="text-[11px] font-bold text-gray-500 bg-gray-100 px-3 py-1.5 rounded-xl">
            {cuttingType === "nesting" ? "Нестинг" : "Пильный центр"} • рез {kerf} мм • обпил {trimming} мм
          </div>
        </div>

        {submittedOrder ? (
          <div className="bg-white border border-emerald-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="text-xl font-extrabold text-gray-900">
                Заявка успешно отправлена!
              </h2>
              <p className="text-xs text-gray-600 leading-relaxed">
                Ваш подетальный расчёт сохранён и передан менеджеру компании «{companyName}». Мы свяжемся с вами в ближайшее время.
              </p>
              {!submittedOrder.emailSent && (
                <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  Заявка сохранена в системе компании, но копия на почту сейчас не доставлена. Менеджер увидит расчёт в разделе «Проекты».
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() =>
                  downloadDetailedCuttingTemplate({
                    companyName,
                    catalogMaterials,
                    ldspBrands,
                    groups,
                    parts,
                    fileName: `заказ_раскрой_${new Date().toISOString().slice(0, 10)}.xlsx`,
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Скачать копию шаблона (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => setSubmittedOrder(null)}
                className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Создать ещё один расчёт
              </button>
            </div>
          </div>
        ) : (
          <>
            <DetailedCuttingWorkspace
              companyName={companyName}
              catalogMaterials={catalogMaterials}
              ldspBrands={ldspBrands}
              groups={groups}
              setGroups={setGroups}
              parts={parts}
              setParts={setParts}
              trimming={trimming}
              kerf={kerf}
              cuttingType={cuttingType}
              isWidgetMode={true}
            />

            {/* Client Order Submission Form */}
            <form
              onSubmit={handleSubmitOrder}
              className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs space-y-4"
            >
              <div>
                <h3 className="text-base font-extrabold text-gray-900">
                  Отправить заказ на расчёт и производство
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  Сформированный файл Excel со всеми деталями и кромкой будет автоматически прикреплён к вашей заявке
                </p>
              </div>

              {submitError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                  {submitError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">
                    Ваше имя *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={clientName}
                      onChange={(e) => setClientName(e.target.value)}
                      placeholder="Иван Петров"
                      className="w-full pl-9 pr-3 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">
                    Телефон *
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      required
                      value={clientPhone}
                      onChange={(e) => setClientPhone(e.target.value)}
                      placeholder="+7 (999) 000-00-00"
                      className="w-full pl-9 pr-3 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">
                    Email (необязательно)
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={clientEmail}
                      onChange={(e) => setClientEmail(e.target.value)}
                      placeholder="client@example.ru"
                      className="w-full pl-9 pr-3 py-2.5 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  Комментарий к заказу (название проекта, пожелания по присадке / доставке)
                </label>
                <textarea
                  rows={2}
                  value={clientComment}
                  onChange={(e) => setClientComment(e.target.value)}
                  placeholder="Например: Шкаф-купе в прихожую, кромка 2 мм на видимые торцы..."
                  className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs text-gray-900 outline-none focus:ring-2 focus:ring-emerald-500 resize-none"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-[11px] text-gray-500">
                  Нажимая «Отправить заказ», вы передаёте спецификацию деталей менеджеру с вложенным `.xlsx` файлом
                </span>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-6 py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  <span>{submitting ? "Отправка..." : "Отправить заказ на расчёт"}</span>
                </button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
};
