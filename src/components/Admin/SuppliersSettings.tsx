import React, { useState, useMemo } from "react";
import { Supplier, SupplierXmlFeedConfig } from "../../types";
import { cn } from "../../lib/utils";
import {
  Trash2,
  Plus,
  RefreshCw,
  Link2,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  Settings2,
  FileCode2,
  Clock,
  Sparkles,
  Package,
  Sliders,
  Layers,
  ExternalLink,
} from "lucide-react";

const SAMPLE_MDM_XML = `<yml_catalog date="2026-11-28 12:00">
<shop>
<categories>
  <category id="1367">Крепеж и метизы / Винты</category>
</categories>
<offers>
<offer id="4479" available="true">
<url>https://www.mdm-complect.ru/catalog/vinty/4479/?utm_source=partner&utm_medium=office</url>
<price>7.22</price>
<currencyId>RUR</currencyId>
<categoryId>1367</categoryId>
<name>Винт с полукруглой головкой под крест, M4 X 45, универсальный оцинкованный (ZZ150 M4 X45 IB/ШТ)</name>
<model>Винт с полукруглой головкой под крест, M4 X 45, универсальный оцинкованный</model>
<vendor>Permo (Италия)</vendor>
<vendorCode>ZZ150 M4 X45 IB/ШТ</vendorCode>
<description>Тип головки: полукруглая, диаметр резьбы: 4 мм, длина: 45 мм, цвет товара: оцинкованный</description>
<manufacturer_warranty>true</manufacturer_warranty>
<param name="Цена ОПТ, RUR">4.51</param>
<param name="Хит продаж">1836</param>
<param name="Единица измерения">шт</param>
<param name="Цена у.е.">0.041</param>
<param name="Количество на складе «Москва, Чашниково»">более 100</param>
<param name="Количество на складе «Москва, Кантемировская»">4913</param>
<param name="Количество на складе «Санкт-Петербург»">2307</param>
<param name="Количество на складе «Воронеж»">736</param>
<param name="Цена для ЮЛ (Бел. BYN.): Цена">5.17</param>
<param name="Цена для ФЛ (Бел. BYN.): Цена">8.41</param>
<picture>https://www.mdm-complect.ru/CONTENT/catalogue/krepeg/ZZ150.jpg</picture>
<picture>https://www.mdm-complect.ru/CONTENT/catalogue/krepeg/dopfoto/ZZ150-M4X45-IB_sz.jpg</picture>
<param name="Наличие">есть</param>
</offer>
</offers>
</shop>
</yml_catalog>`;

const DEFAULT_CALCULATOR_CATEGORIES = [
  "Петли",
  "Системы выдвижения",
  "Подъемные механизмы",
  "Крепеж и метизы",
  "Ручки",
  "Посудосушители",
  "Кухонные мойки",
  "Смесители",
  "Опоры и ножки",
  "Цокольные системы",
  "Пристеночные бортики",
  "Кромочные материалы",
  "Столешницы и стеновые",
  "ЛДСП",
  "МДФ",
  "Прочее",
];

interface XmlPreviewData {
  totalOffers: number;
  categories: Array<{
    id: string;
    name: string;
    fullPath: string;
    offersCount: number;
    suggestedCategory: string;
  }>;
  priceParamNames: string[];
  stockParamNames: string[];
  sampleOffers: Array<any>;
}

const getDefaultXmlConfig = (): SupplierXmlFeedConfig => ({
  enabled: true,
  xmlUrl: "https://mdm-complect.ru/bitrix/catalog_export/mdm_export_LK.xml",
  autoSync: true,
  intervalMinutes: 30,
  purchasePriceSource: "param:Цена ОПТ, RUR",
  purchaseDiscountPercent: 0,
  sellingPriceMode: "company_coefficients",
  nameSource: "name",
  cleanBrandCountry: true,
  onlyUpdatePricesOnSync: true,
  defaultCategory: "Крепеж и метизы",
  enabledCategoryIds: [],
  categoryMapping: {},
});

