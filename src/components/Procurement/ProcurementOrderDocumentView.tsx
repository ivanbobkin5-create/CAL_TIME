import React, { useMemo, useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Save,
  CheckCircle2,
  RotateCcw,
  ExternalLink,
  FileSpreadsheet,
  Truck,
  Columns3,
  Search,
  AlertTriangle,
  Banknote,
  Calendar,
  Package,
  Plus,
  Edit2,
  Check,
  MessageSquare,
  Layers,
  FileText
} from "lucide-react";
import { Supplier } from "../../types";
import { cn } from "../../lib/utils";
import {
  ColumnConfigItem,
  MaterialColumnKey,
  FacadeLeadTimeEntry,
  analyzeCustomFacadeDeadline,
  computeOrderProcurementMetrics,
  getWarehouseFreeQty,
  matchWarehouseItem
} from "./ProcurementTableConfig";
import { SupplyRequestData } from "./CreateSupplyRequestModal";

interface MaterialDisplayRow {
  id: string;
  source: "bazis" | "category_item" | "category_summary";
  bazisIndex?: number;
  categoryName: string;
  catItemIndex?: number;
  name: string;
  article: string;
  qty: number;
  unit: string;
  warehouseFree: number;
  provisionedQty: number;
  orderedQty: number;
  receivedQty: number;
  deficitQty: number;
  status: string;
  supplierName: string;
  invoiceNumber: string;
  arrivalDate: string;
  amount: number;
  budgetAmount?: number;
  isCredit?: boolean;
  hasProblem?: boolean;
  warehouseComment?: string;
}

interface ProcurementOrderDocumentViewProps {
  order: any;
  categoriesList: string[];
  suppliers: Supplier[];
  stages: { id: string; name: string }[];
  warehouseItems: any[];
  supplyRequests: SupplyRequestData[];
  b24WebhookUrl?: string;
  b24Config?: { procurementFinalStageId?: string; procurementCategoryId?: string };
  materialColumns: ColumnConfigItem<MaterialColumnKey>[];
  facadeLeadTimes?: FacadeLeadTimeEntry[];
  onOpenColumnsConfig: () => void;
  onBack: () => void;
  onEditCategory: (order: any, category: string) => void;
  onOpenBazisModal: (order: any) => void;
  onCreateSupplyRequestForOrder: (order: any) => void;
  onToggleComplete: (order: any, complete: boolean) => Promise<void>;
  onSaveOrderMeta: (orderId: string, patch: Record<string, any>) => Promise<void>;
  onUpdateBazisItemStatus: (
    order: any,
    bazisIndex: number,
    patch: { procurementStatus?: string; receivedQty?: number; orderedQty?: number }
  ) => Promise<void>;
  onAcknowledgeWarehouseProblem: (order: any, category: string, itemIndex: number) => Promise<void>;
}

const STATUS_BADGE_MAP: Record<string, string> = {
  Поступило: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Заказано: "bg-amber-50 text-amber-800 border-amber-200",
  "Не заказано": "bg-rose-50 text-rose-700 border-rose-200",
  "Не требуется": "bg-slate-100 text-slate-500 border-slate-200",
  "Нет в проекте": "bg-slate-100 text-slate-500 border-slate-200"
};

