import React, { useState } from "react";
import { Check, Code2, Copy, ExternalLink, Mail, Save, X } from "lucide-react";

interface EmbedDetailedCuttingModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyId: string;
  companyName?: string;
  notificationEmail: string;
  onSaveNotificationEmail: (email: string) => Promise<void> | void;
}

export const EmbedDetailedCuttingModal: React.FC<EmbedDetailedCuttingModalProps> = ({
  isOpen,
  onClose,
  companyId,
  companyName,
  notificationEmail,
  onSaveNotificationEmail,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [emailInput, setEmailInput] = useState(notificationEmail || "");
  const [savingEmail, setSavingEmail] = useState(false);
  const [emailSaved, setEmailSaved] = useState(false);

  if (!isOpen) return null;

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const widgetUrl = `${origin}/widget/detailed-cutting/${companyId || "default"}`;
  const iframeSnippet = `<iframe src="${widgetUrl}" width="100%" height="820" frameborder="0" style="border: 1px solid #e5e7eb; border-radius: 16px; background: #f9fafb;" title="Подетальный калькулятор раскроя${companyName ? ` — ${companyName}` : ""}"></iframe>`;

  const handleCopy = async (text: string, type: "code" | "url") => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === "code") {
        setCopiedCode(true);
        setTimeout(() => setCopiedCode(false), 2000);
      } else {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2000);
      }
    } catch {}
  };

  const handleSaveEmail = async () => {
    setSavingEmail(true);
    try {
      await onSaveNotificationEmail(emailInput.trim());
      setEmailSaved(true);
      setTimeout(() => setEmailSaved(false), 2500);
    } finally {
      setSavingEmail(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[165] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-gray-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <Code2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-gray-900">
                Встроить подетальный расчёт на сайт
              </h3>
              <p className="text-xs text-gray-500 mt-0.5">
                Клиенты смогут заполнить детали на вашем сайте или загрузить Excel и отправить заявку с готовым шаблоном вам на почту
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-700 rounded-xl cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Notification email setting */}
        <div className="p-4 rounded-2xl bg-blue-50/60 border border-blue-200 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
            <Mail className="w-4 h-4 text-blue-600" />
            <span>Почта для получения заявок с вложенным Excel-шаблоном</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="orders@yourcompany.ru"
              className="flex-1 px-3 py-2 bg-white border border-blue-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              disabled={savingEmail}
              onClick={handleSaveEmail}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0"
            >
              {emailSaved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
              <span>{emailSaved ? "Сохранено" : savingEmail ? "Сохранение..." : "Сохранить email"}</span>
            </button>
          </div>
          <p className="text-[11px] text-blue-800/80">
            Каждая заявка также автоматически сохраняется в разделе «Проекты», а прикреплённый `.xlsx` файл из письма можно распаковать прямо в «Подетальном расчёте».
          </p>
        </div>

        {/* Direct URL */}
        <div className="space-y-1.5">
          <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
            Прямая ссылка на виджет
          </label>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              value={widgetUrl}
              className="flex-1 px-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono text-gray-700 outline-none"
            />
            <button
              type="button"
              onClick={() => handleCopy(widgetUrl, "url")}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white hover:bg-gray-50 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 cursor-pointer shrink-0"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedUrl ? "Скопировано" : "Копировать"}</span>
            </button>
            <a
              href={widgetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-xl text-xs font-bold text-indigo-700 shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Открыть</span>
            </a>
          </div>
        </div>

        {/* Iframe code */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider">
              HTML-код для вставки на сайт (iframe)
            </label>
            <button
              type="button"
              onClick={() => handleCopy(iframeSnippet, "code")}
              className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
            >
              {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedCode ? "Код скопирован" : "Копировать код"}</span>
            </button>
          </div>
          <textarea
            readOnly
            rows={4}
            value={iframeSnippet}
            className="w-full p-3 bg-slate-900 text-emerald-300 rounded-xl text-xs font-mono outline-none resize-none"
          />
        </div>

        <div className="flex justify-end pt-2 border-t border-gray-100">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-gray-900 hover:bg-gray-800 text-white rounded-xl text-xs font-bold cursor-pointer"
          >
            Готово
          </button>
        </div>
      </div>
    </div>
  );
};
