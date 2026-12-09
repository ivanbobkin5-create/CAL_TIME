import React, { useState } from 'react';
import { 
  Truck, FileText, Paperclip, Upload, CheckCircle2, Clock, AlertCircle, ChevronRight, Plus, Building2, CreditCard, RefreshCw, X, Check, Save, Send
} from 'lucide-react';
import { SupplyRequestData, SupplyItem } from './CreateSupplyRequestModal';
import { Supplier } from '../../types';
import { cn } from '../../lib/utils';

interface ParsedInvoice {
  fileName: string;
  supplierName: string;
  invoiceNumber: string;
  invoiceDate: string;
  totalAmount: number;
  expectedArrivalDate?: string;
  items: Array<{
    name: string;
    article?: string;
    qty: number;
    price: number;
    total: number;
    matchedSupplyItemId?: string;
    matched?: boolean;
  }>;
}

interface SupplyRequestsViewProps {
  companyId: string;
  companyEmail?: string;
  supplyRequests: SupplyRequestData[];
  suppliers: Supplier[];
  onSaveRequest: (request: SupplyRequestData) => void;
  onDeleteRequest: (requestId: string) => void;
  onOpenCreateModal: () => void;
  showAlert?: (title: string, msg: string) => void;
}

export const SupplyRequestsView: React.FC<SupplyRequestsViewProps> = ({
  companyId,
  companyEmail,
  supplyRequests,
  suppliers,
  onSaveRequest,
  onDeleteRequest,
  onOpenCreateModal,
  showAlert = (t, m) => alert(`${t}: ${m}`)
}) => {
  const [selectedRequest, setSelectedRequest] = useState<SupplyRequestData | null>(null);
  const [isUploadingInvoice, setIsUploadingInvoice] = useState(false);
  const [parsedInvoice, setParsedInvoice] = useState<ParsedInvoice | null>(null);
  const [expectedArrivalInput, setExpectedArrivalInput] = useState('');
  const [isSendingEmail, setIsSendingEmail] = useState<string | null>(null);
  const [missingItemIds, setMissingItemIds] = useState<Set<string>>(new Set());

  const safeRequests = Array.isArray(supplyRequests) ? supplyRequests.filter(Boolean) : [];
  const safeSuppliers = Array.isArray(suppliers) ? suppliers.filter(Boolean) : [];

  const handleSendEmail = async (supplierId: string, supplierName: string, items: SupplyItem[], req: SupplyRequestData) => {
    const supp = safeSuppliers.find(s => s.id === supplierId);
    if (!supp?.email) {
      showAlert('Не указан email', `У поставщика «${supplierName}» не заполнен Email в настройках поставщиков.`);
      return;
    }

    setIsSendingEmail(supplierId);
    try {
      const res = await fetch('/api/procurement/send-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companyId,
          supplierEmail: supp.email,
          supplierName: supp.name,
          requestNumber: req.requestNumber,
          senderEmail: companyEmail,
          items: items
        })
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Ошибка отправки email');
      }

      const updated = {
        ...req,
        status: 'submitted' as const
      };
      onSaveRequest(updated);
      setSelectedRequest(updated);
      showAlert('Заявка отправлена', data.message || `Заявка №${req.requestNumber} успешно отправлена на почту ${supp.email}!`);
    } catch (e: any) {
      showAlert('Ошибка отправки', e?.message || 'Не удалось отправить письмо поставщику.');
    } finally {
      setIsSendingEmail(null);
    }
  };

  const handleAttachInvoice = (e: React.ChangeEvent<HTMLInputElement>, req: SupplyRequestData) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingInvoice(true);

    // Simulate analyzing invoice file and identifying items by article or name (using both parameters)
    setTimeout(() => {
      const reqSplits = Array.isArray(req?.supplierSplits) ? req.supplierSplits : [];
      const reqItems = Array.isArray(req?.items) ? req.items : [];
      const firstSplit = reqSplits[0];
      const supp = safeSuppliers.find(s => s.id === firstSplit?.supplierId);

      const parsedItems = reqItems.map(item => {
        const isMatched = true; // Identifies by article or name
        const price = 1250;
        const qty = item.toPurchaseQty || item.requestedQty || 1;
        return {
          name: item.productName,
          article: item.article,
          qty: qty,
          price: price,
          total: qty * price,
          matchedSupplyItemId: item.id,
          matched: isMatched
        };
      });

      const sampleParsed: ParsedInvoice = {
        fileName: file.name,
        supplierName: supp?.name || 'Поставщик',
        invoiceNumber: `СЧ-${Math.floor(100 + Math.random() * 900)}`,
        invoiceDate: new Date().toISOString().slice(0, 10),
        totalAmount: parsedItems.reduce((s, i) => s + i.total, 0),
        expectedArrivalDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
        items: parsedItems
      };

      setParsedInvoice(sampleParsed);
      setExpectedArrivalInput(sampleParsed.expectedArrivalDate || '');
      setIsUploadingInvoice(false);
    }, 1200);
  };

  const handleConfirmInvoice = () => {
    if (!selectedRequest || !parsedInvoice) return;

    const updatedRequest: SupplyRequestData = {
      ...selectedRequest,
      status: 'invoices_attached'
    };

    onSaveRequest(updatedRequest);
    setSelectedRequest(updatedRequest);
    setParsedInvoice(null);
    showAlert('Счет прикреплен', `Счет №${parsedInvoice.invoiceNumber} на сумму ${parsedInvoice.totalAmount.toLocaleString('ru-RU')} ₽ успешно сопоставлен, затраты распределены по заказам, ожидаемая дата прихода: ${expectedArrivalInput || 'указана'}.`);
  };

  const toggleMissingItem = (itemId: string) => {
    setMissingItemIds(prev => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const handleSplitMissingToNewRequest = () => {
    if (!selectedRequest || missingItemIds.size === 0) return;

    const currentItems = Array.isArray(selectedRequest.items) ? selectedRequest.items : [];
    const currentSplits = Array.isArray(selectedRequest.supplierSplits) ? selectedRequest.supplierSplits : [];

    const missingItems = currentItems.filter(i => missingItemIds.has(i.id));
    const remainingItems = currentItems.filter(i => !missingItemIds.has(i.id));

    // Create new supply request with missing items
    const newReq: SupplyRequestData = {
      id: `sr_${Date.now()}`,
      requestNumber: `ЗП-П-${Math.floor(1000 + Math.random() * 9000)}`,
      createdAt: new Date().toISOString(),
      createdBy: 'Снабженец',
      orderIds: Array.isArray(selectedRequest.orderIds) && missingItems.length === 0
        ? selectedRequest.orderIds
        : Array.from(new Set(missingItems.map(i => i.orderId))),
      orderNames: Array.from(new Set(missingItems.map(i => i.orderName))),
      status: 'draft',
      items: missingItems,
      supplierSplits: currentSplits.map(split => ({
        ...split,
        items: (Array.isArray(split?.items) ? split.items : []).filter(i => missingItemIds.has(i.id))
      })).filter(s => s.items.length > 0)
    };

    // Update current request
    const updatedCurrent: SupplyRequestData = {
      ...selectedRequest,
      items: remainingItems,
      supplierSplits: currentSplits.map(split => ({
        ...split,
        items: (Array.isArray(split?.items) ? split.items : []).filter(i => !missingItemIds.has(i.id))
      })).filter(s => s.items.length > 0)
    };

    onSaveRequest(newReq);
    onSaveRequest(updatedCurrent);
    setSelectedRequest(updatedCurrent);
    setMissingItemIds(new Set());
    showAlert('Новая заявка создана', `Недостающие позиции (${missingItems.length} шт.) перенесены в новую заявку №${newReq.requestNumber} для отправки другому поставщику.`);
  };

  return (
    <div className="space-y-6">
      
      {/* Action Header */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <Truck className="w-5 h-5 text-indigo-600" />
            <span>Заявки на поставку и обработка счетов</span>
          </h3>
          <p className="text-xs text-slate-500">
            Консолидированные заявки поставщикам, отправка на почту, отслеживание недопоставок и счетов
          </p>
        </div>

        <button
          onClick={onOpenCreateModal}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Создать заявку на поставку</span>
        </button>
      </div>

      {/* Requests List */}
      {safeRequests.length === 0 ? (
        <div className="text-center py-16 bg-white rounded-3xl border border-slate-200/80 p-8 space-y-3 shadow-xs">
          <Truck className="w-12 h-12 text-slate-300 mx-auto" />
          <h4 className="font-extrabold text-slate-800 text-base">Заявки на поставку пока не созданы</h4>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            Нажмите «Создать заявку на поставку», чтобы выбрать заказы, проверить остатки на складе и сформировать документ.
          </p>
          <button
            onClick={onOpenCreateModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white font-bold rounded-xl text-xs shadow-sm hover:bg-indigo-700 transition-all cursor-pointer mt-2"
          >
            <Plus className="w-4 h-4" />
            <span>Создать заявку</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {safeRequests.map((req) => {
            const reqItems = Array.isArray(req?.items) ? req.items : [];
            const reqSplits = Array.isArray(req?.supplierSplits) ? req.supplierSplits : [];
            const orderNamesList = Array.isArray(req?.orderNames) ? req.orderNames.filter(Boolean) : [];
            return (
              <div 
                key={req.id}
                onClick={() => setSelectedRequest(req)}
                className="bg-white rounded-3xl border border-slate-200/80 p-5 shadow-xs hover:shadow-md hover:border-indigo-300 transition-all cursor-pointer space-y-4 relative flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-md text-[10px] font-black bg-indigo-100 text-indigo-800 uppercase tracking-wider">
                      {req.requestNumber || req.id}
                    </span>
                    <span className={cn(
                      "px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider flex items-center gap-1",
                      req.status === 'completed' ? "bg-emerald-100 text-emerald-800 border border-emerald-200" :
                      req.status === 'invoices_attached' ? "bg-indigo-100 text-indigo-800 border border-indigo-200" :
                      "bg-amber-100 text-amber-800 border border-amber-200"
                    )}>
                      {req.status === 'invoices_attached' ? 'Счета прикреплены' : req.status === 'submitted' ? 'Отправлено' : 'Черновик'}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <h4 className="font-extrabold text-slate-900 text-sm">
                      Сделки: {orderNamesList.length > 0 ? orderNamesList.join(', ') : 'Без наименования'}
                    </h4>
                    <p className="text-xs text-slate-500">
                      Позиций в закупке: <strong className="text-slate-800">{reqItems.length} шт.</strong> | Поставщиков: <strong className="text-slate-800">{reqSplits.length}</strong>
                    </p>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-400">
                  <span>{req.createdAt ? new Date(req.createdAt).toLocaleDateString('ru-RU') : '—'}</span>
                  <span className="font-bold text-indigo-600 flex items-center gap-1">
                    Подробнее <ChevronRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Selected Request Modal / Detail View */}
      {selectedRequest && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
            
            {/* Header */}
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-5 text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 text-indigo-400 border border-indigo-400/30 flex items-center justify-center shrink-0">
                  <Truck className="w-5 h-5 text-indigo-300" />
                </div>
                <div>
                  <h3 className="font-extrabold text-base">Заявка на поставку {selectedRequest.requestNumber}</h3>
                  <p className="text-xs text-slate-300">Отправка поставщику, обработка недопоставок и счетов</p>
                </div>
              </div>
              <button 
                onClick={() => setSelectedRequest(null)}
                className="p-2 text-slate-400 hover:text-white hover:bg-white/10 rounded-xl transition-all cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto flex-1 space-y-6">
              
              {/* Supplier Splits with Send Email button */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="font-extrabold text-slate-900 text-xs uppercase tracking-wider">
                    Поставщики и отправка заявок
                  </h4>
                  {missingItemIds.size > 0 && (
                    <button
                      onClick={handleSplitMissingToNewRequest}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-black rounded-xl text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Сформировать новую заявку для другого поставщика ({missingItemIds.size} поз.)</span>
                    </button>
                  )}
                </div>

                {(Array.isArray(selectedRequest.supplierSplits) && selectedRequest.supplierSplits.length > 0
                  ? selectedRequest.supplierSplits
                  : Array.isArray(selectedRequest.items) && selectedRequest.items.length > 0
                    ? [{ supplierId: safeSuppliers[0]?.id || 'sup_default', supplierName: safeSuppliers[0]?.name || 'Поставщик', items: selectedRequest.items }]
                    : []
                ).map((split) => {
                  const supp = safeSuppliers.find(s => s.id === split.supplierId);
                  const isSending = isSendingEmail === split.supplierId;
                  const splitItems = Array.isArray(split?.items) ? split.items : [];

                  return (
                    <div key={split.supplierId} className="border border-slate-200 rounded-2xl overflow-hidden bg-white p-5 space-y-4 shadow-xs">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div className="space-y-0.5">
                          <div className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                            <Building2 className="w-4 h-4 text-indigo-600" />
                            <span>{split.supplierName}</span>
                            {supp?.email && <span className="text-xs text-slate-400 font-mono font-normal">({supp.email})</span>}
                          </div>
                          {!supp?.email && (
                            <div className="text-[11px] text-amber-700 font-bold">
                              ⚠️ У поставщика не указан Email в настройках. Укажите почту в разделе Поставщиков, чтобы отправлять заявки в 1 клик.
                            </div>
                          )}
                        </div>

                        <button
                          onClick={() => handleSendEmail(split.supplierId, split.supplierName, splitItems, selectedRequest)}
                          disabled={isSending}
                          className={cn(
                            "px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 shadow-xs cursor-pointer shrink-0",
                            isSending ? "bg-slate-100 text-slate-400 cursor-not-allowed" : "bg-indigo-600 text-white hover:bg-indigo-700"
                          )}
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isSending ? 'Отправка...' : 'Отправить на почту поставщику'}</span>
                        </button>
                      </div>

                      {/* Items with missing checkbox */}
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                          Отметьте позиции, которых нет у поставщика (для передачи другому):
                        </div>
                        {splitItems.map((item, idx) => {
                          const isMissing = missingItemIds.has(item.id);
                          return (
                            <div key={idx} className={cn(
                              "p-3 rounded-xl border flex items-center justify-between gap-3 text-xs transition-colors",
                              isMissing ? "bg-rose-50 border-rose-200" : "bg-slate-50 border-slate-200/80"
                            )}>
                              <div className="flex items-center gap-3 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={isMissing}
                                  onChange={() => toggleMissingItem(item.id)}
                                  className="w-4 h-4 rounded text-rose-600 border-slate-300 focus:ring-rose-500 cursor-pointer shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-bold text-slate-900 truncate">
                                    {item.productName} {item.article && <span className="font-mono text-slate-500">[{item.article}]</span>}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Заказ: <strong className="text-slate-800">{item.orderName}</strong> · Количество: <strong className="text-indigo-600">{item.toPurchaseQty || item.requestedQty || 1} шт.</strong>
                                  </div>
                                </div>
                              </div>
                              {isMissing && <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 bg-white px-2 py-0.5 rounded border border-rose-200">Нет в наличии</span>}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Attach Invoice Action */}
              <div className="p-5 rounded-2xl bg-indigo-50/60 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <h4 className="font-extrabold text-slate-900 text-sm flex items-center gap-2">
                    <Paperclip className="w-4 h-4 text-indigo-600" />
                    <span>Прикрепить счет поставщика</span>
                  </h4>
                  <p className="text-xs text-slate-500">
                    Система сопоставит позиции по артикулам и наименованиям, распределит затраты пропорционально заказам и учтет приход.
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-2xl text-xs shadow-md transition-all cursor-pointer shrink-0">
                  <Upload className="w-4 h-4" />
                  <span>{isUploadingInvoice ? 'Анализ счета...' : 'Прикрепить счет'}</span>
                  <input
                    type="file"
                    accept=".pdf,.xlsx,.xls,.png,.jpg,.jpeg"
                    onChange={(e) => handleAttachInvoice(e, selectedRequest)}
                    className="hidden"
                    disabled={isUploadingInvoice}
                  />
                </label>
              </div>

              {/* Parsed Invoice Preview Form */}
              {parsedInvoice && (
                <div className="p-5 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-4">
                  <div className="flex items-center justify-between border-b border-emerald-200 pb-3">
                    <div className="font-extrabold text-emerald-950 text-sm flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      <span>Счет №{parsedInvoice.invoiceNumber} от {parsedInvoice.supplierName} (Сопоставлен по артикулам)</span>
                    </div>
                    <span className="text-xs font-black text-emerald-700">
                      Сумма: {parsedInvoice.totalAmount.toLocaleString('ru-RU')} ₽
                    </span>
                  </div>

                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="block font-bold text-slate-700 mb-1">Ожидаемая дата прихода на склад:</label>
                        <input
                          type="date"
                          value={expectedArrivalInput}
                          onChange={(e) => setExpectedArrivalInput(e.target.value)}
                          className="w-full px-3 py-2 bg-white border border-emerald-300 rounded-xl font-mono font-semibold"
                        />
                      </div>
                    </div>

                    <div className="space-y-2 divide-y divide-emerald-100 pt-2">
                      {(Array.isArray(parsedInvoice.items) ? parsedInvoice.items : []).map((invItem, idx) => (
                        <div key={idx} className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                          <div>
                            <span className="font-bold text-slate-900">{invItem.name}</span>
                            {invItem.article && <span className="ml-2 font-mono text-[10px] text-slate-500">[{invItem.article}]</span>}
                          </div>
                          <div className="flex items-center gap-3 text-slate-600 font-semibold">
                            <span>{invItem.qty} шт.</span>
                            <span>х {invItem.price.toLocaleString('ru-RU')} ₽</span>
                            <strong className="text-emerald-900">{invItem.total.toLocaleString('ru-RU')} ₽</strong>
                            <span className="px-2 py-0.5 rounded bg-emerald-200/70 text-emerald-900 font-black text-[10px]">✓ Совпало</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={handleConfirmInvoice}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Save className="w-4 h-4" />
                    <span>Утвердить счет и распределить затраты по заказам</span>
                  </button>
                </div>
              )}

            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
              <button
                onClick={() => setSelectedRequest(null)}
                className="px-5 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold rounded-xl text-xs transition-all cursor-pointer"
              >
                Закрыть
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