export const ProcurementOrderDocumentView: React.FC<ProcurementOrderDocumentViewProps> = ({
  order,
  categoriesList,
  suppliers,
  stages,
  warehouseItems,
  supplyRequests,
  b24WebhookUrl,
  b24Config,
  materialColumns,
  facadeLeadTimes = [],
  onOpenColumnsConfig,
  onBack,
  onEditCategory,
  onOpenBazisModal,
  onCreateSupplyRequestForOrder,
  onToggleComplete,
  onSaveOrderMeta,
  onUpdateBazisItemStatus,
  onAcknowledgeWarehouseProblem
}) => {
  const hasBazisItems = Array.isArray(order?.bazisData?.items) && order.bazisData.items.length > 0;
  const [docTab, setDocTab] = useState<"materials" | "categories" | "supply" | "extra">("materials");
  const [materialsViewMode, setMaterialsViewMode] = useState<"items" | "categories">(
    hasBazisItems ? "items" : "categories"
  );
  const [showNotRequired, setShowNotRequired] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [notesDraft, setNotesDraft] = useState<string>(order?.procurementNotes || "");
  const [readyDateDraft, setReadyDateDraft] = useState<string>(
    order?.readyDate ? String(order.readyDate).slice(0, 10) : ""
  );
  const [savingMeta, setSavingMeta] = useState(false);
  const [savedIndicator, setSavedIndicator] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setNotesDraft(order?.procurementNotes || "");
    setReadyDateDraft(order?.readyDate ? String(order.readyDate).slice(0, 10) : "");
  }, [order?.id, order?.procurementNotes, order?.readyDate]);

  const facadeAlert = useMemo(
    () =>
      analyzeCustomFacadeDeadline(
        { ...order, readyDate: readyDateDraft || order?.readyDate },
        facadeLeadTimes
      ),
    [order, readyDateDraft, facadeLeadTimes]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && docTab === "materials") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [docTab]);

  const metrics = useMemo(
    () => computeOrderProcurementMetrics(order, categoriesList, warehouseItems, b24Config),
    [order, categoriesList, warehouseItems, b24Config]
  );

  const allCategoryNames = useMemo(
    () => Array.from(new Set([...categoriesList, ...Object.keys(order?.procurementStatus || {})])),
    [categoriesList, order?.procurementStatus]
  );

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    if (/^\d{2}\.\d{2}\.\d{4}$/.test(dateStr)) return dateStr;
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return String(dateStr);
    return d.toLocaleDateString("ru-RU");
  };

  const docNumber = order?.b24DealId
    ? `00МП-${String(order.b24DealId).padStart(4, "0")}`
    : `00МП-${String(order?.id || "").slice(-6).toUpperCase()}`;

  const stageLabel = useMemo(() => {
    const rawStage = String(order?.b24DealStageId || order?.b24StageId || "").trim();
    if (!rawStage) return "Не указана";
    const found = stages.find(
      (s) => s.id.toUpperCase() === rawStage.toUpperCase() || s.id.endsWith(`:${rawStage}`)
    );
    return found ? found.name : rawStage;
  }, [order, stages]);

  const b24DealUrl =
    b24WebhookUrl && order?.b24DealId
      ? `${b24WebhookUrl.split("/rest/")[0]}/crm/deal/details/${order.b24DealId}/`
      : null;

  // Build rows for "По позициям (Номенклатура)"
  const itemizedRows = useMemo<MaterialDisplayRow[]>(() => {
    const rows: MaterialDisplayRow[] = [];
    const bazisItems: any[] = Array.isArray(order?.bazisData?.items) ? order.bazisData.items : [];

    if (bazisItems.length > 0) {
      bazisItems.forEach((b, idx) => {
        const st = b.procurementStatus || "Не заказано";
        if (!showNotRequired && (st === "Нет в проекте" || st === "Не требуется")) return;

        const qty = Number(b.quantity) || 0;
        const wMatch = matchWarehouseItem(b.name, b.article, warehouseItems);
        const freeQty = getWarehouseFreeQty(wMatch);
        const receivedQty =
          b.receivedQty !== undefined
            ? Number(b.receivedQty) || 0
            : st === "Поступило"
              ? qty
              : 0;
        const orderedQty =
          b.orderedQty !== undefined
            ? Number(b.orderedQty) || 0
            : st === "Заказано"
              ? Math.max(0, qty - receivedQty)
              : 0;
        const usableFromStock = Math.min(qty, freeQty);
        const provisionedQty =
          st === "Нет в проекте" || st === "Не требуется"
            ? qty
            : Math.min(qty, receivedQty + orderedQty + usableFromStock);
        const deficitQty =
          st === "Нет в проекте" || st === "Не требуется"
            ? 0
            : Math.max(0, Number((qty - provisionedQty).toFixed(3)));

        const catData = order?.procurementStatus?.[b.matchedCategoryName || ""] || {};
        const firstCatItem = Array.isArray(catData.items) ? catData.items[0] : null;
        const suppName = firstCatItem?.supplierId
          ? suppliers.find((s) => s.id === firstCatItem.supplierId)?.name || ""
          : "";

        rows.push({
          id: `bz_${b.id || idx}`,
          source: "bazis",
          bazisIndex: idx,
          categoryName: b.matchedCategoryName || "Прочее",
          name: b.name || "Материал",
          article: b.article || wMatch?.article || "",
          qty,
          unit: b.unit || "шт",
          warehouseFree: freeQty,
          provisionedQty,
          orderedQty,
          receivedQty,
          deficitQty,
          status: st,
          supplierName: suppName,
          invoiceNumber: firstCatItem?.invoiceNumber || "",
          arrivalDate: firstCatItem?.arrivalDate || "",
          amount: Number(b.totalAmount) || 0
        });
      });
    } else {
      // Fall back to itemized entries inside procurementStatus
      allCategoryNames.forEach((cat) => {
        const catData = order?.procurementStatus?.[cat];
        if (!catData) return;
        const items = Array.isArray(catData.items) ? catData.items : [];
        items.forEach((item: any, idx: number) => {
          const st = item.status || "Не заказано";
          if (!showNotRequired && (st === "Нет в проекте" || st === "Не требуется")) return;
          const qty = Number(item.qty || item.quantity || 1);
          const wMatch = matchWarehouseItem(item.name || item.productName || cat, item.article, warehouseItems);
          const freeQty = getWarehouseFreeQty(wMatch);
          const receivedQty = Number(item.receivedQty ?? (st === "Поступило" ? qty : 0));
          const orderedQty = Number(item.orderedQty ?? (st === "Заказано" ? Math.max(0, qty - receivedQty) : 0));
          const provisionedQty = Math.min(qty, receivedQty + orderedQty + Math.min(qty, freeQty));
          const deficitQty = Math.max(0, qty - provisionedQty);
          const suppName = suppliers.find((s) => s.id === item.supplierId)?.name || "";

          rows.push({
            id: `ci_${cat}_${idx}`,
            source: "category_item",
            categoryName: cat,
            catItemIndex: idx,
            name: item.productName || item.name || `${cat} (Счёт ${item.invoiceNumber || idx + 1})`,
            article: item.article || "",
            qty,
            unit: item.unit || "шт",
            warehouseFree: freeQty,
            provisionedQty,
            orderedQty,
            receivedQty,
            deficitQty,
            status: st,
            supplierName: suppName,
            invoiceNumber: item.invoiceNumber || "",
            arrivalDate: item.arrivalDate || "",
            amount: Number(item.actualAmount) || 0,
            isCredit: Boolean(item.isCredit),
            hasProblem: Boolean(item.hasProblem),
            warehouseComment: item.warehouseComment || ""
          });
        });
      });
    }
    return rows;
  }, [order, warehouseItems, suppliers, showNotRequired, allCategoryNames]);

  // Build rows for "По категориям (Сводно)"
  const categorySummaryRows = useMemo<MaterialDisplayRow[]>(() => {
    const rows: MaterialDisplayRow[] = [];
    allCategoryNames.forEach((cat) => {
      const catData = order?.procurementStatus?.[cat] || { amount: 0, items: [] };
      const budget = Number(catData.amount) || 0;
      const items = Array.isArray(catData.items) ? catData.items : [];
      const actual = items.reduce((s: number, i: any) => s + (Number(i.actualAmount) || 0), 0);
      const realItems = items.filter(
        (i: any) => i.status !== "Нет в проекте" && i.status !== "Не требуется"
      );

      const isNotRequired =
        catData.status === "Нет в проекте" ||
        catData.status === "Не требуется" ||
        (items.length > 0 && realItems.length === 0) ||
        (budget === 0 && actual === 0 && realItems.length === 0);

      if (!showNotRequired && isNotRequired) return;

      let status = catData.status || "Не заказано";
      if (isNotRequired) status = "Не требуется";
      else if (realItems.length > 0 && realItems.every((i: any) => i.status === "Поступило")) status = "Поступило";
      else if (realItems.some((i: any) => i.status === "Заказано" || i.status === "Поступило")) {
        status = realItems.every((i: any) => i.status === "Поступило") ? "Поступило" : "Заказано";
      }

      const totalQty = realItems.length > 0
        ? realItems.reduce((s: number, i: any) => s + (Number(i.qty || i.quantity || 1)), 0)
        : budget > 0 ? 1 : 0;
      const receivedQty = realItems.reduce((s: number, i: any) => {
        if (i.status === "Поступило") return s + (Number(i.receivedQty ?? i.qty ?? i.quantity ?? 1));
        return s;
      }, 0);
      const orderedQty = realItems.reduce((s: number, i: any) => {
        if (i.status === "Заказано") return s + (Number(i.qty || i.quantity || 1));
        return s;
      }, 0);

      const suppNames = Array.from(
        new Set(
          items
            .map((i: any) => suppliers.find((s) => s.id === i.supplierId)?.name)
            .filter(Boolean)
        )
      ).join(", ");
      const invoices = items.map((i: any) => i.invoiceNumber).filter(Boolean).join(", ");
      const arrival = items.map((i: any) => i.arrivalDate).filter(Boolean).sort().pop() || "";

      rows.push({
        id: `cat_${cat}`,
        source: "category_summary",
        categoryName: cat,
        name: cat,
        article: items.length > 0 ? `${items.length} сч.` : "—",
        qty: totalQty,
        unit: realItems.length > 0 ? "поз." : "кат.",
        warehouseFree: 0,
        provisionedQty: Math.min(totalQty, receivedQty + orderedQty),
        orderedQty,
        receivedQty,
        deficitQty: isNotRequired ? 0 : Math.max(0, totalQty - receivedQty - orderedQty),
        status,
        supplierName: suppNames,
        invoiceNumber: invoices,
        arrivalDate: arrival,
        amount: actual > 0 ? actual : budget,
        budgetAmount: budget,
        isCredit: items.some((i: any) => i.status === "Заказано" && i.isCredit),
        hasProblem: items.some((i: any) => i.hasProblem),
        warehouseComment: items.find((i: any) => i.warehouseComment)?.warehouseComment || ""
      });
    });
    return rows;
  }, [order, allCategoryNames, suppliers, showNotRequired]);

  const activeRows = useMemo(() => {
    const base = materialsViewMode === "items" ? itemizedRows : categorySummaryRows;
    const q = searchQuery.trim().toLowerCase();
    return base.filter((row) => {
      if (categoryFilter !== "all" && row.categoryName !== categoryFilter) return false;
      if (!q) return true;
      return [
        row.name,
        row.article,
        row.categoryName,
        row.supplierName,
        row.invoiceNumber,
        row.status
      ]
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [materialsViewMode, itemizedRows, categorySummaryRows, searchQuery, categoryFilter]);

  const visibleMaterialColumns = useMemo(
    () => materialColumns.filter((c) => c.visible),
    [materialColumns]
  );

  const linkedRequests = useMemo(
    () => (Array.isArray(supplyRequests) ? supplyRequests : []).filter((r) => r && Array.isArray(r.orderIds) && r.orderIds.includes(order?.id)),
    [supplyRequests, order?.id]
  );

  const orderProblems = useMemo(() => {
    const list: Array<{ category: string; itemIndex: number; item: any }> = [];
    Object.entries(order?.procurementStatus || {}).forEach(([cat, catData]: [string, any]) => {
      (catData?.items || []).forEach((item: any, idx: number) => {
        if (
          item.hasProblem ||
          item.warehouseComment ||
          (item.status === "Поступило" && Number(item.qty || 0) > 0 && Number(item.receivedQty || 0) < Number(item.qty || 0))
        ) {
          list.push({ category: cat, itemIndex: idx, item });
        }
      });
    });
    return list;
  }, [order]);

  const handleSaveMetaClick = async () => {
    setSavingMeta(true);
    try {
      await onSaveOrderMeta(order.id, {
        procurementNotes: notesDraft,
        readyDate: readyDateDraft || order?.readyDate || ""
      });
      setSavedIndicator(true);
      setTimeout(() => setSavedIndicator(false), 2000);
    } finally {
      setSavingMeta(false);
    }
  };

  const renderMaterialCell = (row: MaterialDisplayRow, idx: number, key: MaterialColumnKey) => {
    switch (key) {
      case "rowNum":
        return <span className="font-mono text-xs text-slate-400 tabular-nums">{idx + 1}</span>;
      case "name":
        return (
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-semibold text-slate-900 truncate" title={row.name}>
              {row.name}
            </span>
            {(row.hasProblem || row.isCredit) && (
              <div className="flex items-center gap-2 text-[11px] mt-0.5">
                {row.hasProblem && <span className="text-rose-600 font-semibold">Проблема склада</span>}
                {row.isCredit && <span className="text-amber-700 font-semibold">В долг</span>}
              </div>
            )}
          </div>
        );
      case "article":
        return (
          <span className="font-mono text-xs text-slate-500">
            {row.article || "—"}
          </span>
        );
      case "category":
        return (
          <span className="text-xs text-slate-600 truncate block" title={row.categoryName}>
            {row.categoryName}
          </span>
        );
      case "qty":
        return (
          <span className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
            {row.qty.toLocaleString("ru-RU", { maximumFractionDigits: 3 })}
          </span>
        );
      case "unit":
        return <span className="text-xs text-slate-500">{row.unit}</span>;
      case "warehouseAvailable":
        return (
          <span
            className={cn(
              "font-mono text-xs tabular-nums font-semibold",
              row.warehouseFree > 0 ? "text-emerald-700" : "text-slate-400"
            )}
          >
            {row.warehouseFree > 0
              ? row.warehouseFree.toLocaleString("ru-RU", { maximumFractionDigits: 3 })
              : "0"}
          </span>
        );
      case "provisionedQty":
        return (
          <span
            className={cn(
              "font-mono text-xs tabular-nums font-bold",
              row.qty > 0 && row.provisionedQty >= row.qty
                ? "text-emerald-700"
                : row.provisionedQty > 0
                  ? "text-amber-700"
                  : "text-rose-600"
            )}
          >
            {row.provisionedQty.toLocaleString("ru-RU", { maximumFractionDigits: 3 })}
          </span>
        );
      case "orderedQty":
        return (
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              row.orderedQty > 0 ? "text-amber-700 font-semibold" : "text-slate-400"
            )}
          >
            {row.orderedQty.toLocaleString("ru-RU", { maximumFractionDigits: 3 })}
          </span>
        );
      case "receivedQty":
        if (row.source === "bazis" && row.bazisIndex !== undefined) {
          return (
            <input
              type="number"
              min={0}
              step="any"
              value={row.receivedQty}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                const val = Math.max(0, Number(e.target.value) || 0);
                const nextStatus = val >= row.qty && row.qty > 0 ? "Поступило" : val > 0 ? "Заказано" : row.status;
                onUpdateBazisItemStatus(order, row.bazisIndex!, {
                  receivedQty: val,
                  procurementStatus: nextStatus
                });
              }}
              className="w-20 px-2 py-1 text-right font-mono text-xs tabular-nums rounded border border-slate-200 bg-white focus:outline-none focus:border-blue-500"
            />
          );
        }
        return (
          <span
            className={cn(
              "font-mono text-xs tabular-nums font-semibold",
              row.receivedQty > 0 ? "text-emerald-700" : "text-slate-400"
            )}
          >
            {row.receivedQty.toLocaleString("ru-RU", { maximumFractionDigits: 3 })}
          </span>
        );
      case "deficitQty":
        return (
          <span
            className={cn(
              "font-mono text-xs tabular-nums font-bold",
              row.deficitQty > 0 ? "text-rose-600" : "text-slate-400"
            )}
          >
            {row.deficitQty > 0
              ? row.deficitQty.toLocaleString("ru-RU", { maximumFractionDigits: 3 })
              : "0"}
          </span>
        );
      case "status":
        if (row.source === "bazis" && row.bazisIndex !== undefined) {
          return (
            <select
              value={row.status}
              onClick={(e) => e.stopPropagation()}
              onChange={(e) => {
                const nextSt = e.target.value;
                onUpdateBazisItemStatus(order, row.bazisIndex!, {
                  procurementStatus: nextSt,
                  receivedQty: nextSt === "Поступило" ? row.qty : nextSt === "Не заказано" ? 0 : row.receivedQty,
                  orderedQty: nextSt === "Заказано" ? row.qty : nextSt === "Не заказано" ? 0 : row.orderedQty
                });
              }}
              className={cn(
                "px-2 py-1 rounded border text-xs font-semibold cursor-pointer focus:outline-none",
                STATUS_BADGE_MAP[row.status] || "bg-slate-50 text-slate-700 border-slate-200"
              )}
            >
              <option value="Не заказано">Не заказано</option>
              <option value="Заказано">Заказано</option>
              <option value="Поступило">Поступило</option>
              <option value="Нет в проекте">Не требуется</option>
            </select>
          );
        }
        return (
          <span
            className={cn(
              "inline-flex items-center px-2 py-0.5 rounded border text-xs font-semibold",
              STATUS_BADGE_MAP[row.status] || "bg-slate-50 text-slate-700 border-slate-200"
            )}
          >
            {row.status}
          </span>
        );
      case "supplierInvoice":
        return (
          <div className="text-xs text-slate-700 truncate" title={`${row.supplierName} ${row.invoiceNumber}`}>
            {row.supplierName || row.invoiceNumber ? (
              <>
                <span className="font-medium">{row.supplierName || "Поставщик не выбран"}</span>
                {row.invoiceNumber && (
                  <span className="text-slate-400"> · №{row.invoiceNumber}</span>
                )}
              </>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </div>
        );
      case "arrivalDate":
        return (
          <span className="font-mono text-xs text-slate-600 tabular-nums">
            {row.arrivalDate ? formatDate(row.arrivalDate) : "—"}
          </span>
        );
      case "amount":
        return (
          <div className="font-mono text-xs tabular-nums">
            <span className="font-semibold text-slate-900">
              {Math.floor(row.amount).toLocaleString("ru-RU")} ₽
            </span>
            {row.budgetAmount !== undefined && row.budgetAmount > 0 && row.amount !== row.budgetAmount && (
              <div className="text-[11px] text-slate-400">
                план {Math.floor(row.budgetAmount).toLocaleString("ru-RU")} ₽
              </div>
            )}
          </div>
        );
    }
  };

  const totalsSummary = useMemo(() => {
    return activeRows.reduce(
      (acc, r) => {
        acc.qty += r.qty;
        acc.provisioned += r.provisionedQty;
        acc.received += r.receivedQty;
        acc.deficit += r.deficitQty;
        acc.amount += r.amount;
        return acc;
      },
      { qty: 0, provisioned: 0, received: 0, deficit: 0, amount: 0 }
    );
  }, [activeRows]);

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-slate-50">
      {/* 1C Top Document Action Bar */}
      <div className="bg-white border-b border-slate-200 px-6 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Назад к списку</span>
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span className="font-mono font-semibold text-slate-700">{docNumber}</span>
              <span aria-hidden="true">·</span>
              <span>{metrics.isCompleted ? "Задача завершена" : "Задача в работе"}</span>
              {metrics.completionReason && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-700 font-medium">{metrics.completionReason}</span>
                </>
              )}
            </div>
            <h2 className="text-base font-bold text-slate-900 truncate">
              Заказ закупки: {order?.name || "Без названия"}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {metrics.isCompleted ? (
            <button
              type="button"
              onClick={() => onToggleComplete(order, false)}
              className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Вернуть в актуальные</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onToggleComplete(order, true)}
              className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Завершить и в архив</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSaveMetaClick}
            disabled={savingMeta}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {savedIndicator ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Save className="w-3.5 h-3.5" />}
            <span>{savedIndicator ? "Записано" : "Записать"}</span>
          </button>

          <button
            type="button"
            onClick={() => onCreateSupplyRequestForOrder(order)}
            className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Truck className="w-3.5 h-3.5" />
            <span>Создать заявку</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenBazisModal(order)}
            className="px-3.5 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{hasBazisItems ? `Базис (${order.bazisData.items.length})` : "Загрузить Базис"}</span>
          </button>

          <button
            type="button"
            onClick={onOpenColumnsConfig}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            title="Настройка столбцов таблицы материалов"
          >
            <Columns3 className="w-3.5 h-3.5" />
            <span>Настройка</span>
          </button>

          {b24DealUrl && (
            <a
              href={b24DealUrl}
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 text-blue-700 text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <span>Б24</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Scrollable Document Body */}
      <div className="flex-1 overflow-auto p-6 space-y-4">
        {/* 1C Requisites Header Panel */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Column 1: State & Source */}
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-[110px_1fr] items-center gap-2">
              <span className="text-slate-500">Состояние:</span>
              <span
                className={cn(
                  "px-2.5 py-1 rounded border font-semibold w-fit",
                  metrics.isCompleted
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : metrics.hasArrivalProblem
                      ? "bg-rose-50 border-rose-200 text-rose-700"
                      : metrics.provisionPercent === 100
                        ? "bg-blue-50 border-blue-200 text-blue-800"
                        : "bg-amber-50 border-amber-200 text-amber-800"
                )}
              >
                {metrics.isCompleted
                  ? "Завершён"
                  : metrics.hasArrivalProblem
                    ? "Есть расхождения склада"
                    : metrics.provisionPercent === 100
                      ? "Заказан полностью"
                      : "В работе"}
              </span>
            </div>

            <div className="grid grid-cols-[110px_1fr] items-center gap-2">
              <span className="text-slate-500">Основание:</span>
              <span className="font-medium text-slate-900 truncate">
                {order?.b24DealId ? `Сделка Битрикс24 №${order.b24DealId}` : "Заказ Мебель План"}
              </span>
            </div>

            <div className="grid grid-cols-[110px_1fr] items-center gap-2">
              <span className="text-slate-500">Стадия CRM:</span>
              <span className="text-slate-800 truncate">{stageLabel}</span>
            </div>
          </div>

          {/* Column 2: Number & Dates */}
          <div className="space-y-2.5 text-xs">
            <div className="grid grid-cols-[110px_1fr] items-center gap-2">
              <span className="text-slate-500">Номер:</span>
              <span className="font-mono font-semibold text-slate-900">{docNumber}</span>
            </div>

            <div className="grid grid-cols-[110px_1fr] items-center gap-2">
              <span className="text-slate-500">Срок сдачи:</span>
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={readyDateDraft}
                  onChange={(e) => setReadyDateDraft(e.target.value)}
                  className="px-2 py-1 rounded border border-slate-200 bg-slate-50 font-mono text-xs text-slate-800 focus:outline-none focus:border-blue-500"
                />
                {order?.readyDate && (
                  <span className="text-slate-500 tabular-nums">({formatDate(order.readyDate)})</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-[110px_1fr] items-center gap-2">
              <span className="text-slate-500">Обновлён:</span>
              <span className="font-mono text-slate-700 tabular-nums">
                {formatDate(order?.updatedAt)}
              </span>
            </div>
          </div>

          {/* Column 3: Provisioning & Arrival Telemetry */}
          <div className="space-y-3 text-xs bg-slate-50/80 border border-slate-200/80 rounded-lg p-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-slate-600 font-medium">Обеспечено материалов:</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {metrics.provisionPercent}% (
                  {metrics.bazisTotalCount > 0 && metrics.categoriesInProject === 0
                    ? `${metrics.bazisProvisionedCount}/${metrics.bazisTotalCount}`
                    : `${metrics.categoriesPurchased}/${metrics.categoriesInProject}`}
                  )
                </span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={cn(
                    "h-full transition-all duration-300",
                    metrics.provisionPercent === 100
                      ? "bg-emerald-600"
                      : metrics.provisionPercent >= 50
                        ? "bg-amber-500"
                        : "bg-rose-500"
                  )}
                  style={{ width: `${metrics.provisionPercent}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <span className="text-slate-600 font-medium">Поступило на склад:</span>
                <span className="font-mono font-bold text-slate-900 tabular-nums">
                  {metrics.receivedPercent}% (
                  {metrics.bazisTotalCount > 0 && metrics.categoriesInProject === 0
                    ? `${metrics.bazisReceivedCount}/${metrics.bazisTotalCount}`
                    : `${metrics.categoriesReceived}/${metrics.categoriesInProject}`}
                  )
                </span>
              </div>
              <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                <div
                  className={cn(
                    "h-full transition-all duration-300",
                    metrics.receivedPercent === 100 ? "bg-emerald-600" : "bg-blue-600"
                  )}
                  style={{ width: `${metrics.receivedPercent}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-slate-200/80 tabular-nums font-mono">
              <span className="font-sans text-slate-500">План / Факт:</span>
              <span className="font-bold text-slate-900">
                {Math.floor(metrics.totalBudget).toLocaleString("ru-RU")} ₽ /{" "}
                <span
                  className={
                    metrics.totalActual > metrics.totalBudget && metrics.totalBudget > 0
                      ? "text-rose-600"
                      : "text-emerald-700"
                  }
                >
                  {Math.floor(metrics.totalActual).toLocaleString("ru-RU")} ₽
                </span>
              </span>
            </div>
          </div>
        </div>

        {/* Custom Facades Production Lead-Time & Deadline Alert */}
        {!metrics.isCompleted && facadeAlert.hasCustomFacadesNeed && !facadeAlert.isOrderedOrReceived && (
          <div
            className={cn(
              "rounded-xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs",
              facadeAlert.severity === "critical"
                ? "bg-rose-50 border-rose-200 text-rose-900"
                : facadeAlert.severity === "warning"
                  ? "bg-amber-50 border-amber-200 text-amber-900"
                  : facadeAlert.severity === "unconfigured"
                    ? "bg-slate-50 border-slate-200 text-slate-700"
                    : "bg-blue-50 border-blue-200 text-blue-900"
            )}
          >
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertTriangle
                className={cn(
                  "w-4 h-4 shrink-0 mt-0.5",
                  facadeAlert.severity === "critical"
                    ? "text-rose-600"
                    : facadeAlert.severity === "warning"
                      ? "text-amber-600"
                      : facadeAlert.severity === "unconfigured"
                        ? "text-slate-400"
                        : "text-blue-600"
                )}
              />
              <div className="min-w-0">
                <div className="font-bold flex flex-wrap items-center gap-2">
                  <span>Контроль сроков: «Фасады заказные» — {facadeAlert.shortLabel}</span>
                  {facadeAlert.ourProductionDays > 0 && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/70 border border-black/10">
                      Пр-во (для нас): {facadeAlert.ourProductionDays} дн.
                      {facadeAlert.clientProductionDays
                        ? ` · Для клиента: ${facadeAlert.clientProductionDays} дн.`
                        : ""}
                    </span>
                  )}
                  {facadeAlert.latestOrderDate && (
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white/70 border border-black/10">
                      Крайний срок заказа: {facadeAlert.latestOrderDate}
                    </span>
                  )}
                </div>
                <p className="text-[11px] opacity-90 mt-0.5 leading-relaxed">
                  {facadeAlert.detailMessage}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onEditCategory(order, "Фасады заказные")}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-bold shrink-0 cursor-pointer transition-colors",
                facadeAlert.severity === "critical"
                  ? "bg-rose-600 hover:bg-rose-700 text-white"
                  : facadeAlert.severity === "warning"
                    ? "bg-amber-500 hover:bg-amber-600 text-slate-950"
                    : "bg-slate-900 hover:bg-slate-800 text-white"
              )}
            >
              Заказать фасады
            </button>
          </div>
        )}

        {/* Inner Document Tabs */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
          <div className="border-b border-slate-200 bg-slate-50/70 px-4 pt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setDocTab("materials")}
                className={cn(
                  "px-4 py-2 text-xs font-semibold rounded-t-lg border-t border-l border-r transition-colors cursor-pointer whitespace-nowrap",
                  docTab === "materials"
                    ? "bg-white border-slate-200 text-slate-900 -mb-px pb-2.5"
                    : "bg-transparent border-transparent text-slate-500 hover:text-slate-900"
                )}
              >
                Материалы ({materialsViewMode === "items" ? itemizedRows.length : categorySummaryRows.length})
              </button>
              <button
                type="button"
                onClick={() => setDocTab("categories")}
                className={cn(
                  "px-4 py-2 text-xs font-semibold rounded-t-lg border-t border-l border-r transition-colors cursor-pointer whitespace-nowrap",
                  docTab === "categories"
                    ? "bg-white border-slate-200 text-slate-900 -mb-px pb-2.5"
                    : "bg-transparent border-transparent text-slate-500 hover:text-slate-900"
                )}
              >
                Категории и счета ({allCategoryNames.length})
              </button>
              <button
                type="button"
                onClick={() => setDocTab("supply")}
                className={cn(
                  "px-4 py-2 text-xs font-semibold rounded-t-lg border-t border-l border-r transition-colors cursor-pointer whitespace-nowrap",
                  docTab === "supply"
                    ? "bg-white border-slate-200 text-slate-900 -mb-px pb-2.5"
                    : "bg-transparent border-transparent text-slate-500 hover:text-slate-900"
                )}
              >
                Поставки и склад ({linkedRequests.length + orderProblems.length})
              </button>
              <button
                type="button"
                onClick={() => setDocTab("extra")}
                className={cn(
                  "px-4 py-2 text-xs font-semibold rounded-t-lg border-t border-l border-r transition-colors cursor-pointer whitespace-nowrap",
                  docTab === "extra"
                    ? "bg-white border-slate-200 text-slate-900 -mb-px pb-2.5"
                    : "bg-transparent border-transparent text-slate-500 hover:text-slate-900"
                )}
              >
                Дополнительно
              </button>
            </div>
          </div>

          {/* TAB 1: MATERIALS TABLE (1C STYLE) */}
          {docTab === "materials" && (
            <div className="flex flex-col">
              {/* Sub-toolbar inside Materials tab */}
              <div className="px-4 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setMaterialsViewMode("items")}
                      className={cn(
                        "px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors",
                        materialsViewMode === "items"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      По позициям ({itemizedRows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaterialsViewMode("categories")}
                      className={cn(
                        "px-3 py-1 rounded-md text-xs font-semibold cursor-pointer transition-colors",
                        materialsViewMode === "categories"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      По категориям ({categorySummaryRows.length})
                    </button>
                  </div>

                  <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none ml-1">
                    <input
                      type="checkbox"
                      checked={showNotRequired}
                      onChange={(e) => setShowNotRequired(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-slate-300"
                    />
                    <span>Показать «Не требуется»</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 focus:outline-none focus:border-blue-500"
                  >
                    <option value="all">Все категории</option>
                    {allCategoryNames.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Поиск (Ctrl+F)..."
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-xs w-52 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Dense 1C Table */}
              <div className="overflow-x-auto">
                {activeRows.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <Package className="w-9 h-9 text-slate-300 mx-auto" />
                    <div className="text-sm font-bold text-slate-800">
                      {materialsViewMode === "items"
                        ? "Детальная номенклатура по заказу ещё не загружена"
                        : "Активные категории не найдены"}
                    </div>
                    <p className="text-xs text-slate-500 max-w-md mx-auto">
                      {materialsViewMode === "items"
                        ? "Загрузите спецификацию из Базис-Мебельщик (XLSM/XLSX) или переключитесь на режим «По категориям» для работы со счетами."
                        : "Включите отображение «Не требуется» или добавьте счёт в нужную категорию."}
                    </p>
                    <div className="flex items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onOpenBazisModal(order)}
                        className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" />
                        <span>Загрузить Базис (XLSM)</span>
                      </button>
                      {materialsViewMode === "items" && (
                        <button
                          type="button"
                          onClick={() => setMaterialsViewMode("categories")}
                          className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                        >
                          Открыть по категориям
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="bg-slate-100/90 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                        {visibleMaterialColumns.map((col) => (
                          <th
                            key={col.key}
                            className={cn(
                              "px-3 py-2 border-r border-slate-200/80 last:border-r-0 whitespace-nowrap",
                              col.widthClass,
                              col.align === "right"
                                ? "text-right"
                                : col.align === "center"
                                  ? "text-center"
                                  : "text-left"
                            )}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70">
                      {activeRows.map((row, idx) => {
                        const isHighlightWarn = row.status === "Не заказано" && row.deficitQty > 0;
                        const isHighlightDone = row.status === "Поступило";
                        return (
                          <tr
                            key={row.id}
                            onClick={() => {
                              if (row.source !== "bazis") {
                                onEditCategory(order, row.categoryName);
                              }
                            }}
                            className={cn(
                              "h-10 transition-colors",
                              row.source !== "bazis" && "cursor-pointer",
                              isHighlightDone
                                ? "bg-emerald-50/30 hover:bg-emerald-50/70"
                                : isHighlightWarn
                                  ? "bg-amber-50/35 hover:bg-amber-50/80"
                                  : "bg-white hover:bg-slate-50"
                            )}
                          >
                            {visibleMaterialColumns.map((col) => (
                              <td
                                key={col.key}
                                className={cn(
                                  "px-3 py-1.5 border-r border-slate-100 last:border-r-0 align-middle",
                                  col.align === "right"
                                    ? "text-right"
                                    : col.align === "center"
                                      ? "text-center"
                                      : "text-left"
                                )}
                              >
                                {renderMaterialCell(row, idx, col.key)}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100 border-t border-slate-300 text-xs font-bold text-slate-900">
                        {visibleMaterialColumns.map((col, i) => (
                          <td
                            key={col.key}
                            className={cn(
                              "px-3 py-2 border-r border-slate-200 last:border-r-0 tabular-nums font-mono",
                              col.align === "right"
                                ? "text-right"
                                : col.align === "center"
                                  ? "text-center"
                                  : "text-left"
                            )}
                          >
                            {i === 0 ? "" : col.key === "name" ? (
                              <span className="font-sans">Итого ({activeRows.length})</span>
                            ) : col.key === "qty" ? (
                              totalsSummary.qty.toLocaleString("ru-RU", { maximumFractionDigits: 3 })
                            ) : col.key === "provisionedQty" ? (
                              totalsSummary.provisioned.toLocaleString("ru-RU", { maximumFractionDigits: 3 })
                            ) : col.key === "receivedQty" ? (
                              totalsSummary.received.toLocaleString("ru-RU", { maximumFractionDigits: 3 })
                            ) : col.key === "deficitQty" ? (
                              totalsSummary.deficit.toLocaleString("ru-RU", { maximumFractionDigits: 3 })
                            ) : col.key === "amount" ? (
                              `${Math.floor(totalsSummary.amount).toLocaleString("ru-RU")} ₽`
                            ) : (
                              ""
                            )}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* TAB 2: CATEGORIES & INVOICES */}
          {docTab === "categories" && (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="px-4 py-2.5 border-r border-slate-200">Категория закупки</th>
                    <th className="px-4 py-2.5 border-r border-slate-200">Статус</th>
                    <th className="px-4 py-2.5 border-r border-slate-200 text-right">План, ₽</th>
                    <th className="px-4 py-2.5 border-r border-slate-200 text-right">Факт, ₽</th>
                    <th className="px-4 py-2.5 border-r border-slate-200">Счета и поставщики</th>
                    <th className="px-4 py-2.5 text-right">Действие</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/80 text-xs">
                  {allCategoryNames.map((cat) => {
                    const catData = order?.procurementStatus?.[cat] || { amount: 0, items: [] };
                    const budget = Number(catData.amount) || 0;
                    const items = Array.isArray(catData.items) ? catData.items : [];
                    const actual = items.reduce((s: number, i: any) => s + (Number(i.actualAmount) || 0), 0);
                    const realItems = items.filter(
                      (i: any) => i.status !== "Нет в проекте" && i.status !== "Не требуется"
                    );
                    let status = catData.status || "Не заказано";
                    if (
                      status === "Нет в проекте" ||
                      status === "Не требуется" ||
                      (budget === 0 && actual === 0 && realItems.length === 0)
                    ) {
                      status = "Не требуется";
                    } else if (realItems.length > 0 && realItems.every((i: any) => i.status === "Поступило")) {
                      status = "Поступило";
                    } else if (realItems.some((i: any) => i.status === "Заказано" || i.status === "Поступило")) {
                      status = "Заказано";
                    }

                    return (
                      <tr key={cat} className="hover:bg-slate-50">
                        <td className="px-4 py-2.5 border-r border-slate-100 font-semibold text-slate-900">
                          {cat}
                        </td>
                        <td className="px-4 py-2.5 border-r border-slate-100">
                          <span
                            className={cn(
                              "inline-flex items-center px-2 py-0.5 rounded border text-xs font-semibold",
                              STATUS_BADGE_MAP[status] || "bg-slate-50 text-slate-700 border-slate-200"
                            )}
                          >
                            {status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 border-r border-slate-100 text-right font-mono tabular-nums text-slate-700">
                          {Math.floor(budget).toLocaleString("ru-RU")} ₽
                        </td>
                        <td
                          className={cn(
                            "px-4 py-2.5 border-r border-slate-100 text-right font-mono tabular-nums font-semibold",
                            actual > budget && budget > 0 ? "text-rose-600" : "text-slate-900"
                          )}
                        >
                          {Math.floor(actual).toLocaleString("ru-RU")} ₽
                        </td>
                        <td className="px-4 py-2.5 border-r border-slate-100 text-slate-600">
                          {items.length === 0 ? (
                            <span className="text-slate-400">Счета не добавлены</span>
                          ) : (
                            <div className="space-y-1">
                              {items.map((it: any, idx: number) => {
                                const sName = suppliers.find((s) => s.id === it.supplierId)?.name || "Поставщик не выбран";
                                return (
                                  <div key={idx} className="flex items-center gap-2 text-[11px]">
                                    <span className="font-medium text-slate-800">{sName}</span>
                                    {it.invoiceNumber && <span className="font-mono text-slate-500">№{it.invoiceNumber}</span>}
                                    <span className="font-mono text-slate-700 tabular-nums">
                                      {Math.floor(Number(it.actualAmount) || 0).toLocaleString("ru-RU")} ₽
                                    </span>
                                    {it.isCredit && <span className="text-amber-700 font-semibold">· в долг</span>}
                                    {it.arrivalDate && <span className="text-slate-400">· {formatDate(it.arrivalDate)}</span>}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => onEditCategory(order, cat)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-blue-50 hover:border-blue-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit2 className="w-3.5 h-3.5 text-blue-600" />
                            <span>Счета ({items.length})</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* TAB 3: SUPPLY REQUESTS & WAREHOUSE ARRIVAL EVENTS */}
          {docTab === "supply" && (
            <div className="p-5 space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Заявки на поставку по заказу ({linkedRequests.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => onCreateSupplyRequestForOrder(order)}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Новая заявка</span>
                  </button>
                </div>

                {linkedRequests.length === 0 ? (
                  <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500 text-center">
                    По этому заказу ещё не созданы заявки на поставку.
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
                    {linkedRequests.map((req) => (
                      <div key={req.id} className="p-4 bg-white flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div>
                          <div className="font-bold text-slate-900">
                            Заявка {req.requestNumber} · от {formatDate(req.createdAt)}
                          </div>
                          <div className="text-slate-500 mt-0.5">
                            Позиций: {(Array.isArray(req?.items) ? req.items : []).length} · Поставщиков: {(Array.isArray(req?.supplierSplits) ? req.supplierSplits : []).length}
                          </div>
                        </div>
                        <span className="px-2.5 py-1 rounded border border-slate-200 bg-slate-50 font-semibold text-slate-700">
                          {req.status === "completed"
                            ? "Выполнена"
                            : req.status === "invoices_attached"
                              ? "Счета прикреплены"
                              : "Передана в работу"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  События прихода и комментарии склада ({orderProblems.length})
                </h4>
                {orderProblems.length === 0 ? (
                  <div className="p-6 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500 text-center">
                    Расхождений и проблем при приёмке материалов не зафиксировано.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {orderProblems.map((prob, idx) => (
                      <div
                        key={idx}
                        className={cn(
                          "p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs",
                          prob.item.warehouseCommentRead
                            ? "border-emerald-200 bg-emerald-50/40"
                            : "border-rose-200 bg-rose-50/60"
                        )}
                      >
                        <div className="space-y-1">
                          <div className="font-bold text-slate-900">
                            {prob.category} · {suppliers.find((s) => s.id === prob.item.supplierId)?.name || "Поставщик не указан"}
                          </div>
                          <div className="text-slate-700 flex items-center gap-1.5">
                            <MessageSquare className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                            <span>
                              {prob.item.warehouseComment ||
                                `Сдано ${prob.item.receivedQty || 0} из ${prob.item.qty || 0}`}
                            </span>
                          </div>
                        </div>
                        {!prob.item.warehouseCommentRead && (
                          <button
                            type="button"
                            onClick={() => onAcknowledgeWarehouseProblem(order, prob.category, prob.itemIndex)}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Ознакомлен</span>
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: EXTRA DETAILS */}
          {docTab === "extra" && (
            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Примечание снабженца по заказу
                  </label>
                  <textarea
                    rows={4}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Укажите особенности поставки, договорённости с поставщиками или комментарии по комплектации..."
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-xs focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="space-y-2.5 bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <div className="flex justify-between">
                    <span className="text-slate-500">ID документа в системе:</span>
                    <span className="font-mono text-slate-800">{order?.id}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">ID сделки Битрикс24:</span>
                    <span className="font-mono text-slate-800">{order?.b24DealId || "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Файл спецификации:</span>
                    <span className="text-slate-800">{order?.bazisData?.fileName || "Не загружен"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Дата завершения задачи:</span>
                    <span className="font-mono text-slate-800">
                      {order?.procurementCompletedAt ? formatDate(order.procurementCompletedAt) : "—"}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveMetaClick}
                  disabled={savingMeta}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Сохранить примечание</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
