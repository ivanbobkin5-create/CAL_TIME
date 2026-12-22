import React, { useState, useEffect } from "react";
import { X, Plus, Trash2, Sliders, ArrowUp, ArrowDown, Sparkles } from "lucide-react";

export type CategoryParamType = "text" | "number" | "select";

export interface CategoryFilterParam {
  id: string;
  label: string;
  type: CategoryParamType;
  unit?: string;
  options?: string[];
  useAsFilter?: boolean;
}

export type CategorySchemasMap = Record<string, CategoryFilterParam[]>;

export interface BuiltInCategoryFieldInfo {
  label: string;
  typeLabel?: string;
  optionsHint?: string;
  isFilter?: boolean;
}

export const resolveProductCustomParamValue = (
  product: any,
  param: Pick<CategoryFilterParam, "id" | "label">,
): string => {
  if (!product?.customParams || typeof product.customParams !== "object") return "";
  const byId = product.customParams[param.id];
  if (byId !== undefined && byId !== null && String(byId).trim() !== "") {
    return String(byId).trim();
  }
  const byLabel = product.customParams[param.label];
  if (byLabel !== undefined && byLabel !== null && String(byLabel).trim() !== "") {
    return String(byLabel).trim();
  }
  return "";
};

export const formatCustomParamValue = (
  rawValue: string,
  param: Pick<CategoryFilterParam, "unit">,
): string => {
  const val = String(rawValue || "").trim();
  if (!val) return "";
  const unit = String(param.unit || "").trim();
  if (!unit) return val;
  if (val.toLowerCase().endsWith(unit.toLowerCase())) return val;
  return `${val} ${unit}`;
};

const QUICK_PARAM_PRESETS: Array<Omit<CategoryFilterParam, "id">> = [
  { label: "Высота", type: "number", unit: "мм", useAsFilter: true },
  { label: "Ширина", type: "number", unit: "мм", useAsFilter: true },
  { label: "Длина", type: "number", unit: "мм", useAsFilter: true },
  { label: "Глубина", type: "number", unit: "мм", useAsFilter: true },
  { label: "Нагрузка", type: "number", unit: "кг", useAsFilter: true },
  { label: "Спальное место", type: "text", unit: "см", options: ["80x160", "80x190", "90x200", "120x200"], useAsFilter: true },
  { label: "Материал", type: "select", options: ["ЛДСП", "МДФ", "Массив", "Металл"], useAsFilter: true },
  { label: "Цвет", type: "text", useAsFilter: true },
  { label: "Бренд", type: "text", useAsFilter: true },
  { label: "Наличие ящика", type: "select", options: ["Да", "Нет"], useAsFilter: true },
];

const createParamId = (label: string, idx: number): string => {
  const clean = label
    .toLowerCase()
    .replace(/[^a-zа-яё0-9]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);
  return `cp_${clean || "param"}_${Date.now().toString(36)}_${idx}`;
};

interface EditableParamRow {
  id: string;
  label: string;
  type: CategoryParamType;
  unit: string;
  optionsText: string;
  useAsFilter: boolean;
}

interface CategorySchemaModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCategoryName?: string | null;
  initialParams?: CategoryFilterParam[];
  builtInParams?: BuiltInCategoryFieldInfo[];
  discoveredParamNames?: string[];
  isBuiltInCategory?: boolean;
  existingCategoryNames: string[];
  validateCategoryName?: (name: string) => string | null;
  onSave: (payload: {
    oldName?: string | null;
    name: string;
    params: CategoryFilterParam[];
  }) => Promise<void> | void;
}

