import React, { useState, useEffect } from 'react';
import {
  Box,
  Code,
  Copy,
  Check,
  Wrench,
  Package,
  Shield,
  Sliders,
  ExternalLink,
  Sparkles,
  Monitor,
  Layers,
} from 'lucide-react';
import {
  ConstructorCompanySettings,
  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS,
} from './constructorPresets';
import { CatalogProductPicker, CatalogProductOption } from './CatalogProductPicker';

interface Constructor3DSettingsTabProps {
  companyData: any;
  setCompanyData: React.Dispatch<React.SetStateAction<any>>;
  catalogProducts?: CatalogProductOption[];
  onSaveSettings: (isAutoSave?: boolean, overrides?: any) => Promise<void> | void;
  showAlert: (title: string, message: string) => void;
}

export const Constructor3DSettingsTab: React.FC<Constructor3DSettingsTabProps> = ({
  companyData,
  setCompanyData,
  catalogProducts = [],
  onSaveSettings,
}) => {
  const [formData, setFormData] = useState<ConstructorCompanySettings>({
    ...DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS,
    ...(companyData?.constructor3dSettings || {}),
  });
  const [copiedKind, setCopiedKind] = useState<string | null>(null);

  useEffect(() => {
    setFormData({
      ...DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS,
      ...(companyData?.constructor3dSettings || {}),
    });
  }, [companyData?.id, companyData?.constructor3dSettings]);

  const companyAliasOrId = companyData?.alias || companyData?.id || 'demo';
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const widgetUrl = `${baseUrl}/widget/3d-constructor?company=${companyAliasOrId}`;

  const iframeSnippet = `<iframe 
  src="${widgetUrl}" 
  width="100%" 
  height="750px" 
  style="border: none; border-radius: 16px; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.1);" 
  allow="fullscreen; autoplay" 
  title="3D Конструктор кухни">
</iframe>`;

  const scriptSnippet = `<script src="${baseUrl}/widget-loader.js" data-company="${companyAliasOrId}" async></script>
<div id="kitchen-3d-constructor-widget"></div>`;

  const updateFields = (patch: Partial<ConstructorCompanySettings>) => {
    setFormData((prev) => {
      const updated = { ...prev, ...patch };
      setCompanyData((cPrev: any) => ({
        ...cPrev,
        constructor3dSettings: updated,
      }));
      return updated;
    });
  };

  const handleProductPick = (
    idField: keyof ConstructorCompanySettings,
    nameField: keyof ConstructorCompanySettings,
    fallbackName: string,
    picked: { id?: string; name: string } | null
  ) => {
    if (!picked) {
      updateFields({
        [idField]: null,
        [nameField]: fallbackName,
      } as Partial<ConstructorCompanySettings>);
      return;
    }
    updateFields({
      [idField]: picked.id ?? null,
      [nameField]: picked.name,
    } as Partial<ConstructorCompanySettings>);
  };

  const handleCopy = (text: string, kind: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKind(kind);
    setTimeout(() => setCopiedKind(null), 2000);
  };

  const boundCount = [
    formData.overlayHingeProductId,
    formData.halfOverlayHingeProductId,
    formData.insetHingeProductId,
    formData.cornerHingeProductId,
    formData.concealedDrawerProductId,
    formData.tandemboxDrawerProductId,
    formData.ballBearingDrawerProductId || formData.telescopicDrawerProductId,
    formData.pushOpenDrawerProductId,
    formData.gasLiftProductId,
    formData.aventosHfProductId,
    formData.aventosHkProductId,
    formData.defaultLegProductId,
    formData.defaultHandleProductId,
    formData.defaultSinkDripTrayProductId,
    formData.defaultOvenThermalStripsProductId,
  ].filter(Boolean).length;

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Tab Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-gray-100">
        <div>
          <h3 className="text-xl font-bold text-gray-900 font-sans flex items-center gap-2">
            <Box className="w-5 h-5 text-blue-600" />
            <span>Настройки 3D Конструктора и Виджет на сайт</span>
          </h3>
          <p className="text-xs text-gray-500 mt-1 font-sans">
            Выберите реальные товары из вашего каталога для фурнитуры — при оформлении заказа из 3D-конструктора или виджета в расчёт подставятся именно они с актуальными ценами.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-3 py-1.5 rounded-xl">
            Привязано к каталогу: <strong className="text-slate-900">{boundCount}</strong> · Всего товаров: <strong className="text-slate-900">{catalogProducts.length}</strong>
          </span>
          <button
            type="button"
            onClick={() => onSaveSettings(false, { constructor3dSettings: formData })}
            className="px-4 py-2 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 transition-all flex items-center gap-1.5 shadow-md shadow-blue-100 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            Сохранить изменения
          </button>
        </div>
      </div>

      {/* SECTION 1: Hardware & Catalog Mappings */}
      <div className="space-y-6">
        <h4 className="text-sm font-bold text-gray-800 uppercase tracking-wider font-sans flex items-center gap-2">
          <Sliders className="w-4 h-4 text-purple-600" />
          <span>1. Привязка фурнитуры и комплектующих из каталога</span>
        </h4>

        {/* 1. Hinge Models */}
        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
            <Wrench className="w-4 h-4 text-purple-600" />
            <span>Петли дверных фасадов</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <CatalogProductPicker
              label="Петли накладные (стандарт)"
              catalogProducts={catalogProducts}
              selectedProductId={formData.overlayHingeProductId}
              selectedProductName={formData.overlayHingeProductName}
              preferredCategories={['Петли']}
              preferredKeywords={['петл', 'накладн']}
              onSelect={(p) =>
                handleProductPick(
                  'overlayHingeProductId',
                  'overlayHingeProductName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.overlayHingeProductName,
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Петли полунакладные"
              catalogProducts={catalogProducts}
              selectedProductId={formData.halfOverlayHingeProductId}
              selectedProductName={formData.halfOverlayHingeProductName}
              preferredCategories={['Петли']}
              preferredKeywords={['петл', 'полунаклад']}
              onSelect={(p) =>
                handleProductPick(
                  'halfOverlayHingeProductId',
                  'halfOverlayHingeProductName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.halfOverlayHingeProductName,
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Петли вкладные"
              catalogProducts={catalogProducts}
              selectedProductId={formData.insetHingeProductId}
              selectedProductName={formData.insetHingeProductName}
              preferredCategories={['Петли']}
              preferredKeywords={['петл', 'вкладн']}
              onSelect={(p) =>
                handleProductPick(
                  'insetHingeProductId',
                  'insetHingeProductName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.insetHingeProductName,
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Петли угловые (45°/90°/175°)"
              catalogProducts={catalogProducts}
              selectedProductId={formData.cornerHingeProductId}
              selectedProductName={formData.cornerHingeProductName}
              preferredCategories={['Петли']}
              preferredKeywords={['петл', 'углов', '45', '90', '165', '175']}
              onSelect={(p) =>
                handleProductPick(
                  'cornerHingeProductId',
                  'cornerHingeProductName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.cornerHingeProductName,
                  p
                )
              }
            />
          </div>
        </div>

        {/* 2. Drawer Systems */}
        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
            <Package className="w-4 h-4 text-purple-600" />
            <span>Системы выдвижения ящиков</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <CatalogProductPicker
              label="Скрытого монтажа (BOYARD/Blum/Hettich)"
              catalogProducts={catalogProducts}
              selectedProductId={formData.concealedDrawerProductId}
              selectedProductName={formData.concealedDrawerProductName}
              preferredCategories={['Системы выдвижения']}
              preferredKeywords={['направляющ', 'скрыт', 'b-slide', 'tandem']}
              onSelect={(p) =>
                handleProductPick(
                  'concealedDrawerProductId',
                  'concealedDrawerProductName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.concealedDrawerProductName,
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Тандембоксы (металл. боковины с доводчиком)"
              catalogProducts={catalogProducts}
              selectedProductId={formData.tandemboxDrawerProductId}
              selectedProductName={formData.tandemboxDrawerProductName}
              preferredCategories={['Системы выдвижения']}
              preferredKeywords={['тандем', 'бокс', 'ящик', 'swimbox', 'start']}
              onSelect={(p) =>
                handleProductPick(
                  'tandemboxDrawerProductId',
                  'tandemboxDrawerProductName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.tandemboxDrawerProductName,
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Роликовые / Шариковые направляющие"
              catalogProducts={catalogProducts}
              selectedProductId={formData.ballBearingDrawerProductId || formData.telescopicDrawerProductId}
              selectedProductName={formData.ballBearingDrawerProductName || formData.telescopicDrawerProductName}
              preferredCategories={['Системы выдвижения']}
              preferredKeywords={['шариков', 'телескоп', 'ролик', 'направляющ']}
              onSelect={(p) =>
                updateFields({
                  ballBearingDrawerProductId: p?.id ?? null,
                  telescopicDrawerProductId: p?.id ?? null,
                  ballBearingDrawerProductName: p?.name || DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.telescopicDrawerProductName,
                  telescopicDrawerProductName: p?.name || DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.telescopicDrawerProductName,
                } as Partial<ConstructorCompanySettings>)
              }
            />
            <CatalogProductPicker
              label="Механизм Push-to-Open (от нажатия)"
              catalogProducts={catalogProducts}
              selectedProductId={formData.pushOpenDrawerProductId}
              selectedProductName={formData.pushOpenDrawerProductName}
              preferredCategories={['Системы выдвижения', 'Крепежные элементы и цоколь', 'Петли']}
              preferredKeywords={['push', 'толкател', 'tip-on', 'от нажатия']}
              onSelect={(p) =>
                handleProductPick(
                  'pushOpenDrawerProductId',
                  'pushOpenDrawerProductName',
                  'Механизм Push-to-Open (толкатель фасада)',
                  p
                )
              }
            />
          </div>
        </div>

        {/* 3. Lift Mechanisms */}
        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
            <Layers className="w-4 h-4 text-purple-600" />
            <span>Подъемные механизмы верхних фасадов</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <CatalogProductPicker
              label="Газлифты пневматические"
              catalogProducts={catalogProducts}
              selectedProductId={formData.gasLiftProductId}
              selectedProductName={formData.gasLiftProductName}
              preferredCategories={['Подъемные механизмы', 'Подъёмные механизмы']}
              preferredKeywords={['газ', 'лифт', 'подъем']}
              onSelect={(p) =>
                handleProductPick(
                  'gasLiftProductId',
                  'gasLiftProductName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.gasLiftProductName,
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Складной подъемник (AVENTOS HF / аналог)"
              catalogProducts={catalogProducts}
              selectedProductId={formData.aventosHfProductId}
              selectedProductName={formData.aventosHfProductName}
              preferredCategories={['Подъемные механизмы', 'Подъёмные механизмы']}
              preferredKeywords={['aventos', 'hf', 'складн', 'подъем']}
              onSelect={(p) =>
                handleProductPick(
                  'aventosHfProductId',
                  'aventosHfProductName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.aventosHfProductName,
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Поворотный подъемник (AVENTOS HK / аналог)"
              catalogProducts={catalogProducts}
              selectedProductId={formData.aventosHkProductId}
              selectedProductName={formData.aventosHkProductName}
              preferredCategories={['Подъемные механизмы', 'Подъёмные механизмы']}
              preferredKeywords={['aventos', 'hk', 'поворот', 'подъем']}
              onSelect={(p) =>
                handleProductPick(
                  'aventosHkProductId',
                  'aventosHkProductName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.aventosHkProductName,
                  p
                )
              }
            />
          </div>
        </div>

        {/* 4. Supports, Handles & Protection */}
        <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
            <Shield className="w-4 h-4 text-purple-600" />
            <span>Опоры, ручки и защитные аксессуары по умолчанию</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <CatalogProductPicker
              label="Регулируемые кухонные опоры (100–150 мм)"
              catalogProducts={catalogProducts}
              selectedProductId={formData.defaultLegProductId}
              selectedProductName={formData.defaultLegProductName}
              preferredCategories={['Крепежные элементы и цоколь']}
              preferredKeywords={['опор', 'ножк', 'цокол']}
              onSelect={(p) =>
                handleProductPick(
                  'defaultLegProductId',
                  'defaultLegProductName',
                  'Опора кухонная регулируемая Н=100мм',
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Ручка стандартная по умолчанию"
              catalogProducts={catalogProducts}
              selectedProductId={formData.defaultHandleProductId}
              selectedProductName={formData.defaultHandleProductName}
              preferredCategories={['Ручки и крючки']}
              preferredKeywords={['ручк', 'скоб', 'профил']}
              onSelect={(p) =>
                handleProductPick(
                  'defaultHandleProductId',
                  'defaultHandleProductName',
                  'Ручка-скоба стандартная',
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Поддон гигиенический в модуль мойки"
              catalogProducts={catalogProducts}
              selectedProductId={formData.defaultSinkDripTrayProductId}
              selectedProductName={formData.defaultSinkDripTrayName}
              preferredCategories={['Мойки и аксессуары', 'Оснащение шкафов']}
              preferredKeywords={['поддон', 'гигиен', 'мойк']}
              onSelect={(p) =>
                handleProductPick(
                  'defaultSinkDripTrayProductId',
                  'defaultSinkDripTrayName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.defaultSinkDripTrayName,
                  p
                )
              }
            />
            <CatalogProductPicker
              label="Термопланки защитные для духового шкафа"
              catalogProducts={catalogProducts}
              selectedProductId={formData.defaultOvenThermalStripsProductId}
              selectedProductName={formData.defaultOvenThermalStripsName}
              preferredCategories={['Крепежные элементы и цоколь', 'Столешницы и стеновые']}
              preferredKeywords={['термоплан', 'планк', 'духов']}
              onSelect={(p) =>
                handleProductPick(
                  'defaultOvenThermalStripsProductId',
                  'defaultOvenThermalStripsName',
                  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.defaultOvenThermalStripsName,
                  p
                )
              }
            />
          </div>
        </div>
      </div>

      {/* SECTION 2: Website Embedding Widget Generator */}
      <div className="p-6 bg-gradient-to-br from-slate-900 to-blue-950 rounded-3xl text-white space-y-6 shadow-xl border border-blue-900/50">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-blue-500/20 border border-blue-400/40 flex items-center justify-center text-blue-400">
              <Code className="w-5 h-5" />
            </div>
            <div>
              <h4 className="text-base font-bold text-white font-sans flex items-center gap-2">
                <span>Виджет 3D Конструктора для вашего сайта</span>
                <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-full">
                  Интеграция
                </span>
              </h4>
              <p className="text-xs text-slate-400 font-sans mt-0.5">
                Разместите 3D калькулятор-конструктор на вашем веб-сайте для прямого приёма заявок покупателей
              </p>
            </div>
          </div>
          {widgetUrl && (
            <a
              href={widgetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-1.5 shadow-md"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Открыть 3D виджет</span>
            </a>
          )}
        </div>

        {/* Code Snippet Box 1: iframe */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-300 font-semibold font-sans">
            <span className="flex items-center gap-1.5">
              <Monitor className="w-4 h-4 text-blue-400" />
              Код вставки через iFrame (Рекомендуемый):
            </span>
            <button
              type="button"
              onClick={() => handleCopy(iframeSnippet, 'iframe')}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors flex items-center gap-1 text-[11px] font-bold border border-slate-700 cursor-pointer"
            >
              {copiedKind === 'iframe' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Скопировано!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Скопировать HTML</span>
                </>
              )}
            </button>
          </div>
          <pre className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-blue-300 text-xs font-mono overflow-x-auto leading-relaxed select-all">
            {iframeSnippet}
          </pre>
        </div>

        {/* Code Snippet Box 2: Script Loader */}
        <div className="space-y-2 pt-2">
          <div className="flex items-center justify-between text-xs text-slate-300 font-semibold font-sans">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-400" />
              JS-скрипт загрузки виджета на страницу:
            </span>
            <button
              type="button"
              onClick={() => handleCopy(scriptSnippet, 'script')}
              className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors flex items-center gap-1 text-[11px] font-bold border border-slate-700 cursor-pointer"
            >
              {copiedKind === 'script' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Скопировано!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Скопировать JS</span>
                </>
              )}
            </button>
          </div>
          <pre className="p-4 rounded-2xl bg-slate-950 border border-slate-800 text-amber-300 text-xs font-mono overflow-x-auto leading-relaxed select-all">
            {scriptSnippet}
          </pre>
        </div>
      </div>
    </div>
  );
};
