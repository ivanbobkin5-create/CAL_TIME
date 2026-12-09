import React from 'react';
import { AlertTriangle, FileWarning, X, Check } from 'lucide-react';
import { FileOrderCheckResult } from '../utils/fileOrderValidator';

interface OrderMismatchConfirmModalProps {
  mismatchInfo: FileOrderCheckResult | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const OrderMismatchConfirmModal: React.FC<OrderMismatchConfirmModalProps> = ({
  mismatchInfo,
  onConfirm,
  onCancel
}) => {
  if (!mismatchInfo || !mismatchInfo.hasMismatch) return null;

  return (
    <div
      className="fixed inset-0 z-[160] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs animate-fade-in"
      onClick={onCancel}
    >
      <div
        className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border-2 border-amber-400 space-y-5 animate-scale-in"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-amber-100 border border-amber-300 text-amber-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-base font-black text-slate-900 leading-tight">
                Заказ в файле не совпадает с выбранным заказом!
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Проверьте файл перед загрузкой — обнаружено расхождение номера или названия заказа.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-2.5 text-xs">
          <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3">
            <span className="text-slate-500 font-semibold shrink-0">Выбранный заказ в ERP:</span>
            <span className="font-black text-slate-900 text-right truncate">
              {mismatchInfo.targetOrderDisplay}
            </span>
          </div>

          <div className="p-3 rounded-2xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-3">
            <span className="text-amber-800 font-semibold shrink-0">Обнаружено в файле:</span>
            <span className="font-black text-amber-950 text-right truncate">
              {mismatchInfo.detectedOrderLabel}
            </span>
          </div>

          <div className="px-3 py-2 rounded-xl bg-slate-100 text-[11px] text-slate-600 flex items-center gap-2">
            <FileWarning className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="truncate">
              Файл: <strong className="text-slate-800">{mismatchInfo.fileName}</strong> ({mismatchInfo.detectedSource})
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
          >
            Отмена, выбрать другой файл
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shadow-md shadow-amber-600/20 flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Check className="w-4 h-4" />
            <span>Всё равно загрузить</span>
          </button>
        </div>
      </div>
    </div>
  );
};
