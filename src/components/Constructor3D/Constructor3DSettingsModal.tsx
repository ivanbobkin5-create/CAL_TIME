import React, { useState, useEffect } from 'react';
import { X, Sliders, Check, RotateCcw, Wrench, Package, Shield, Layers } from 'lucide-react';
import {
  ConstructorCompanySettings,
  DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS,
} from './constructorPresets';
import { CatalogProductPicker, CatalogProductOption } from './CatalogProductPicker';

interface Constructor3DSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ConstructorCompanySettings;
  catalogProducts?: CatalogProductOption[];
  onSaveSettings: (newSettings: ConstructorCompanySettings) => void;
}

export const Constructor3DSettingsModal: React.FC<Constructor3DSettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  catalogProducts = [],
  onSaveSettings,
}) => {
  const [formData, setFormData] = useState<ConstructorCompanySettings>({
    ...DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS,
    ...settings,
  });
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setFormData({
        ...DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS,
        ...settings,
      });
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const updateFields = (patch: Partial<ConstructorCompanySettings>) => {
    setFormData((prev) => ({ ...prev, ...patch }));
    setSavedSuccess(false);
  };

  const handleProductPick = (
    idField: keyof ConstructorCompanySettings,
    nameField: keyof ConstructorCompanySettings,
    fallbackName: string,
    picked: { id?: string; name: string } | null
  ) => {
    if (!picked) {
      updateFields({
        [idField]: undefined,
        [nameField]: fallbackName,
      } as Partial<ConstructorCompanySettings>);
      return;
    }
    updateFields({
      [idField]: picked.id,
      [nameField]: picked.name,
    } as Partial<ConstructorCompanySettings>);
  };

  const handleSave = () => {
    onSaveSettings(formData);
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
      onClose();
    }, 600);
  };

  const handleResetDefaults = () => {
    setFormData(DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS);
    setSavedSuccess(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-3xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center text-purple-300">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">Настройки 3D Конструктора компании</h2>
              <p className="text-xs text-slate-400">
                Выберите реальные товары из каталога для автоматической подстановки в расчёт
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-sm text-slate-800">
          {/* Section 1: Hinges Mapping */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
              <Wrench className="w-4 h-4 text-purple-600" />
              <span>1. Петли дверных фасадов</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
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
                preferredKeywords={['петл', 'углов', '45', '90']}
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

          {/* Section 2: Drawer Systems Mapping */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
              <Package className="w-4 h-4 text-purple-600" />
              <span>2. Системы выдвижения ящиков</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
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
                label="Тандембоксы (металл. боковины)"
                catalogProducts={catalogProducts}
                selectedProductId={formData.tandemboxDrawerProductId}
                selectedProductName={formData.tandemboxDrawerProductName}
                preferredCategories={['Системы выдвижения']}
                preferredKeywords={['тандем', 'бокс', 'ящик']}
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
                label="Телескопические (шариковые)"
                catalogProducts={catalogProducts}
                selectedProductId={formData.telescopicDrawerProductId || formData.ballBearingDrawerProductId}
                selectedProductName={formData.telescopicDrawerProductName || formData.ballBearingDrawerProductName}
                preferredCategories={['Системы выдвижения']}
                preferredKeywords={['шариков', 'телескоп', 'направляющ']}
                onSelect={(p) =>
                  updateFields({
                    telescopicDrawerProductId: p?.id,
                    ballBearingDrawerProductId: p?.id,
                    telescopicDrawerProductName: p?.name || DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.telescopicDrawerProductName,
                    ballBearingDrawerProductName: p?.name || DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.telescopicDrawerProductName,
                  })
                }
              />
              <CatalogProductPicker
                label="Металлобоксы"
                catalogProducts={catalogProducts}
                selectedProductId={formData.metaboxDrawerProductId}
                selectedProductName={formData.metaboxDrawerProductName}
                preferredCategories={['Системы выдвижения']}
                preferredKeywords={['металлобокс', 'metabox', 'ролик']}
                onSelect={(p) =>
                  handleProductPick(
                    'metaboxDrawerProductId',
                    'metaboxDrawerProductName',
                    DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.metaboxDrawerProductName,
                    p
                  )
                }
              />
            </div>
          </div>

          {/* Section 3: Lift Mechanisms Mapping */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
              <Layers className="w-4 h-4 text-purple-600" />
              <span>3. Подъемные механизмы верхних фасадов</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <CatalogProductPicker
                label="Газлифты пневматические"
                catalogProducts={catalogProducts}
                selectedProductId={formData.gasLiftProductId}
                selectedProductName={formData.gasLiftProductName}
                preferredCategories={['Подъемные механизмы', 'Подъёмные механизмы']}
                preferredKeywords={['газ', 'лифт']}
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
                label="AVENTOS HF (складной)"
                catalogProducts={catalogProducts}
                selectedProductId={formData.aventosHfProductId}
                selectedProductName={formData.aventosHfProductName}
                preferredCategories={['Подъемные механизмы', 'Подъёмные механизмы']}
                preferredKeywords={['aventos', 'hf', 'складн']}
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
                label="AVENTOS HK (поворотный)"
                catalogProducts={catalogProducts}
                selectedProductId={formData.aventosHkProductId}
                selectedProductName={formData.aventosHkProductName}
                preferredCategories={['Подъемные механизмы', 'Подъёмные механизмы']}
                preferredKeywords={['aventos', 'hk', 'поворот']}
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

          {/* Section 4: Legs, Handles, Protection & Worktop Defaults */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 uppercase tracking-wider">
              <Shield className="w-4 h-4 text-purple-600" />
              <span>4. Опоры, ручки, защита и столешницы</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <CatalogProductPicker
                label="Опоры кухонные регулируемые"
                catalogProducts={catalogProducts}
                selectedProductId={formData.defaultLegProductId}
                selectedProductName={formData.defaultLegProductName}
                preferredCategories={['Крепежные элементы и цоколь']}
                preferredKeywords={['опор', 'ножк']}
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
                preferredKeywords={['ручк', 'скоб']}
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
                preferredKeywords={['поддон', 'гигиен']}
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
                preferredKeywords={['термоплан', 'планк']}
                onSelect={(p) =>
                  handleProductPick(
                    'defaultOvenThermalStripsProductId',
                    'defaultOvenThermalStripsName',
                    DEFAULT_CONSTRUCTOR_COMPANY_SETTINGS.defaultOvenThermalStripsName,
                    p
                  )
                }
              />
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Тип углового соединения столешниц
                </label>
                <select
                  value={formData.defaultWorktopJointType}
                  onChange={(e) =>
                    updateFields({ defaultWorktopJointType: e.target.value as 'plank' | 'eurojoint' })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:border-purple-500 focus:outline-none bg-white font-semibold"
                >
                  <option value="plank">Через соединительную планку</option>
                  <option value="eurojoint">Еврозапил (+70 мм запас к длине)</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">
                  Стандартная длина плит столешниц
                </label>
                <select
                  value={formData.defaultWorktopStockLength}
                  onChange={(e) =>
                    updateFields({ defaultWorktopStockLength: Number(e.target.value) as 3000 | 4000 })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:border-purple-500 focus:outline-none bg-white font-semibold"
                >
                  <option value={3000}>3000 мм (стандарт)</option>
                  <option value={4000}>4000 мм (увеличенная)</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-100 border-t border-slate-200">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Сбросить к базовым стандартам</span>
          </button>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white shadow-md transition-all cursor-pointer"
            >
              {savedSuccess ? (
                <>
                  <Check className="w-4 h-4 text-emerald-300" />
                  <span>Сохранено!</span>
                </>
              ) : (
                <span>Сохранить настройки 3D</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