export const CategorySchemaModal: React.FC<CategorySchemaModalProps> = ({
  isOpen,
  onClose,
  initialCategoryName = null,
  initialParams = [],
  builtInParams = [],
  discoveredParamNames = [],
  isBuiltInCategory = false,
  existingCategoryNames,
  validateCategoryName,
  onSave,
}) => {
  const isEditMode = Boolean(initialCategoryName);

  const [categoryName, setCategoryName] = useState("");
  const [rows, setRows] = useState<EditableParamRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setCategoryName(initialCategoryName || "");
    setRows(
      (initialParams || []).map((p) => ({
        id: p.id || createParamId(p.label, 0),
        label: p.label || "",
        type: p.type || "text",
        unit: p.unit || "",
        optionsText: Array.isArray(p.options) ? p.options.join(", ") : "",
        useAsFilter: p.useAsFilter !== false,
      })),
    );
    setError(null);
    setIsSaving(false);
  }, [isOpen, initialCategoryName, initialParams]);

  if (!isOpen) return null;

  const handleAddEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      {
        id: createParamId("param", prev.length),
        label: "",
        type: "text",
        unit: "",
        optionsText: "",
        useAsFilter: true,
      },
    ]);
    setError(null);
  };

  const handleAddPreset = (preset: Omit<CategoryFilterParam, "id">) => {
    const exists = rows.some(
      (r) => r.label.trim().toLowerCase() === preset.label.trim().toLowerCase(),
    );
    if (exists) return;
    setRows((prev) => [
      ...prev,
      {
        id: createParamId(preset.label, prev.length),
        label: preset.label,
        type: preset.type,
        unit: preset.unit || "",
        optionsText: Array.isArray(preset.options) ? preset.options.join(", ") : "",
        useAsFilter: preset.useAsFilter !== false,
      },
    ]);
    setError(null);
  };

  const handleMoveRow = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= rows.length) return;
    setRows((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const handleRemoveRow = (index: number) => {
    setRows((prev) => prev.filter((_, idx) => idx !== index));
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = categoryName.trim();
    if (!trimmedName) {
      setError("Введите название категории.");
      return;
    }

    if (
      !isEditMode &&
      existingCategoryNames.some((c) => c.trim().toLowerCase() === trimmedName.toLowerCase())
    ) {
      setError(`Категория «${trimmedName}» уже существует.`);
      return;
    }

    if (
      isEditMode &&
      initialCategoryName &&
      trimmedName.toLowerCase() !== initialCategoryName.trim().toLowerCase() &&
      existingCategoryNames.some((c) => c.trim().toLowerCase() === trimmedName.toLowerCase())
    ) {
      setError(`Категория «${trimmedName}» уже существует.`);
      return;
    }

    if (validateCategoryName) {
      const validationMsg = validateCategoryName(trimmedName);
      if (validationMsg) {
        setError(validationMsg);
        return;
      }
    }

    for (let i = 0; i < rows.length; i++) {
      if (!rows[i].label.trim()) {
        setError(`Укажите название для параметра №${i + 1} или удалите пустую строку.`);
        return;
      }
    }

    const seenLabels = new Set<string>();
    const normalizedParams: CategoryFilterParam[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const label = row.label.trim();
      const lower = label.toLowerCase();
      if (seenLabels.has(lower)) {
        setError(`Параметр «${label}» указан дважды. Используйте уникальные названия.`);
        return;
      }
      seenLabels.add(lower);

      const options = row.optionsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      normalizedParams.push({
        id: row.id || createParamId(label, i),
        label,
        type: row.type,
        unit: row.unit.trim() || undefined,
        options: options.length > 0 ? Array.from(new Set(options)) : undefined,
        useAsFilter: row.useAsFilter,
      });
    }

    setIsSaving(true);
    try {
      await onSave({
        oldName: initialCategoryName,
        name: trimmedName,
        params: normalizedParams,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Не удалось сохранить категорию.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 z-[125] flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="bg-white w-full max-w-3xl max-h-[92vh] rounded-3xl shadow-2xl border border-gray-100 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        <div className="px-6 py-5 border-b border-gray-100 flex items-center justify-between bg-gradient-to-r from-indigo-50/70 to-blue-50/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-gray-900">
                {isEditMode
                  ? `Настройка категории «${initialCategoryName}»`
                  : "Новая категория с параметрами"}
              </h3>
              <p className="text-xs text-gray-500">
                Созданные параметры появятся в карточке товара и станут фильтрами в каталоге
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 hover:bg-white/80 rounded-full text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">
              Название категории
            </label>
            <input
              type="text"
              value={categoryName}
              disabled={isBuiltInCategory}
              onChange={(e) => {
                setCategoryName(e.target.value);
                setError(null);
              }}
              placeholder="Например: Детские кровати"
              className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-semibold text-gray-900 bg-gray-50/50 disabled:bg-gray-100 disabled:text-gray-500"
            />
            {isBuiltInCategory && (
              <p className="text-[11px] text-gray-500 mt-1.5">
                Системную категорию нельзя переименовать, но вы можете добавить для неё дополнительные параметры и фильтры.
              </p>
            )}
          </div>

          {(isEditMode || builtInParams.length > 0 || discoveredParamNames.length > 0) && (
            <div className="p-4 bg-blue-50/50 border border-blue-100 rounded-2xl space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-black uppercase tracking-wider text-blue-900">
                    Уже существуют в категории ({builtInParams.length + discoveredParamNames.length})
                  </h4>
                  <p className="text-[11px] text-blue-800/75 mt-0.5">
                    Системные поля, встроенные фильтры и параметры, уже заданные у товаров этой категории
                  </p>
                </div>
              </div>

              {builtInParams.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {builtInParams.map((bp, idx) => (
                    <div
                      key={`${bp.label}-${idx}`}
                      title={bp.optionsHint ? `Варианты: ${bp.optionsHint}` : undefined}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white border border-blue-200/80 text-[11px] text-gray-800 shadow-2xs"
                    >
                      <span className="font-bold text-gray-900">{bp.label}</span>
                      {bp.typeLabel && (
                        <span className="text-[10px] text-gray-400 font-medium">
                          · {bp.typeLabel}
                        </span>
                      )}
                      {bp.isFilter && (
                        <span className="px-1.5 py-0.5 rounded-md bg-blue-100 text-blue-700 text-[9px] font-black uppercase">
                          Фильтр
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {discoveredParamNames.length > 0 && (
                <div className="pt-2 border-t border-blue-200/60">
                  <div className="text-[10px] font-bold text-blue-900/70 uppercase tracking-wider mb-1.5">
                    Найдено в карточках товаров (вне текущей схемы):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {discoveredParamNames.map((name) => (
                      <span
                        key={name}
                        className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-gray-900">
                  Дополнительные параметры и фильтры ({rows.length})
                </h4>
                <p className="text-xs text-gray-500">
                  Добавьте свои характеристики (высота, ширина, нагрузка, материал и т.д.)
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddEmptyRow}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Добавить параметр
              </button>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200/80 rounded-2xl">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-600 mb-2">
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                <span>Быстрое добавление типовых параметров:</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PARAM_PRESETS.map((preset) => {
                  const alreadyAdded = rows.some(
                    (r) => r.label.trim().toLowerCase() === preset.label.toLowerCase(),
                  );
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => handleAddPreset(preset)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                        alreadyAdded
                          ? "bg-indigo-50 border-indigo-200 text-indigo-400 cursor-default"
                          : "bg-white border-gray-200 text-gray-700 hover:border-indigo-300 hover:text-indigo-700 hover:bg-indigo-50/40 cursor-pointer"
                      }`}
                    >
                      + {preset.label}
                      {preset.unit ? ` (${preset.unit})` : ""}
                    </button>
                  );
                })}
              </div>
            </div>

            {rows.length === 0 ? (
              <div className="text-center py-8 px-4 rounded-2xl border-2 border-dashed border-gray-200 bg-gray-50/40">
                <p className="text-sm font-semibold text-gray-600">
                  Параметры пока не добавлены
                </p>
                <p className="text-xs text-gray-400 mt-1">
                  Нажмите «Добавить параметр» или выберите готовый параметр выше
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {rows.map((row, idx) => (
                  <div
                    key={row.id || idx}
                    className="p-4 rounded-2xl border border-gray-200 bg-white shadow-2xs space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-indigo-600 bg-indigo-50 px-2.5 py-0.5 rounded-md">
                        Параметр #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveRow(idx, -1)}
                          title="Выше"
                          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === rows.length - 1}
                          onClick={() => handleMoveRow(idx, 1)}
                          title="Ниже"
                          className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(idx)}
                          title="Удалить параметр"
                          className="p-1.5 rounded-lg text-rose-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-5">
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">
                          Название параметра *
                        </label>
                        <input
                          type="text"
                          value={row.label}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, label: val } : r)),
                            );
                            setError(null);
                          }}
                          placeholder="Например: Высота, Нагрузка..."
                          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50/50 font-medium"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">
                          Тип поля
                        </label>
                        <select
                          value={row.type}
                          onChange={(e) => {
                            const val = e.target.value as CategoryParamType;
                            setRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, type: val } : r)),
                            );
                          }}
                          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50/50 font-medium"
                        >
                          <option value="text">Текст</option>
                          <option value="number">Число</option>
                          <option value="select">Список вариантов</option>
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">
                          Ед. изм.
                        </label>
                        <input
                          type="text"
                          value={row.unit}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, unit: val } : r)),
                            );
                          }}
                          placeholder="мм, кг..."
                          className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50/50 font-medium"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                      <div className="sm:col-span-8">
                        <label className="block text-[11px] font-bold text-gray-600 mb-1">
                          {row.type === "select"
                            ? "Варианты списка (через запятую)"
                            : "Быстрые подсказки / значения для фильтра (через запятую, необязательно)"}
                        </label>
                        <input
                          type="text"
                          value={row.optionsText}
                          onChange={(e) => {
                            const val = e.target.value;
                            setRows((prev) =>
                              prev.map((r, i) => (i === idx ? { ...r, optionsText: val } : r)),
                            );
                          }}
                          placeholder={
                            row.type === "number"
                              ? "Например: 600, 800, 900"
                              : "Например: Сосна, ЛДСП, МДФ"
                          }
                          className="w-full px-3 py-2 text-xs border border-gray-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none bg-gray-50/40"
                        />
                      </div>
                      <div className="sm:col-span-4 pt-3 sm:pt-4">
                        <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={row.useAsFilter}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setRows((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, useAsFilter: checked } : r,
                                ),
                              );
                            }}
                            className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-gray-300"
                          />
                          <span className="text-xs font-semibold text-gray-700">
                            Фильтр в «Товарах»
                          </span>
                        </label>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>

        <div className="px-6 py-4 border-t border-gray-100 bg-gray-50/70 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-200/70 transition-colors"
          >
            Отмена
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={(e) => handleSubmit(e as any)}
            className="px-5 py-2.5 rounded-xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 transition-all shadow-sm cursor-pointer"
          >
            {isSaving ? "Сохранение..." : isEditMode ? "Сохранить параметры" : "Создать категорию"}
          </button>
        </div>
      </div>
    </div>
  );
};