export const SuppliersSettings = ({
  companyId,
  companyData,
  suppliers,
  setSuppliers,
  productCategories,
  db,
  doc,
  setDoc,
  deleteDoc,
  onProductsSynced,
}: {
  companyId?: string;
  companyData?: any;
  suppliers: Supplier[];
  setSuppliers: React.Dispatch<React.SetStateAction<Supplier[]>>;
  productCategories: string[];
  db: any;
  doc: any;
  setDoc: any;
  deleteDoc: any;
  collection?: any;
  onProductsSynced?: () => void;
}) => {
  const [newSupplierName, setNewSupplierName] = useState("");
  const [newSupplierCategories, setNewSupplierCategories] = useState<string[]>([]);
  const [customCategoryInput, setCustomCategoryInput] = useState("");
  const [companyEmailInput, setCompanyEmailInput] = useState(companyData?.companyEmail || "");
  const [smtpHostInput, setSmtpHostInput] = useState(companyData?.smtpHost || "");
  const [smtpPortInput, setSmtpPortInput] = useState(companyData?.smtpPort ? String(companyData.smtpPort) : "465");
  const [smtpUserInput, setSmtpUserInput] = useState(companyData?.smtpUser || "");
  const [smtpPassInput, setSmtpPassInput] = useState(companyData?.smtpPass || "");
  const [emailChannel, setEmailChannel] = useState<'bitrix24' | 'smtp' | 'auto'>(
    companyData?.procurementEmailChannel || (companyData?.bitrix24?.webhookUrl ? 'bitrix24' : 'auto')
  );
  const [isSavingCompanyEmail, setIsSavingCompanyEmail] = useState(false);

  // XML Feed UI state per supplier
  const [expandedSupplierId, setExpandedSupplierId] = useState<string | null>(null);
  const [draftConfigs, setDraftConfigs] = useState<Record<string, SupplierXmlFeedConfig>>({});
  const [rawXmlInputs, setRawXmlInputs] = useState<Record<string, string>>({});
  const [showRawXmlBox, setShowRawXmlBox] = useState<Record<string, boolean>>({});
  const [previewBySupplier, setPreviewBySupplier] = useState<Record<string, XmlPreviewData>>({});
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [syncingSupplierId, setSyncingSupplierId] = useState<string | null>(null);
  const [deletingProductsId, setDeletingProductsId] = useState<string | null>(null);
  const [statusMessages, setStatusMessages] = useState<
    Record<string, { type: "success" | "error" | "info"; text: string }>
  >({});
  const [categorySearchQuery, setCategorySearchQuery] = useState<Record<string, string>>({});

  const customCategories = useMemo(() => {
    const allGlobalCats = new Set(productCategories);
    const existingCustoms = new Set<string>();

    if (companyData?.customSupplierCategories) {
      companyData.customSupplierCategories.forEach((cat: string) => existingCustoms.add(cat));
    }

    suppliers.forEach((supplier) => {
      supplier.categories?.forEach((cat) => {
        if (!allGlobalCats.has(cat)) {
          existingCustoms.add(cat);
        }
      });
    });
    return Array.from(existingCustoms).sort();
  }, [suppliers, productCategories, companyData?.customSupplierCategories]);

  const allCalculatorCategories = useMemo(() => {
    return Array.from(
      new Set([...DEFAULT_CALCULATOR_CATEGORIES, ...productCategories, ...customCategories])
    );
  }, [productCategories, customCategories]);

  const getConfigForSupplier = (supplier: Supplier): SupplierXmlFeedConfig => {
    if (draftConfigs[supplier.id]) return draftConfigs[supplier.id];
    if (supplier.xmlFeedConfig) {
      return {
        ...getDefaultXmlConfig(),
        ...supplier.xmlFeedConfig,
      };
    }
    return getDefaultXmlConfig();
  };

  const updateDraftConfig = (supplier: Supplier, patch: Partial<SupplierXmlFeedConfig>) => {
    const current = getConfigForSupplier(supplier);
    setDraftConfigs((prev) => ({
      ...prev,
      [supplier.id]: {
        ...current,
        ...patch,
      },
    }));
  };

  const handleAddSupplier = async () => {
    if (!newSupplierName.trim() || !companyId) return;
    const newSupplier: Supplier = {
      id: Math.random().toString(36).substr(2, 9),
      name: newSupplierName.trim(),
      categories: newSupplierCategories,
    };
    await setDoc(doc(db, "companies", companyId, "suppliers", newSupplier.id), newSupplier);
    setSuppliers([...suppliers, newSupplier]);
    setNewSupplierName("");
    setNewSupplierCategories([]);
    setExpandedSupplierId(newSupplier.id);
  };

  const handleQuickAddMdmSupplier = async () => {
    if (!companyId) return;
    const existingMdm = suppliers.find((s) => s.name.toLowerCase().includes("мдм"));
    if (existingMdm) {
      setExpandedSupplierId(existingMdm.id);
      return;
    }
    const mdmSupplier: Supplier = {
      id: `mdm_${Math.random().toString(36).substr(2, 6)}`,
      name: "МДМ-Комплект",
      categories: ["Петли", "Системы выдвижения", "Подъемные механизмы", "Крепеж и метизы", "Ручки"],
      xmlFeedConfig: getDefaultXmlConfig(),
    };
    await setDoc(doc(db, "companies", companyId, "suppliers", mdmSupplier.id), mdmSupplier);
    setSuppliers([...suppliers, mdmSupplier]);
    setExpandedSupplierId(mdmSupplier.id);
  };

  const handleSaveCompanyEmail = async () => {
    if (!companyId) return;
    setIsSavingCompanyEmail(true);
    try {
      const payload = {
        companyEmail: companyEmailInput.trim(),
        procurementEmailChannel: emailChannel,
        smtpHost: smtpHostInput.trim(),
        smtpPort: Number(smtpPortInput) || 465,
        smtpUser: smtpUserInput.trim(),
        smtpPass: smtpPassInput.trim(),
      };
      await setDoc(doc(db, "companies", companyId), payload, { merge: true });
      if (companyData) {
        Object.assign(companyData, payload);
      }
      setStatusMessages((prev) => ({
        ...prev,
        company_email: { type: "success", text: "Настройки канала отправки писем и почты сохранены!" }
      }));
    } catch (e: any) {
      setStatusMessages((prev) => ({
        ...prev,
        company_email: { type: "error", text: e?.message || "Ошибка сохранения SMTP" }
      }));
    } finally {
      setIsSavingCompanyEmail(false);
    }
  };

  const handleRemoveSupplier = async (id: string) => {
    if (!companyId) return;
    await deleteDoc(doc(db, "companies", companyId, "suppliers", id));
    setSuppliers(suppliers.filter((s) => s.id !== id));
  };

  const toggleCategory = (cat: string) => {
    setNewSupplierCategories((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleAddCustomCategory = async () => {
    const trimmed = customCategoryInput.trim();
    if (trimmed && !newSupplierCategories.includes(trimmed)) {
      setNewSupplierCategories([...newSupplierCategories, trimmed]);
      setCustomCategoryInput("");

      if (companyId) {
        const currentCustoms = companyData?.customSupplierCategories || [];
        if (!currentCustoms.includes(trimmed)) {
          await setDoc(
            doc(db, "companies", companyId),
            {
              customSupplierCategories: [...currentCustoms, trimmed],
            },
            { merge: true }
          );
        }
      }
    }
  };

  const handleSaveXmlConfig = async (supplier: Supplier) => {
    if (!companyId) return;
    const cfg = getConfigForSupplier(supplier);
    const updatedSupplier: Supplier = {
      ...supplier,
      xmlFeedConfig: cfg,
    };
    await setDoc(doc(db, "companies", companyId, "suppliers", supplier.id), updatedSupplier);
    setSuppliers((prev) => prev.map((s) => (s.id === supplier.id ? updatedSupplier : s)));
    setStatusMessages((prev) => ({
      ...prev,
      [supplier.id]: {
        type: "success",
        text: "Настройки XML-выгрузки и расписания автообновления сохранены.",
      },
    }));
  };

  const handlePreviewXml = async (supplier: Supplier) => {
    const cfg = getConfigForSupplier(supplier);
    const rawXml = rawXmlInputs[supplier.id]?.trim();
    if (!cfg.xmlUrl?.trim() && !rawXml) {
      setStatusMessages((prev) => ({
        ...prev,
        [supplier.id]: {
          type: "error",
          text: "Укажите ссылку на XML-выгрузку или вставьте XML-фрагмент для проверки.",
        },
      }));
      return;
    }

    setLoadingPreviewId(supplier.id);
    setStatusMessages((prev) => ({
      ...prev,
      [supplier.id]: {
        type: "info",
        text: "Загрузка и анализ структуры XML-каталога поставщика...",
      },
    }));

    try {
      const res = await fetch("/api/suppliers/xml-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          xmlUrl: cfg.xmlUrl,
          rawXml: rawXml || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Ошибка анализа XML");
      }

      setPreviewBySupplier((prev) => ({
        ...prev,
        [supplier.id]: data,
      }));

      // Pre-populate suggested category mappings if not set yet
      const nextMapping = { ...(cfg.categoryMapping || {}) };
      for (const c of data.categories || []) {
        if (!nextMapping[c.id] && c.suggestedCategory) {
          nextMapping[c.id] = c.suggestedCategory;
        }
      }

      const nextPurchaseSource =
        cfg.purchasePriceSource ||
        (Array.isArray(data.priceParamNames) && data.priceParamNames.includes("Цена ОПТ, RUR")
          ? "param:Цена ОПТ, RUR"
          : Array.isArray(data.priceParamNames) && data.priceParamNames.length > 0
          ? `param:${data.priceParamNames[0]}`
          : "price_tag");

      updateDraftConfig(supplier, {
        categoryMapping: nextMapping,
        purchasePriceSource: nextPurchaseSource,
      });

      setStatusMessages((prev) => ({
        ...prev,
        [supplier.id]: {
          type: "success",
          text: `Успешно проанализировано: найдено ${data.totalOffers.toLocaleString("ru-RU")} товаров и ${data.categories?.length || 0} разделов.`,
        },
      }));
    } catch (e: any) {
      setStatusMessages((prev) => ({
        ...prev,
        [supplier.id]: {
          type: "error",
          text: e?.message || "Не удалось загрузить XML по ссылке.",
        },
      }));
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const handleRunXmlSync = async (supplier: Supplier) => {
    if (!companyId) return;
    const cfg = getConfigForSupplier(supplier);
    const rawXml = rawXmlInputs[supplier.id]?.trim();

    if (!cfg.xmlUrl?.trim() && !rawXml) {
      setStatusMessages((prev) => ({
        ...prev,
        [supplier.id]: {
          type: "error",
          text: "Укажите ссылку на XML-выгрузку или вставьте XML-код перед запуском синхронизации.",
        },
      }));
      return;
    }

    setSyncingSupplierId(supplier.id);
    setStatusMessages((prev) => ({
      ...prev,
      [supplier.id]: {
        type: "info",
        text: "Синхронизация каталога и обновление закупочных цен...",
      },
    }));

    try {
      const res = await fetch(`/api/companies/${companyId}/suppliers/${supplier.id}/xml-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          xmlFeedConfig: {
            ...cfg,
            supplierName: supplier.name,
          },
          rawXml: rawXml || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Ошибка синхронизации каталога");
      }

      if (data.supplier) {
        setSuppliers((prev) => prev.map((s) => (s.id === supplier.id ? data.supplier : s)));
        setDraftConfigs((prev) => ({
          ...prev,
          [supplier.id]: data.supplier.xmlFeedConfig,
        }));
      }

      // Clear local products cache so new products appear immediately
      try {
        localStorage.removeItem(`meb_cache:/api/db/col/companies/${companyId}/products`);
        window.dispatchEvent(new Event("meb_sync_completed"));
      } catch (_) {}

      if (onProductsSynced) {
        onProductsSynced();
      }

      setStatusMessages((prev) => ({
        ...prev,
        [supplier.id]: {
          type: "success",
          text: `Синхронизация завершена! Добавлено новых товаров: ${data.createdCount}, обновлено цен: ${data.updatedCount}${data.skippedCount ? `, пропущено фильтром разделов: ${data.skippedCount}` : ""}.`,
        },
      }));
    } catch (e: any) {
      setStatusMessages((prev) => ({
        ...prev,
        [supplier.id]: {
          type: "error",
          text: e?.message || "Ошибка при синхронизации с XML-выгрузкой",
        },
      }));
    } finally {
      setSyncingSupplierId(null);
    }
  };

  const handleDeleteSupplierXmlProducts = async (supplier: Supplier) => {
    if (!companyId) return;
    setDeletingProductsId(supplier.id);
    try {
      const res = await fetch(`/api/companies/${companyId}/suppliers/${supplier.id}/xml-products`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Не удалось удалить товары");
      }
      try {
        localStorage.removeItem(`meb_cache:/api/db/col/companies/${companyId}/products`);
        window.dispatchEvent(new Event("meb_sync_completed"));
      } catch (_) {}
      if (onProductsSynced) {
        onProductsSynced();
      }
      setStatusMessages((prev) => ({
        ...prev,
        [supplier.id]: {
          type: "info",
          text: `Удалено ${data.deletedCount || 0} товаров поставщика «${supplier.name}» из каталога.`,
        },
      }));
    } catch (e: any) {
      setStatusMessages((prev) => ({
        ...prev,
        [supplier.id]: {
          type: "error",
          text: e?.message || "Ошибка при очистке товаров поставщика",
        },
      }));
    } finally {
      setDeletingProductsId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-gray-100 pb-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900">Поставщики и Автообновление цен (XML / YML)</h2>
          <p className="text-xs text-gray-500 mt-1">
            Подключайте XML-прайсы поставщиков (МДМ-Комплект и др.) для автоматической загрузки ассортимента и обновления закупочных цен каждые 30 минут.
          </p>
        </div>
        <button
          type="button"
          onClick={handleQuickAddMdmSupplier}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-extrabold transition-all shrink-0 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 text-indigo-600" />
          <span>Подключить МДМ-Комплект (XML)</span>
        </button>
      </div>

      {/* Company Outgoing Email & SMTP Card */}
      <div className="bg-blue-50/70 p-5 rounded-2xl border border-blue-200/80 space-y-4">
        <div>
          <h3 className="font-bold text-sm text-gray-900">Почта компании и отправка заявок поставщикам</h3>
          <p className="text-xs text-gray-500 mt-0.5">
            Настройте способ отправки: через подключенную почту в вашем <b>Битрикс24</b> (рекомендуется) или через собственный <b>SMTP-сервер</b> (Яндекс, Mail.ru, Timeweb).
          </p>
        </div>

        {/* Channel Selection */}
        <div className="space-y-2">
          <label className="block text-[11px] font-bold text-gray-800 uppercase tracking-wider">
            Способ отправки писем:
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => setEmailChannel('bitrix24')}
              className={cn(
                "p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between",
                emailChannel === 'bitrix24'
                  ? "bg-white border-blue-600 ring-2 ring-blue-500/20 shadow-xs"
                  : "bg-white/60 border-blue-200 hover:bg-white text-gray-700"
              )}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", emailChannel === 'bitrix24' ? "bg-blue-600" : "bg-gray-300")} />
                  <span className="font-extrabold text-xs text-gray-900">Через Битрикс24</span>
                  {Boolean(companyData?.bitrix24?.webhookUrl || companyData?.['bitrix24.webhookUrl'] || companyData?.erpConfig?.bitrix24WebhookUrl) && (
                    <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-bold">Подключен</span>
                  )}
                </div>
                <p className="text-[11px] text-gray-500 mt-1.5 leading-snug">
                  Письмо формируется в CRM Битрикс24 и отправляется с подключенной там корпоративной почты. Переписка сохраняется в CRM!
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setEmailChannel('smtp')}
              className={cn(
                "p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between",
                emailChannel === 'smtp'
                  ? "bg-white border-blue-600 ring-2 ring-blue-500/20 shadow-xs"
                  : "bg-white/60 border-blue-200 hover:bg-white text-gray-700"
              )}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", emailChannel === 'smtp' ? "bg-blue-600" : "bg-gray-300")} />
                  <span className="font-extrabold text-xs text-gray-900">Собственный SMTP</span>
                </div>
                <p className="text-[11px] text-gray-500 mt-1.5 leading-snug">
                  Прямая отправка через почтовый сервер вашей компании (Яндекс 360, Mail.ru, Timeweb).
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setEmailChannel('auto')}
              className={cn(
                "p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between",
                emailChannel === 'auto'
                  ? "bg-white border-blue-600 ring-2 ring-blue-500/20 shadow-xs"
                  : "bg-white/60 border-blue-200 hover:bg-white text-gray-700"
              )}
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", emailChannel === 'auto' ? "bg-blue-600" : "bg-gray-300")} />
                  <span className="font-extrabold text-xs text-gray-900">Автоматически</span>
                </div>
                <p className="text-[11px] text-gray-500 mt-1.5 leading-snug">
                  Если в компании настроен Битрикс24 — отправляет через него, иначе через параметры SMTP.
                </p>
              </div>
            </button>
          </div>
        </div>

        {/* Sender Email */}
        <div>
          <label className="block text-[11px] font-bold text-gray-700 mb-1">
            Email отправителя компании (From)
          </label>
          <input
            type="email"
            value={companyEmailInput}
            onChange={(e) => setCompanyEmailInput(e.target.value)}
            placeholder="zakupki@mebel-plan.ru"
            className="w-full p-2.5 bg-white border border-blue-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
          />
          <p className="text-[10px] text-gray-500 mt-1">
            {emailChannel === 'bitrix24'
              ? 'При отправке через Битрикс24 этот email будет указан в качестве обратного адреса для ответов поставщиков.'
              : 'Адрес вашей корпоративной почты, от имени которой будут приходить письма.'}
          </p>
        </div>

        {/* SMTP inputs (shown if SMTP or Auto selected) */}
        {emailChannel !== 'bitrix24' && (
          <div className="p-4 bg-white/80 rounded-xl border border-blue-100 space-y-3">
            <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider">Параметры SMTP-сервера</h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">SMTP Хост</label>
                <input
                  type="text"
                  value={smtpHostInput}
                  onChange={(e) => setSmtpHostInput(e.target.value)}
                  placeholder="smtp.timeweb.ru или smtp.yandex.ru"
                  className="w-full p-2.5 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">SMTP Порт (465 SSL или 587)</label>
                <input
                  type="text"
                  value={smtpPortInput}
                  onChange={(e) => setSmtpPortInput(e.target.value)}
                  placeholder="465"
                  className="w-full p-2.5 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">SMTP Пользователь / Логин</label>
                <input
                  type="text"
                  value={smtpUserInput}
                  onChange={(e) => setSmtpUserInput(e.target.value)}
                  placeholder="noreply@mebel-plan.ru"
                  className="w-full p-2.5 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">SMTP Пароль (или пароль приложения)</label>
                <input
                  type="password"
                  value={smtpPassInput}
                  onChange={(e) => setSmtpPassInput(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full p-2.5 bg-white border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            disabled={isSavingCompanyEmail}
            onClick={handleSaveCompanyEmail}
            className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-extrabold shadow-sm transition-all cursor-pointer"
          >
            {isSavingCompanyEmail ? "Сохранение настроек..." : "Сохранить настройки отправки"}
          </button>
        </div>

        {statusMessages["company_email"] && (
          <p className={cn("text-xs font-bold mt-1", statusMessages["company_email"].type === "success" ? "text-emerald-600" : "text-rose-600")}>
            {statusMessages["company_email"].text}
          </p>
        )}
      </div>

      {/* Add new supplier card */}
      <div className="bg-gray-50/80 p-5 rounded-2xl border border-gray-200/80 space-y-4">
        <h3 className="font-bold text-sm text-gray-900">Добавить нового поставщика</h3>
        <input
          type="text"
          value={newSupplierName}
          onChange={(e) => setNewSupplierName(e.target.value)}
          placeholder="Название поставщика (например, МДМ-Комплект, Boyard, ТБМ)"
          className="w-full p-2.5 bg-white border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />

        <div className="space-y-2">
          <p className="font-semibold text-xs text-gray-600 uppercase tracking-wider">
            Категории поставщика (для модуля снабжения и каталога):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {Array.from(new Set([...productCategories, ...customCategories, ...newSupplierCategories])).map(
              (cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => toggleCategory(cat)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    newSupplierCategories.includes(cat)
                      ? "bg-blue-600 text-white shadow-2xs"
                      : "bg-white border border-gray-200 text-gray-700 hover:bg-gray-100"
                  }`}
                >
                  {cat}
                </button>
              )
            )}
          </div>

          <div className="mt-2 flex gap-2">
            <input
              type="text"
              value={customCategoryInput}
              onChange={(e) => setCustomCategoryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCustomCategory();
                }
              }}
              placeholder="Своя категория (например, 'Стекла')"
              className="flex-1 p-2 bg-white border border-gray-200 rounded-xl text-xs max-w-sm"
            />
            <button
              type="button"
              onClick={handleAddCustomCategory}
              className="bg-white border border-gray-200 text-gray-700 px-3 py-2 rounded-xl hover:bg-gray-100 text-xs font-bold cursor-pointer"
            >
              Добавить категорию
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAddSupplier}
          className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2.5 rounded-xl hover:bg-blue-700 text-xs font-bold shadow-xs transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" /> Сохранить поставщика
        </button>
      </div>

      {/* Suppliers list with XML feed configuration */}
      <div className="space-y-3">
        {suppliers.map((supplier) => {
          const isExpanded = expandedSupplierId === supplier.id;
          const cfg = getConfigForSupplier(supplier);
          const preview = previewBySupplier[supplier.id];
          const statusMsg = statusMessages[supplier.id];
          const isPreviewLoading = loadingPreviewId === supplier.id;
          const isSyncing = syncingSupplierId === supplier.id;
          const isDeletingProds = deletingProductsId === supplier.id;
          const stats = supplier.xmlFeedConfig?.lastSyncStats;
          const lastSyncAt = supplier.xmlFeedConfig?.lastSyncAt;
          const catQuery = (categorySearchQuery[supplier.id] || "").toLowerCase().trim();

          return (
            <div
              key={supplier.id}
              className="bg-white border border-gray-200 rounded-2xl shadow-2xs overflow-hidden transition-all"
            >
              {/* Supplier Row Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <p className="font-extrabold text-gray-900 text-base">{supplier.name}</p>
                    {supplier.xmlFeedConfig?.xmlUrl && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <FileCode2 className="w-3 h-3" />
                        XML подключен
                      </span>
                    )}
                    {supplier.xmlFeedConfig?.autoSync && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                        <Clock className="w-3 h-3" />
                        Автообновление: каждые {supplier.xmlFeedConfig.intervalMinutes || 30} мин
                      </span>
                    )}
                  </div>
                  {supplier.categories && supplier.categories.length > 0 && (
                    <p className="text-xs text-gray-500 mt-0.5">{supplier.categories.join(", ")}</p>
                  )}
                  <div className="mt-2 flex items-center gap-2">
                    <span className="text-xs text-gray-500 font-medium">Email поставщика:</span>
                    <input
                      type="email"
                      value={supplier.email || ""}
                      onChange={async (e) => {
                        const email = e.target.value;
                        const updated = { ...supplier, email };
                        setSuppliers(suppliers.map(s => s.id === supplier.id ? updated : s));
                        if (companyId) {
                          await setDoc(doc(db, "companies", companyId, "suppliers", supplier.id), updated);
                        }
                      }}
                      placeholder="supplier@example.com"
                      className="px-2.5 py-1 bg-gray-50 border border-gray-200 rounded-lg text-xs w-64 focus:bg-white focus:outline-none"
                    />
                  </div>
                  {lastSyncAt && (
                    <p className="text-[11px] text-gray-400 mt-1">
                      Последняя синхронизация: {new Date(lastSyncAt).toLocaleString("ru-RU")}
                      {stats
                        ? ` • Добавлено: ${stats.createdCount}, Обновлено: ${stats.updatedCount} (из ${stats.totalOffers})`
                        : ""}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExpandedSupplierId(isExpanded ? null : supplier.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                      isExpanded
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                        : "bg-gray-50 hover:bg-gray-100 text-gray-800 border-gray-200"
                    }`}
                  >
                    <Settings2 className="w-3.5 h-3.5" />
                    <span>XML-каталог и автоцены</span>
                    {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleRemoveSupplier(supplier.id)}
                    className="p-2 text-red-500 hover:text-red-700 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                    title="Удалить поставщика"
                  >
                    <Trash2 className="w-4.5 h-4.5" />
                  </button>
                </div>
              </div>

              {/* Expanded XML Feed Configuration Panel */}
              {isExpanded && (
                <div className="border-t border-gray-100 bg-slate-50/70 p-5 space-y-6">
                  {/* Status Banner */}
                  {statusMsg && (
                    <div
                      className={`p-3.5 rounded-xl border text-xs font-semibold flex items-start gap-2.5 ${
                        statusMsg.type === "success"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                          : statusMsg.type === "error"
                          ? "bg-red-50 border-red-200 text-red-800"
                          : "bg-blue-50 border-blue-200 text-blue-900"
                      }`}
                    >
                      {statusMsg.type === "success" ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      ) : statusMsg.type === "error" ? (
                        <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      ) : (
                        <RefreshCw className="w-4 h-4 text-blue-600 shrink-0 mt-0.5 animate-spin" />
                      )}
                      <span>{statusMsg.text}</span>
                    </div>
                  )}

                  {/* Step 1: XML URL & Connection Test */}
                  <div className="bg-white p-4 rounded-2xl border border-gray-200/80 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                        <Link2 className="w-4 h-4 text-blue-600" />
                        1. Ссылка на XML / YML выгрузку поставщика
                      </h4>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            updateDraftConfig(supplier, {
                              xmlUrl: "https://mdm-complect.ru/bitrix/catalog_export/mdm_export_LK.xml",
                            })
                          }
                          className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline cursor-pointer"
                        >
                          Подставить ссылку МДМ-Комплект
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setShowRawXmlBox((prev) => ({
                              ...prev,
                              [supplier.id]: !prev[supplier.id],
                            }))
                          }
                          className="text-[11px] font-bold text-gray-600 hover:text-gray-900 px-2 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 cursor-pointer"
                        >
                          {showRawXmlBox[supplier.id] ? "Скрыть ручной ввод XML" : "Вставить XML-код вручную"}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="url"
                        value={cfg.xmlUrl || ""}
                        onChange={(e) => updateDraftConfig(supplier, { xmlUrl: e.target.value })}
                        placeholder="https://mdm-complect.ru/bitrix/catalog_export/mdm_export_LK.xml"
                        className="flex-1 p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <button
                        type="button"
                        onClick={() => handlePreviewXml(supplier)}
                        disabled={isPreviewLoading}
                        className="px-4 py-2.5 bg-slate-800 hover:bg-slate-900 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${isPreviewLoading ? "animate-spin" : ""}`} />
                        <span>Проверить и загрузить структуру</span>
                      </button>
                    </div>

                    {showRawXmlBox[supplier.id] && (
                      <div className="space-y-2 pt-2 border-t border-gray-100">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-gray-500">
                            Можно вставить фрагмент XML (или конкретные теги &lt;offer&gt;) для теста или локального импорта:
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRawXmlInputs((prev) => ({
                                ...prev,
                                [supplier.id]: SAMPLE_MDM_XML,
                              }))
                            }
                            className="text-[11px] font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                          >
                            Вставить ваш пример из МДМ (offer 4479)
                          </button>
                        </div>
                        <textarea
                          rows={6}
                          value={rawXmlInputs[supplier.id] || ""}
                          onChange={(e) =>
                            setRawXmlInputs((prev) => ({
                              ...prev,
                              [supplier.id]: e.target.value,
                            }))
                          }
                          placeholder="<offer id='4479' available='true'>...</offer>"
                          className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-[11px] font-mono focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    )}
                  </div>

                  {/* Step 2: Pricing & Internal Coefficients Rules */}
                  <div className="bg-white p-4 rounded-2xl border border-gray-200/80 space-y-4">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                      <Sliders className="w-4 h-4 text-blue-600" />
                      2. Правила формирования закупочной цены и ваших коэффициентов
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Purchase Price Source */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-gray-700">
                          Откуда брать Закупочную цену (себестоимость):
                        </label>
                        <select
                          value={cfg.purchasePriceSource || "param:Цена ОПТ, RUR"}
                          onChange={(e) =>
                            updateDraftConfig(supplier, { purchasePriceSource: e.target.value })
                          }
                          className="w-full p-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold"
                        >
                          <option value="param:Цена ОПТ, RUR">
                            Параметр &lt;param name=&quot;Цена ОПТ, RUR&quot;&gt; (МДМ Опт)
                          </option>
                          <option value="price_tag">
                            Основной тег &lt;price&gt; (базовая цена из XML)
                          </option>
                          {(preview?.priceParamNames || [])
                            .filter((pName) => pName !== "Цена ОПТ, RUR")
                            .map((pName) => (
                              <option key={pName} value={`param:${pName}`}>
                                Параметр &lt;param name=&quot;{pName}&quot;&gt;
                              </option>
                            ))}
                        </select>
                        <div className="flex items-center gap-2 pt-1">
                          <span className="text-[11px] text-gray-500">
                            Доп. скидка от выбранной цены (%):
                          </span>
                          <input
                            type="number"
                            min={0}
                            max={99}
                            step={0.5}
                            value={cfg.purchaseDiscountPercent || 0}
                            onChange={(e) =>
                              updateDraftConfig(supplier, {
                                purchaseDiscountPercent: Number(e.target.value) || 0,
                              })
                            }
                            className="w-20 p-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-bold text-center"
                          />
                        </div>
                      </div>

                      {/* Selling Price Mode (Internal Coefficients vs Supplier RRC) */}
                      <div className="space-y-1.5">
                        <label className="block text-xs font-bold text-gray-700">
                          Как считать Продажную цену в калькуляторе:
                        </label>
                        <div className="space-y-2">
                          <label
                            className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                              cfg.sellingPriceMode !== "supplier_rrc"
                                ? "bg-blue-50/70 border-blue-400 text-blue-950 font-semibold"
                                : "bg-gray-50 border-gray-200 text-gray-700"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`selling_mode_${supplier.id}`}
                              checked={cfg.sellingPriceMode !== "supplier_rrc"}
                              onChange={() =>
                                updateDraftConfig(supplier, {
                                  sellingPriceMode: "company_coefficients",
                                })
                              }
                              className="mt-0.5"
                            />
                            <div>
                              <span className="font-bold block">
                                По вашим внутренним коэффициентам компании (Рекомендуется)
                              </span>
                              <span className="text-[11px] text-gray-500 font-normal">
                                В товар записывается закупочная цена (напр. 4.51 ₽), а продажную цену калькулятор умножает на ваши коэффициенты (Розница / Опт / Дизайнер).
                              </span>
                            </div>
                          </label>

                          <label
                            className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                              cfg.sellingPriceMode === "supplier_rrc"
                                ? "bg-blue-50/70 border-blue-400 text-blue-950 font-semibold"
                                : "bg-gray-50 border-gray-200 text-gray-700"
                            }`}
                          >
                            <input
                              type="radio"
                              name={`selling_mode_${supplier.id}`}
                              checked={cfg.sellingPriceMode === "supplier_rrc"}
                              onChange={() =>
                                updateDraftConfig(supplier, {
                                  sellingPriceMode: "supplier_rrc",
                                })
                              }
                              className="mt-0.5"
                            />
                            <div>
                              <span className="font-bold block">
                                Использовать розничную цену поставщика из &lt;price&gt; (РРЦ)
                              </span>
                              <span className="text-[11px] text-gray-500 font-normal">
                                Закупка берётся из «Цена ОПТ» (4.51 ₽), а для розничной продажи фиксируется цена &lt;price&gt; из XML (7.22 ₽).
                              </span>
                            </div>
                          </label>
                        </div>
                      </div>
                    </div>

                    {/* Field mapping & auto-sync options */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3 border-t border-gray-100">
                      <div>
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">
                          Поле названия карточки товара:
                        </label>
                        <select
                          value={cfg.nameSource || "name"}
                          onChange={(e) =>
                            updateDraftConfig(supplier, {
                              nameSource: e.target.value as "name" | "model",
                            })
                          }
                          className="w-full p-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold"
                        >
                          <option value="name">Полное название &lt;name&gt; (с артикулом)</option>
                          <option value="model">Модель &lt;model&gt; (без артикула в скобках)</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">
                          Категория калькулятора по умолчанию:
                        </label>
                        <select
                          value={cfg.defaultCategory || "Крепеж и метизы"}
                          onChange={(e) =>
                            updateDraftConfig(supplier, { defaultCategory: e.target.value })
                          }
                          className="w-full p-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold"
                        >
                          {allCalculatorCategories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">
                          Расписание автообновления цен:
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={cfg.autoSync !== false}
                            onChange={(e) =>
                              updateDraftConfig(supplier, { autoSync: e.target.checked })
                            }
                            className="w-4 h-4 rounded border-gray-300 text-blue-600"
                          />
                          <select
                            value={cfg.intervalMinutes || 30}
                            onChange={(e) =>
                              updateDraftConfig(supplier, {
                                intervalMinutes: Number(e.target.value) || 30,
                              })
                            }
                            disabled={cfg.autoSync === false}
                            className="flex-1 p-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-semibold disabled:opacity-50"
                          >
                            <option value={30}>Каждые 30 минут (как у МДМ)</option>
                            <option value={60}>Каждый час</option>
                            <option value={360}>Каждые 6 часов</option>
                            <option value={1440}>Раз в сутки</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-2">
                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cfg.onlyUpdatePricesOnSync !== false}
                          onChange={(e) =>
                            updateDraftConfig(supplier, {
                              onlyUpdatePricesOnSync: e.target.checked,
                            })
                          }
                          className="w-4 h-4 rounded border-gray-300 text-blue-600"
                        />
                        <span>
                          При повторной синхронизации обновлять только цены и остатки (не затирать ручные правки названий и синонимов Базиса)
                        </span>
                      </label>

                      <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cfg.cleanBrandCountry !== false}
                          onChange={(e) =>
                            updateDraftConfig(supplier, {
                              cleanBrandCountry: e.target.checked,
                            })
                          }
                          className="w-4 h-4 rounded border-gray-300 text-blue-600"
                        />
                        <span>Очищать страну из бренда («Permo (Италия)» → «Permo»)</span>
                      </label>
                    </div>
                  </div>

                  {/* Step 3: Category Filter & Mapping (Shown when preview has categories) */}
                  {preview && preview.categories && preview.categories.length > 0 && (
                    <div className="bg-white p-4 rounded-2xl border border-gray-200/80 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                            <Layers className="w-4 h-4 text-blue-600" />
                            3. Сопоставление разделов XML с категориями калькулятора ({preview.categories.length})
                          </h4>
                          <p className="text-[11px] text-gray-500">
                            Отметьте разделы поставщика, которые нужно загружать в каталог, и выберите для каждого категорию калькулятора (если ни один не отмечен — загружаются все).
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={categorySearchQuery[supplier.id] || ""}
                            onChange={(e) =>
                              setCategorySearchQuery((prev) => ({
                                ...prev,
                                [supplier.id]: e.target.value,
                              }))
                            }
                            placeholder="Поиск раздела..."
                            className="p-1.5 px-2.5 bg-gray-50 border border-gray-200 rounded-lg text-xs"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              updateDraftConfig(supplier, {
                                enabledCategoryIds: preview.categories.map((c) => String(c.id)),
                              })
                            }
                            className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            Выбрать все
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateDraftConfig(supplier, {
                                enabledCategoryIds: [],
                              })
                            }
                            className="px-2.5 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-[11px] font-bold cursor-pointer"
                          >
                            Сбросить фильтр
                          </button>
                        </div>
                      </div>

                      <div className="max-h-[440px] overflow-y-auto border border-gray-100 rounded-xl divide-y divide-gray-100">
                        {preview.categories
                          .filter(
                            (c) =>
                              !catQuery ||
                              c.fullPath.toLowerCase().includes(catQuery) ||
                              (c.name && c.name.toLowerCase().includes(catQuery)) ||
                              c.id.toLowerCase().includes(catQuery)
                          )
                          .map((cat) => {
                            const enabledList = cfg.enabledCategoryIds || [];
                            const isChecked =
                              enabledList.length === 0 || enabledList.includes(String(cat.id));
                            const mappedCat =
                              cfg.categoryMapping?.[cat.id] ||
                              cat.suggestedCategory ||
                              cfg.defaultCategory ||
                              "Крепеж и метизы";

                            const pathSegments = (cat.fullPath || cat.name || "")
                              .split(" / ")
                              .map((s) => s.trim())
                              .filter(Boolean);
                            const leafCategoryName =
                              pathSegments.length > 0
                                ? pathSegments[pathSegments.length - 1]
                                : cat.name || cat.fullPath;
                            const parentSegments =
                              pathSegments.length > 1 ? pathSegments.slice(0, -1) : [];

                            return (
                              <div
                                key={cat.id}
                                className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 hover:bg-gray-50/90 text-xs transition-colors"
                              >
                                <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => {
                                      const currentList =
                                        enabledList.length === 0
                                          ? preview.categories.map((c) => String(c.id))
                                          : enabledList;
                                      const nextList = currentList.includes(String(cat.id))
                                        ? currentList.filter((id) => id !== String(cat.id))
                                        : [...currentList, String(cat.id)];
                                      updateDraftConfig(supplier, {
                                        enabledCategoryIds: nextList,
                                      });
                                    }}
                                    className="w-4 h-4 mt-0.5 rounded border-gray-300 text-blue-600 shrink-0"
                                  />
                                  <div className="min-w-0 flex-1 space-y-1">
                                    {/* Prominent Final (Leaf) Category + Counts */}
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-extrabold text-gray-900 text-xs sm:text-sm break-words whitespace-normal">
                                        {leafCategoryName}
                                      </span>
                                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-extrabold shrink-0">
                                        {cat.offersCount} тов.
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 text-[10px] font-mono shrink-0">
                                        ID: {cat.id}
                                      </span>
                                    </div>

                                    {/* Complete Untruncated Breadcrumb Path */}
                                    {parentSegments.length > 0 && (
                                      <div className="text-[11px] text-gray-500 break-words whitespace-normal leading-relaxed">
                                        <span className="text-gray-400 font-medium">Полный путь: </span>
                                        {parentSegments.map((seg, idx) => (
                                          <React.Fragment key={idx}>
                                            <span>{seg}</span>
                                            <span className="mx-1 text-gray-300">/</span>
                                          </React.Fragment>
                                        ))}
                                        <span className="font-bold text-gray-800 bg-amber-50/80 px-1.5 py-0.5 rounded border border-amber-200/60">
                                          {leafCategoryName}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </label>

                                <div className="flex items-center gap-2 shrink-0 pl-6 lg:pl-0">
                                  <span className="text-[11px] text-gray-400 whitespace-nowrap">
                                    → В калькулятор:
                                  </span>
                                  <select
                                    value={mappedCat}
                                    onChange={(e) => {
                                      const nextMap = {
                                        ...(cfg.categoryMapping || {}),
                                        [cat.id]: e.target.value,
                                      };
                                      updateDraftConfig(supplier, { categoryMapping: nextMap });
                                    }}
                                    className="p-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold text-blue-700"
                                  >
                                    {allCalculatorCategories.map((calcCat) => (
                                      <option key={calcCat} value={calcCat}>
                                        {calcCat}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>
                  )}

                  {/* Step 4: Live Preview of Parsed Cards (How they look in Calculator) */}
                  {preview && preview.sampleOffers && preview.sampleOffers.length > 0 && (
                    <div className="bg-white p-4 rounded-2xl border border-gray-200/80 space-y-3">
                      <h4 className="text-xs font-extrabold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                        <Package className="w-4 h-4 text-blue-600" />
                        Предпросмотр карточек товаров (как данные из XML ложатся в поля калькулятора)
                      </h4>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {preview.sampleOffers.slice(0, 4).map((offer) => {
                          let previewPurchase = offer.retailPrice;
                          if ((cfg.purchasePriceSource || "").startsWith("param:")) {
                            const key = (cfg.purchasePriceSource || "").slice("param:".length);
                            if (offer.priceParams?.[key] !== undefined) {
                              previewPurchase = offer.priceParams[key];
                            }
                          }
                          if (cfg.purchaseDiscountPercent && cfg.purchaseDiscountPercent > 0) {
                            previewPurchase = Number(
                              (previewPurchase * (1 - cfg.purchaseDiscountPercent / 100)).toFixed(2)
                            );
                          }
                          const xmlCatObj = preview.categories.find(
                            (c) => String(c.id) === String(offer.categoryId)
                          );
                          const mappedCategory =
                            cfg.categoryMapping?.[offer.categoryId] ||
                            xmlCatObj?.suggestedCategory ||
                            cfg.defaultCategory ||
                            "Крепеж и метизы";
                          const displayBrand =
                            cfg.cleanBrandCountry !== false
                              ? offer.cleanBrand || offer.vendor
                              : offer.vendor;
                          const displayName =
                            cfg.nameSource === "model" && offer.model ? offer.model : offer.name;

                          return (
                            <div
                              key={offer.offerId}
                              className="flex gap-3 p-3 rounded-xl border border-gray-200 bg-gray-50/60 text-xs"
                            >
                              {offer.pictures?.[0] ? (
                                <img
                                  src={offer.pictures[0]}
                                  alt={displayName}
                                  className="w-16 h-16 rounded-lg object-contain bg-white border border-gray-200 shrink-0 p-1"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <div className="w-16 h-16 rounded-lg bg-gray-200 flex items-center justify-center text-gray-400 shrink-0">
                                  <Package className="w-6 h-6" />
                                </div>
                              )}
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">
                                    В калькулятор: {mappedCategory}
                                  </span>
                                  {displayBrand && (
                                    <span className="px-2 py-0.5 rounded bg-gray-200 text-gray-800 font-bold text-[10px]">
                                      Бренд: {displayBrand}
                                    </span>
                                  )}
                                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold text-[10px]">
                                    Ед.: {offer.unit}
                                  </span>
                                </div>
                                {xmlCatObj?.fullPath && (
                                  <p className="text-[11px] text-gray-500 break-words whitespace-normal leading-snug">
                                    Раздел XML:{" "}
                                    <span className="font-semibold text-gray-700">
                                      {xmlCatObj.fullPath}
                                    </span>
                                  </p>
                                )}
                                <p className="font-bold text-gray-900 break-words whitespace-normal">
                                  {displayName}
                                </p>
                                <p className="text-[11px] text-gray-500">
                                  Артикул (Базис/1С):{" "}
                                  <strong className="text-gray-800">
                                    {[offer.vendorCode, offer.offerId].filter(Boolean).join(", ")}
                                  </strong>
                                </p>
                                <div className="flex items-center justify-between pt-1 border-t border-gray-200/70">
                                  <span>
                                    Закупка:{" "}
                                    <strong className="text-emerald-700 font-extrabold">
                                      {previewPurchase} ₽
                                    </strong>
                                  </span>
                                  <span className="text-[11px] text-gray-500">
                                    РРЦ XML: <strong>{offer.retailPrice} ₽</strong>
                                  </span>
                                  {offer.url && (
                                    <a
                                      href={offer.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-0.5 text-blue-600 hover:underline text-[11px]"
                                    >
                                      <span>Сайт</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Step 5: Action Buttons */}
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleRunXmlSync(supplier)}
                        disabled={isSyncing}
                        className="px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white rounded-xl text-xs font-extrabold shadow-sm flex items-center gap-2 disabled:opacity-50 transition-all cursor-pointer"
                      >
                        <RefreshCw className={`w-4 h-4 ${isSyncing ? "animate-spin" : ""}`} />
                        <span>
                          {isSyncing ? "Синхронизация..." : "Синхронизировать каталог сейчас"}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleSaveXmlConfig(supplier)}
                        className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-2xs transition-all cursor-pointer"
                      >
                        Сохранить настройки
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteSupplierXmlProducts(supplier)}
                      disabled={isDeletingProds}
                      className="px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-xl text-xs font-bold transition-all disabled:opacity-50 cursor-pointer"
                    >
                      {isDeletingProds ? "Удаление..." : "Удалить XML-товары поставщика"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
