import { useState, useEffect } from "react";
import { 
  Globe, 
  Copy, 
  Check, 
  Phone, 
  Mail, 
  MapPin, 
  MessageSquare, 
  ExternalLink, 
  Info,
  Layers,
  Sparkles,
  MousePointerClick,
  Server,
  ArrowRight,
  Package,
  Search
} from "lucide-react";
import { transliterate } from "../../lib/utils";

interface LandingPageConfig {
  enabled: boolean;
  alias: string;
  title: string;
  description: string;
  welcomeText: string;
  heroBackground: string;
  phone: string;
  email: string;
  address: string;
  telegram: string;
  whatsapp: string;
  visibleCategories: string[];
  hiddenProductIds?: string[];
  showPromoSection?: boolean;
  promoDisplayType?: "slider" | "category";
  customDomain?: string;
  notificationEmail?: string;
}

interface LandingSettingsViewProps {
  companyData: any;
  setCompanyData: React.Dispatch<React.SetStateAction<any>>;
  productCategories: string[];
  catalogProducts?: any[];
  onSaveSettings: (silent?: boolean, overrides?: any) => Promise<void>;
  showAlert: (title: string, message: string) => void;
}

const GRADIENT_PRESETS = [
  { id: "blue-indigo", name: "Синий Индиго", class: "bg-gradient-to-r from-blue-600 to-indigo-700" },
  { id: "emerald-teal", name: "Изумрудный Чай", class: "bg-gradient-to-r from-emerald-600 to-teal-700" },
  { id: "slate-gray", name: "Благородный Грифельный", class: "bg-gradient-to-r from-slate-700 to-slate-900" },
  { id: "orange-rose", name: "Теплый Оранжевый", class: "bg-gradient-to-r from-orange-500 to-rose-600" },
  { id: "purple-violet", name: "Королевский Фиолетовый", class: "bg-gradient-to-r from-purple-600 to-violet-800" },
];

export function LandingSettingsView({
  companyData,
  setCompanyData,
  productCategories,
  catalogProducts = [],
  onSaveSettings,
  showAlert,
}: LandingSettingsViewProps) {
  const [copied, setCopied] = useState(false);
  const [cnameCopied, setCnameCopied] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [activeTabCat, setActiveTabCat] = useState<string>("");

  const landingConfig: LandingPageConfig = {
    enabled: false,
    alias: "",
    title: "",
    description: "",
    welcomeText: "",
    heroBackground: "blue-indigo",
    phone: "",
    email: "",
    address: "",
    telegram: "",
    whatsapp: "",
    visibleCategories: [],
    hiddenProductIds: [],
    showPromoSection: false,
    promoDisplayType: "slider",
    customDomain: "",
    notificationEmail: "",
    ...(companyData?.landingPage || {}),
  };

  const validCategories = productCategories.filter(cat => cat !== "Кромочные материалы" && cat !== "Кромка" && cat !== "Акционные товары");
  const currentActiveTab = activeTabCat || validCategories[0] || "";

  const hiddenSet = new Set(landingConfig.hiddenProductIds || []);

  const handleUpdateConfig = (updates: Partial<LandingPageConfig>) => {
    setCompanyData((prev: any) => ({
      ...prev,
      landingPage: {
        ...landingConfig,
        ...updates,
      },
    }));
  };

  const sanitizeAlias = (val: string) => {
    return val
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-+/g, "-");
  };

  const handleAliasChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const sanitized = sanitizeAlias(e.target.value);
    handleUpdateConfig({ alias: sanitized });
  };

  const handleDomainChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleUpdateConfig({ customDomain: e.target.value.toLowerCase().trim() });
  };

  const handleToggleCategory = (category: string) => {
    const current = landingConfig.visibleCategories || [];
    const next = current.includes(category)
      ? current.filter((c) => c !== category)
      : [...current, category];
    handleUpdateConfig({ visibleCategories: next });
  };

  const handleToggleProduct = (productId: string) => {
    const nextHidden = new Set(hiddenSet);
    if (nextHidden.has(productId)) {
      nextHidden.delete(productId);
    } else {
      nextHidden.add(productId);
    }
    handleUpdateConfig({ hiddenProductIds: Array.from(nextHidden) });
  };

  const handleSelectAllInCategory = (category: string, selectAll: boolean) => {
    const prods = catalogProducts.filter(p => p.category === category);
    const nextHidden = new Set(hiddenSet);
    prods.forEach(p => {
      if (selectAll) {
        nextHidden.delete(String(p.id));
      } else {
        nextHidden.add(String(p.id));
      }
    });
    handleUpdateConfig({ hiddenProductIds: Array.from(nextHidden) });
  };

  const handleSave = async () => {
    try {
      setIsSaving(true);
      await onSaveSettings(false, {
        landingPage: landingConfig
      });
    } finally {
      setIsSaving(false);
    }
  };

  const currentHost = typeof window !== "undefined" ? window.location.host : "mebel-plan.ru";
  const currentOrigin = typeof window !== "undefined" ? window.location.origin : "https://mebel-plan.ru";
  const companySlug = companyData?.name ? transliterate(companyData.name) : (companyData?.id || "company");
  const effectiveAlias = landingConfig.alias || "catalog";
  const publicUrl = landingConfig.customDomain 
    ? (landingConfig.customDomain.startsWith('http') ? landingConfig.customDomain : `https://${landingConfig.customDomain}`)
    : `${currentOrigin}/${companySlug}/${effectiveAlias}`;

  const handleCopyLink = (urlToCopy: string, msg: string) => {
    navigator.clipboard.writeText(urlToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    showAlert("Ссылка скопирована", msg);
  };

  const handleCopyCnameValue = () => {
    navigator.clipboard.writeText(currentHost);
    setCnameCopied(true);
    setTimeout(() => setCnameCopied(false), 2000);
    showAlert("Скопировано", `Значение CNAME-записи (${currentHost}) скопировано в буфер обмена`);
  };

  useEffect(() => {
    const updates: Partial<LandingPageConfig> = {};
    let hasUpdates = false;
    if (!landingConfig.title && companyData?.name) {
      updates.title = `Каталог товаров ${companyData.name}`;
      hasUpdates = true;
    }
    if (!landingConfig.phone && companyData?.phone) {
      updates.phone = companyData.phone;
      hasUpdates = true;
    }
    if (!landingConfig.address && companyData?.city) {
      updates.address = companyData.city;
      hasUpdates = true;
    }
    if (hasUpdates) {
      handleUpdateConfig(updates);
    }
  }, [companyData]);

  return (
    <div className="space-y-8 animate-in fade-in duration-300 max-w-7xl mx-auto">
      {/* Header and Toggle */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-gray-100">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-blue-600">
            <Globe className="w-5 h-5" />
            <span className="font-extrabold text-xs uppercase tracking-wider">Внешний модуль продаж</span>
          </div>
          <h3 className="text-xl font-bold text-gray-900">Внешняя страница компании (Каталог-Заказ)</h3>
          <p className="text-sm text-gray-500 max-w-3xl">
            Настройте персональную страницу-витрину для ваших розничных покупателей. Клиенты смогут изучать товары, добавлять их в корзину и моментально отправлять заявки. Теперь вы можете выбирать не только целые категории, но и отмечать конкретные товары внутри каждой категории.
          </p>
        </div>

        <div className="flex items-center gap-3 bg-gray-50 px-4 py-3 rounded-2xl border border-gray-100 self-start md:self-center select-none shrink-0">
          <span className="text-sm font-bold text-gray-700">Опубликовать в сети:</span>
          <button
            onClick={() => handleUpdateConfig({ enabled: !landingConfig.enabled })}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
              landingConfig.enabled ? "bg-green-500" : "bg-gray-200"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                landingConfig.enabled ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>
      </div>

      {landingConfig.enabled && (
        <div className="bg-emerald-50 border border-emerald-100 p-5 rounded-2xl space-y-4">
          <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex gap-3">
              <div className="p-2 bg-emerald-500 text-white rounded-xl shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-emerald-900 text-sm">Витрина активна и доступна покупателям:</div>
                <a 
                  href={publicUrl} 
                  target="_blank" 
                  rel="noreferrer" 
                  className="text-base text-emerald-700 hover:text-emerald-900 font-extrabold break-all flex items-center gap-1.5 mt-0.5"
                >
                  {publicUrl}
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </a>
              </div>
            </div>
            <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
              <button
                onClick={() => handleCopyLink(publicUrl, "Ссылка на онлайн-витрину скопирована")}
                className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-emerald-100 text-emerald-800 font-bold rounded-xl border border-emerald-200 shadow-sm transition-all text-xs active:scale-95"
              >
                {copied ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                {copied ? "Скопировано!" : "Копировать ссылку"}
              </button>
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="flex-1 md:flex-none flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-sm transition-all text-xs active:scale-95"
              >
                <MousePointerClick className="w-4 h-4" />
                Открыть витрину
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Main Settings Form */}
      <div className="space-y-6 max-w-4xl mx-auto">
        {/* Block 1: General, Branding & Alias */}
        <div className="bg-gray-50/50 p-6 rounded-3xl border border-gray-100 space-y-6">
          <h4 className="font-bold text-gray-900 flex items-center gap-2">
            <span className="w-1.5 h-6 bg-blue-600 rounded-full" />
            Основная информация и брендинг
          </h4>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-black uppercase text-gray-500 tracking-wider mb-1.5">
                Название страницы витрины (адрес)
              </label>
              <div className="flex rounded-xl shadow-sm">
                <span className="inline-flex items-center px-3.5 rounded-l-xl border border-r-0 border-gray-300 bg-gray-100 text-gray-600 text-xs font-mono font-bold shrink-0">
                  {currentHost}/{companySlug}/
                </span>
                <input
                  type="text"
                  value={landingConfig.alias || ""}
                  onChange={handleAliasChange}
                  placeholder="catalog"
                  className="block w-full min-w-0 flex-1 rounded-none rounded-r-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:ring-blue-500 font-mono font-bold text-gray-900 bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-black uppercase text-gray-500 tracking-wider mb-2">
                Заголовок витрины
              </label>
              <input
                type="text"
                value={landingConfig.title || ""}
                onChange={(e) => handleUpdateConfig({ title: e.target.value })}
                placeholder="Салон мебели"
                className="block w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:ring-blue-500 bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase text-gray-500 tracking-wider mb-2">
                Краткое описание
              </label>
              <textarea
                rows={2}
                value={landingConfig.description || ""}
                onChange={(e) => handleUpdateConfig({ description: e.target.value })}
                placeholder="Лучшие модульные кухни и мебель..."
                className="block w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:ring-blue-500 bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase text-gray-500 tracking-wider mb-2">
                Приветственное сообщение
              </label>
              <textarea
                rows={3}
                value={landingConfig.welcomeText || ""}
                onChange={(e) => handleUpdateConfig({ welcomeText: e.target.value })}
                placeholder="Добро пожаловать в наш онлайн-каталог..."
                className="block w-full rounded-xl border border-gray-300 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:ring-blue-500 bg-white"
              />
            </div>

            <div>
              <label className="block text-xs font-black uppercase text-gray-500 tracking-wider mb-2">
                Стиль шапки (Hero градиент)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {GRADIENT_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleUpdateConfig({ heroBackground: p.id })}
                    className={`h-14 rounded-xl flex flex-col items-center justify-between p-2 text-[9px] font-bold text-white transition-all active:scale-95 border-2 ${p.class} ${
                      landingConfig.heroBackground === p.id ? "border-blue-600 scale-105 ring-2 ring-blue-500/30" : "border-transparent"
                    }`}
                  >
                    <span>{p.name.split(" ")[0]}</span>
                    {landingConfig.heroBackground === p.id && <Check className="w-3 h-3 self-end" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Block 2: Contacts & Notifications */}
        <div className="bg-gray-50/50 p-6 rounded-3xl border border-gray-100 space-y-6">
          <h4 className="font-bold text-gray-900 flex items-center gap-2">
            <span className="w-1.5 h-6 bg-indigo-600 rounded-full" />
            Контакты и уведомления о заказах
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-black uppercase text-gray-500 tracking-wider mb-1.5">Телефон</label>
              <input
                type="text"
                value={landingConfig.phone || ""}
                onChange={(e) => handleUpdateConfig({ phone: e.target.value })}
                placeholder="+7 (999) 123-45-67"
                className="block w-full rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-black uppercase text-gray-500 tracking-wider mb-1.5">Email</label>
              <input
                type="email"
                value={landingConfig.email || ""}
                onChange={(e) => handleUpdateConfig({ email: e.target.value })}
                placeholder="sales@company.ru"
                className="block w-full rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-black uppercase text-gray-500 tracking-wider mb-1.5">
              E-mail для получения заявок с витрины
            </label>
            <input
              type="email"
              value={landingConfig.notificationEmail || ""}
              onChange={(e) => handleUpdateConfig({ notificationEmail: e.target.value })}
              placeholder="manager@company.ru"
              className="block w-full rounded-xl border border-gray-300 px-3 py-2 text-sm bg-white font-medium"
            />
            <p className="mt-1 text-[11px] text-gray-400">
              На этот адрес будут приходить уведомления о новых заказах из корзины.
            </p>
          </div>
        </div>

        {/* Block 3: Catalog Sections & Specific Product Selection */}
        <div className="bg-gray-50/50 p-6 rounded-3xl border border-gray-100 space-y-6 flex flex-col">
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-gray-900 flex items-center gap-2">
                  <Layers className="w-5 h-5 text-blue-600" />
                  Разделы и точечный выбор товаров
                </h4>
                <span className="text-xs font-mono font-bold text-blue-600 bg-blue-50 px-2.5 py-1 rounded-xl">
                  {catalogProducts.length} товаров в каталоге
                </span>
              </div>
              <p className="text-xs text-gray-500 leading-relaxed">
                Включите нужные разделы и выбирайте конкретные товары внутри каждой категории, которые будут показаны клиентам.
              </p>
            </div>

            {/* Promo Section Toggle Card */}
            <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-600" />
                  <span className="text-xs font-bold text-amber-950">Раздел «Акционные товары»</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleUpdateConfig({ showPromoSection: !landingConfig.showPromoSection })}
                  className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${
                    landingConfig.showPromoSection ? "bg-amber-500" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                      landingConfig.showPromoSection ? "translate-x-5" : "translate-x-1"
                    }`}
                  />
                </button>
              </div>

              {landingConfig.showPromoSection && (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleUpdateConfig({ promoDisplayType: "slider" })}
                    className={`px-3 py-2 rounded-xl text-[10px] font-bold border transition-all ${
                      landingConfig.promoDisplayType === "slider"
                        ? "bg-white border-amber-500 text-amber-800 shadow-xs"
                        : "bg-amber-100/50 border-transparent text-amber-700 hover:bg-amber-100"
                    }`}
                  >
                    Слайдер в сайдбаре
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateConfig({ promoDisplayType: "category" })}
                    className={`px-3 py-2 rounded-xl text-[10px] font-bold border transition-all ${
                      landingConfig.promoDisplayType === "category"
                        ? "bg-white border-amber-500 text-amber-800 shadow-xs"
                        : "bg-amber-100/50 border-transparent text-amber-700 hover:bg-amber-100"
                    }`}
                  >
                    Обычная категория
                  </button>
                </div>
              )}
            </div>

            {/* Categories Selector Tabs */}
            <div className="space-y-3">
              <label className="block text-xs font-black uppercase text-gray-500 tracking-wider">
                Категории каталога и товары в них:
              </label>

              {validCategories.length === 0 ? (
                <div className="p-8 text-center bg-white rounded-2xl border border-gray-200 text-gray-400 text-xs">
                  В каталоге пока нет добавленных категорий. Добавьте товары в разделе «Каталог».
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Category Pills / Buttons */}
                  <div className="flex flex-wrap gap-2">
                    {validCategories.map(cat => {
                      const isCatSelected = (landingConfig.visibleCategories || []).includes(cat);
                      const isTabActive = currentActiveTab === cat;
                      const prodsInCat = catalogProducts.filter(p => p.category === cat);
                      const visibleProdsCount = prodsInCat.filter(p => !hiddenSet.has(String(p.id))).length;

                      return (
                        <div
                          key={cat}
                          className={`flex items-center gap-1.5 pl-3 pr-2 py-2 rounded-2xl border transition-all cursor-pointer ${
                            isTabActive
                              ? "bg-slate-900 text-white border-slate-900 shadow-md"
                              : isCatSelected
                              ? "bg-blue-50 text-blue-900 border-blue-200 hover:bg-blue-100/80"
                              : "bg-white text-gray-600 border-gray-200 hover:bg-gray-100"
                          }`}
                          onClick={() => setActiveTabCat(cat)}
                        >
                          <span className="text-xs font-bold">{cat}</span>
                          <span className={`px-1.5 py-0.5 rounded-lg text-[9px] font-mono font-bold ${
                            isTabActive ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
                          }`}>
                            {visibleProdsCount}/{prodsInCat.length}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleCategory(cat);
                            }}
                            className={`w-5 h-5 rounded-lg flex items-center justify-center transition-colors ml-1 ${
                              isCatSelected ? "bg-blue-600 text-white" : "bg-gray-200 hover:bg-gray-300 text-gray-600"
                            }`}
                            title={isCatSelected ? "Категория включена на витрине" : "Категория скрыта на витрине"}
                          >
                            {isCatSelected && <Check className="w-3 h-3" />}
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  {/* Active Category Product Picker Subpanel (Wider Area) */}
                  {currentActiveTab && (
                    <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-sm space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-gray-100">
                        <div className="flex items-center gap-2">
                          <Package className="w-4 h-4 text-blue-600" />
                          <span className="text-xs font-black text-gray-900 uppercase">
                            Товары в категории: «{currentActiveTab}»
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleSelectAllInCategory(currentActiveTab, true)}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold transition-colors"
                          >
                            Выбрать все
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSelectAllInCategory(currentActiveTab, false)}
                            className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 text-[10px] font-bold transition-colors"
                          >
                            Снять все
                          </button>
                        </div>
                      </div>

                      {/* Products List with Checkboxes */}
                      <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                        {catalogProducts.filter(p => p.category === currentActiveTab).length === 0 ? (
                          <div className="py-6 text-center text-gray-400 text-xs">
                            В этой категории нет созданных товаров.
                          </div>
                        ) : (
                          catalogProducts
                            .filter(p => p.category === currentActiveTab)
                            .map((p) => {
                              const pId = String(p.id);
                              const isVisible = !hiddenSet.has(pId);
                              return (
                                <div
                                  key={pId}
                                  onClick={() => handleToggleProduct(pId)}
                                  className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-medium cursor-pointer transition-all ${
                                    isVisible
                                      ? "bg-blue-50/40 border-blue-200/80 text-gray-900"
                                      : "bg-gray-50/50 border-gray-200 text-gray-400 line-through"
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <div className={`w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                                      isVisible ? "bg-blue-600 border-blue-600 text-white" : "border-gray-300 bg-white"
                                    }`}>
                                      {isVisible && <Check className="w-3 h-3" />}
                                    </div>
                                    <span className="truncate font-bold flex-1">{p.name}</span>
                                    {p.article && <span className="text-[10px] text-gray-400 font-mono shrink-0">[{p.article}]</span>}
                                  </div>
                                  <span className="font-mono font-bold text-gray-700 shrink-0 ml-2">
                                    {p.price ? `${p.price} ₽` : ""}
                                  </span>
                                </div>
                              );
                            })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

      {/* Save Button */}
      <div className="pt-6 border-t border-gray-100 flex justify-end">
        <button
          onClick={handleSave}
          disabled={isSaving}
          className="px-9 py-3.5 bg-blue-600 text-white font-bold rounded-2xl hover:bg-blue-700 shadow-xl shadow-blue-200/80 transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed text-sm cursor-pointer"
        >
          {isSaving ? (
            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
          ) : (
            <CheckCircle2 className="w-5 h-5" />
          )}
          {isSaving ? "Сохранение..." : "Сохранить параметры витрины"}
        </button>
      </div>
    </div>
  );
}

function CheckCircle2(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}
