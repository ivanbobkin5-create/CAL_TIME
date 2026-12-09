import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Package,
  Calendar,
  Search,
  RefreshCw,
  ChevronRight,
  Truck,
  CheckCircle2,
  Clock,
  AlertCircle,
  AlertTriangle,
  X,
  FileText,
  CreditCard,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  ExternalLink,
  Plus,
  Edit2,
  Trash2,
  MessageSquare,
  Check,
  HandCoins,
  Banknote,
  FileSpreadsheet,
  Settings,
  Columns3,
  Archive,
  ClipboardList
} from "lucide-react";
import { Supplier, ProcurementSettings } from "../../types";
import { cn } from "../../lib/utils";
import { BazisImportModal } from "./BazisImportModal";
import { OrderBazisSpecificationModal } from "./OrderBazisSpecificationModal";
import { ProcurementSettingsModal, ProcurementSettingsData } from "./ProcurementSettingsModal";
import { CreateSupplyRequestModal, SupplyRequestData } from "./CreateSupplyRequestModal";
import { SupplyRequestsView } from "./SupplyRequestsView";
import {
  PROCUREMENT_DEFAULT_CATEGORIES,
  RegistryColumnKey,
  MaterialColumnKey,
  ColumnConfigItem,
  DEFAULT_REGISTRY_COLUMNS,
  DEFAULT_MATERIAL_COLUMNS,
  mergeColumnConfigs,
  isStageClosedHelper,
  isSameStageHelper,
  computeOrderProcurementMetrics,
  extractFacadeLeadTimes,
  analyzeCustomFacadeDeadline,
  FacadeDeadlineAnalysis,
  ProcurementTableConfigModal
} from "./ProcurementTableConfig";
import { ProcurementOrderDocumentView } from "./ProcurementOrderDocumentView";

const STATUS_CONFIG = {
  "Не требуется": {
    icon: X,
    color: "text-slate-600",
    bg: "bg-slate-100",
    dot: "bg-slate-400",
    border: "border-slate-200"
  },
  "Нет в проекте": {
    icon: X,
    color: "text-slate-600",
    bg: "bg-slate-100",
    dot: "bg-slate-400",
    border: "border-slate-200"
  },
  "Не заказано": {
    icon: AlertCircle,
    color: "text-rose-600",
    bg: "bg-rose-50",
    dot: "bg-rose-500",
    border: "border-rose-200"
  },
  Заказано: {
    icon: Clock,
    color: "text-amber-700",
    bg: "bg-amber-50",
    dot: "bg-amber-500",
    border: "border-amber-200"
  },
  Поступило: {
    icon: CheckCircle2,
    color: "text-emerald-700",
    bg: "bg-emerald-50",
    dot: "bg-emerald-500",
    border: "border-emerald-200"
  }
};

type SortKey =
  | "docNumber"
  | "name"
  | "readyDate"
  | "provisionPercent"
  | "receivedPercent"
  | "budgetPlan"
  | "actualSpent"
  | "updatedAt"
  | "completedAt";

type QuickStateFilter = "all" | "deficit" | "facade_urgent" | "ordered" | "credit" | "problem";

interface ProcurementViewProps {
  companyData: any;
  settings: ProcurementSettings;
  db: any;
  collection: any;
  onSnapshot: any;
  updateDoc: any;
  doc: any;
  setDoc: any;
  suppliers: Supplier[];
  stages: { id: string; name: string }[];
  warehouseItems?: any[];
  ownProductionConfig?: any;
}

export const ProcurementView: React.FC<ProcurementViewProps> = ({
  companyData,
  settings,
  db,
  collection,
  onSnapshot,
  updateDoc,
  doc,
  setDoc,
  suppliers,
  stages,
  warehouseItems = [],
  ownProductionConfig
}) => {
  const [orders, setOrders] = useState<any[]>([]);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [editingCell, setEditingCell] = useState<{
    order: any;
    category: string;
    currentData?: any;
  } | null>(null);
  const [editingItemIndex, setEditingItemIndex] = useState<number | null>(null);
  const [showProblemsModal, setShowProblemsModal] = useState(false);

  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [selectedOrderForBazis, setSelectedOrderForBazis] = useState<any | null>(null);
  const [statusFilter, setStatusFilter] = useState<"active" | "completed" | "all">("active");
  const [quickStateFilter, setQuickStateFilter] = useState<QuickStateFilter>("all");
  const [procurementSubTab, setProcurementSubTab] = useState<"table" | "requests">("table");
  const [supplyRequests, setSupplyRequests] = useState<SupplyRequestData[]>([]);
  const [preselectedOrdersForRequest, setPreselectedOrdersForRequest] = useState<any[] | null>(null);
  const [showBazisModal, setShowBazisModal] = useState(false);
  const [showProcurementSettingsModal, setShowProcurementSettingsModal] = useState(false);
  const [showCreateSupplyRequestModal, setShowCreateSupplyRequestModal] = useState(false);

  const [fetchedWarehouseItems, setFetchedWarehouseItems] = useState<any[]>([]);
  const [fetchedProductionConfig, setFetchedProductionConfig] = useState<any>(null);

  useEffect(() => {
    if (ownProductionConfig || !companyData?.id || !db || !doc || !onSnapshot) return;
    const ref = doc(db, "companies", companyData.id, "settings", "production");
    const unsub = onSnapshot(
      ref,
      (snap: any) => {
        if (snap?.exists?.()) {
          setFetchedProductionConfig(snap.data());
        }
      },
      () => {}
    );
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [ownProductionConfig, companyData?.id, db, doc, onSnapshot]);

  const facadeLeadTimes = useMemo(
    () => extractFacadeLeadTimes(ownProductionConfig || fetchedProductionConfig),
    [ownProductionConfig, fetchedProductionConfig]
  );

  const [procurementSettingsData, setProcurementSettingsData] = useState<ProcurementSettingsData>({
    fetchCostsFromB24: true,
    customCategories: [
      { id: "1", name: "Фасады заказные", keywords: ["фасад", "мдф", "эмаль", "шпон"] },
      { id: "2", name: "Фасады пильные", keywords: ["пильный", "лдсп фасад"] },
      { id: "3", name: "ЛДСП/Кромка/ХФД", keywords: ["лдсп", "кромка", "хдф", "хфд", "плита"] },
      { id: "4", name: "Столешницы и стеновые", keywords: ["столешница", "стеновая", "фартук", "кедр", "слотекс"] },
      { id: "5", name: "Фурнитура", keywords: ["петля", "направляющие", "боярд", "blum", "подъемник", "ручка"] }
    ]
  });

  // Configurable 1C Columns (persisted per company)
  const listColsStorageKey = `meb_proc_list_cols_${companyData?.id || "default"}`;
  const matColsStorageKey = `meb_proc_mat_cols_${companyData?.id || "default"}`;

  const [registryColumns, setRegistryColumns] = useState<ColumnConfigItem<RegistryColumnKey>[]>(() => {
    try {
      const raw = localStorage.getItem(listColsStorageKey);
      return raw ? mergeColumnConfigs(DEFAULT_REGISTRY_COLUMNS, JSON.parse(raw)) : DEFAULT_REGISTRY_COLUMNS.map((c) => ({ ...c }));
    } catch {
      return DEFAULT_REGISTRY_COLUMNS.map((c) => ({ ...c }));
    }
  });

  const [materialColumns, setMaterialColumns] = useState<ColumnConfigItem<MaterialColumnKey>[]>(() => {
    try {
      const raw = localStorage.getItem(matColsStorageKey);
      return raw ? mergeColumnConfigs(DEFAULT_MATERIAL_COLUMNS, JSON.parse(raw)) : DEFAULT_MATERIAL_COLUMNS.map((c) => ({ ...c }));
    } catch {
      return DEFAULT_MATERIAL_COLUMNS.map((c) => ({ ...c }));
    }
  });

  const [columnConfigModalMode, setColumnConfigModalMode] = useState<"registry" | "materials" | null>(null);

  const [isSyncing, setIsSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortField, setSortField] = useState<SortKey>("readyDate");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [toast, setToast] = useState<{ message: string; type: "info" | "success" | "error" } | null>(null);

  const showToast = useCallback((message: string, type: "info" | "success" | "error" = "info") => {
    setToast({ message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const allOrdersRef = useRef<any[]>([]);
  const [localStages, setLocalStages] = useState<{ id: string; name: string }[]>([]);
  const autoSyncedCompanyRef = useRef<string>("");

  // Effective warehouse items: prefer prop, fallback to API fetch
  useEffect(() => {
    if (Array.isArray(warehouseItems) && warehouseItems.length > 0) return;
    if (!companyData?.id) return;
    let cancelled = false;
    fetch(`/api/erp/${companyData.id}/residuals`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const list = Array.isArray(data?.residuals) ? data.residuals : Array.isArray(data) ? data : [];
        if (list.length > 0) setFetchedWarehouseItems(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [companyData?.id, warehouseItems]);

  const effectiveWarehouseItems = useMemo(() => {
    const src = Array.isArray(warehouseItems) && warehouseItems.length > 0 ? warehouseItems : fetchedWarehouseItems;
    return src.map((w: any) => {
      const stock = Number(w.quantity ?? w.stock ?? w.freeQty ?? 0);
      const reserved = Number(w.reserved ?? w.reservedQty ?? 0);
      return {
        ...w,
        name: w.name || w.materialName || "",
        article: w.article || w.sku || "",
        stock,
        reserved,
        availableQty: Math.max(0, stock - reserved)
      };
    });
  }, [warehouseItems, fetchedWarehouseItems]);

  // Load saved UI config (registry columns, material columns, procurement settings) from Firestore
  useEffect(() => {
    if (!companyData?.id || !db || !doc || !onSnapshot) return;
    const uiDocRef = doc(db, "companies", companyData.id, "settings", "procurement_ui");
    const unsub = onSnapshot(uiDocRef, (snap: any) => {
      const data = typeof snap?.data === "function" ? snap.data() : snap?.data;
      if (!data) return;
      if (Array.isArray(data.registryColumns)) {
        const merged = mergeColumnConfigs(DEFAULT_REGISTRY_COLUMNS, data.registryColumns);
        setRegistryColumns(merged);
        try {
          localStorage.setItem(listColsStorageKey, JSON.stringify(merged.map((c) => ({ key: c.key, visible: c.visible }))));
        } catch {}
      }
      if (Array.isArray(data.materialColumns)) {
        const merged = mergeColumnConfigs(DEFAULT_MATERIAL_COLUMNS, data.materialColumns);
        setMaterialColumns(merged);
        try {
          localStorage.setItem(matColsStorageKey, JSON.stringify(merged.map((c) => ({ key: c.key, visible: c.visible }))));
        } catch {}
      }
      if (data.procurementSettings) {
        setProcurementSettingsData(data.procurementSettings);
      }
    });
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [companyData?.id, db, doc, onSnapshot, listColsStorageKey, matColsStorageKey]);

  // Sync supply requests collection
  useEffect(() => {
    if (!companyData?.id || !db || !collection || !onSnapshot) return;
    const unsub = onSnapshot(collection(db, "companies", companyData.id, "supply_requests"), (snap: any) => {
      const loaded = (snap?.docs || [])
        .map((d: any) => {
          const raw = (typeof d.data === "function" ? d.data() : d.data) || {};
          return {
            id: d.id,
            ...raw,
            items: Array.isArray(raw.items) ? raw.items : [],
            supplierSplits: Array.isArray(raw.supplierSplits) ? raw.supplierSplits : [],
            orderIds: Array.isArray(raw.orderIds) ? raw.orderIds : [],
            orderNames: Array.isArray(raw.orderNames) ? raw.orderNames : [],
          };
        })
        .filter((r: any) => !r.archived)
        .sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
      setSupplyRequests(loaded);
    });
    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [companyData?.id, db, collection, onSnapshot]);

  const saveColumnsConfig = async (mode: "registry" | "materials", nextCols: ColumnConfigItem<any>[]) => {
    const compact = nextCols.map((c) => ({ key: c.key, visible: c.visible }));
    if (mode === "registry") {
      const merged = mergeColumnConfigs(DEFAULT_REGISTRY_COLUMNS, compact);
      setRegistryColumns(merged);
      try {
        localStorage.setItem(listColsStorageKey, JSON.stringify(compact));
      } catch {}
      if (companyData?.id && db && doc && setDoc) {
        await setDoc(
          doc(db, "companies", companyData.id, "settings", "procurement_ui"),
          { registryColumns: compact, updatedAt: new Date().toISOString() },
          { merge: true }
        ).catch(() => {});
      }
    } else {
      const merged = mergeColumnConfigs(DEFAULT_MATERIAL_COLUMNS, compact);
      setMaterialColumns(merged);
      try {
        localStorage.setItem(matColsStorageKey, JSON.stringify(compact));
      } catch {}
      if (companyData?.id && db && doc && setDoc) {
        await setDoc(
          doc(db, "companies", companyData.id, "settings", "procurement_ui"),
          { materialColumns: compact, updatedAt: new Date().toISOString() },
          { merge: true }
        ).catch(() => {});
      }
    }
    showToast("Настройки столбцов таблицы сохранены", "success");
  };

  // Load Bitrix24 deal stages if not passed from parent
  useEffect(() => {
    const url = companyData?.bitrix24?.webhookUrl;
    if (!url) return;
    if (stages && stages.length > 0) {
      setLocalStages(stages);
      return;
    }
    let cancelled = false;
    const catId = companyData?.bitrix24?.procurementCategoryId || "0";
    const entityId = !catId || catId === "0" ? "DEAL_STAGE" : `DEAL_STAGE_${catId}`;
    fetch("/api/bitrix24/query", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        webhookUrl: url.trim(),
        method: "crm.status.list",
        params: {
          filter: { ENTITY_ID: entityId },
          order: { SORT: "ASC" }
        }
      })
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.result || !Array.isArray(data.result)) return;
        const sorted = [...data.result].sort((a: any, b: any) => (Number(a.SORT) || 0) - (Number(b.SORT) || 0));
        setLocalStages(sorted.map((st: any) => ({ id: String(st.STATUS_ID), name: `${st.NAME} (${st.STATUS_ID})` })));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [companyData?.bitrix24?.webhookUrl, companyData?.bitrix24?.procurementCategoryId, stages]);

  const effectiveStages = useMemo(() => {
    return stages && stages.length > 0 ? stages : localStages;
  }, [stages, localStages]);

  // Temp state for editing category invoices
  const [editStatus, setEditStatus] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editSupplierId, setEditSupplierId] = useState("");
  const [editInvoice, setEditInvoice] = useState("");
  const [editArrivalDate, setEditArrivalDate] = useState("");
  const [editIsCredit, setEditIsCredit] = useState(false);
  const [categoryItems, setCategoryItems] = useState<any[]>([]);

  useEffect(() => {
    if (editingCell) {
      const catData = editingCell.order.procurementStatus?.[editingCell.category] || {};
      let items = catData.items || [];
      if (items.length === 0 && catData.status && catData.status !== "Не заказано") {
        items = [
          {
            id: "legacy",
            status: catData.status,
            actualAmount: catData.actualAmount || 0,
            supplierId: catData.supplierId || "",
            invoiceNumber: catData.invoiceNumber || "",
            arrivalDate: catData.arrivalDate || ""
          }
        ];
      }
      setCategoryItems(items);
      setEditingItemIndex(null);
      if (items.length === 0) {
        setEditStatus("Не заказано");
        setEditAmount("");
        setEditSupplierId("");
        setEditInvoice("");
        setEditArrivalDate("");
        setEditIsCredit(false);
      }
    }
  }, [editingCell]);

  // Load ALL procurement orders including completed/archived ones (never lose completed tasks)
  useEffect(() => {
    if (!companyData?.id || !db || !collection || !onSnapshot) return;

    const unsub = onSnapshot(collection(db, "companies", companyData.id, "projectSets"), (snap: any) => {
      const allOrders = (snap?.docs || []).map((d: any) => ({
        id: d.id,
        ...(typeof d.data === "function" ? d.data() : d.data)
      }));
      allOrdersRef.current = allOrders;

      const catId = companyData.bitrix24?.procurementCategoryId || "0";
      const procurementStageId = companyData.bitrix24?.procurementStageId;
      const finalStageId = companyData.bitrix24?.procurementFinalStageId;

      let validStageIds: string[] = procurementStageId ? [procurementStageId] : [];
      if (procurementStageId && effectiveStages && effectiveStages.length > 0) {
        const stageIndex = effectiveStages.findIndex((s) => isSameStageHelper(s.id, procurementStageId, catId));
        const finalStageIndex = finalStageId
          ? effectiveStages.findIndex((s) => isSameStageHelper(s.id, finalStageId, catId))
          : -1;

        if (stageIndex !== -1 && finalStageIndex !== -1 && finalStageIndex > stageIndex) {
          validStageIds = effectiveStages
            .slice(stageIndex, finalStageIndex)
            .map((s) => s.id)
            .filter((id) => !isStageClosedHelper(id));
          if (validStageIds.length === 0) validStageIds = [effectiveStages[stageIndex].id];
        } else if (stageIndex !== -1) {
          validStageIds = [effectiveStages[stageIndex].id];
        }
      }

      const relevant = allOrders.filter((o: any) => {
        const stageRaw = String(o.b24DealStageId || o.b24StageId || o.stageId || "").trim();
        const hasProcurementTrace =
          Boolean(o.procurementStatus) ||
          Boolean(o.bazisData) ||
          Boolean(o.isProcurementInactive) ||
          Boolean(o.b24Closed) ||
          o.procurementCompletedManually !== undefined ||
          Boolean(o.procurementCompletedAt);

        if (procurementStageId) {
          const matchesActiveStage = Boolean(stageRaw && validStageIds.some((vid) => isSameStageHelper(stageRaw, vid, catId)));
          // Keep BOTH active stage orders AND any order that has already entered procurement (even if completed/moved out)
          return matchesActiveStage || (hasProcurementTrace && Boolean(o.b24DealId || String(o.id || "").startsWith("b24_") || o.procurementStatus));
        }

        return hasProcurementTrace || Boolean(o.b24DealId);
      });

      setOrders(relevant);
    });

    return () => {
      if (typeof unsub === "function") unsub();
    };
  }, [
    companyData?.id,
    db,
    collection,
    onSnapshot,
    effectiveStages,
    companyData.bitrix24?.procurementCategoryId,
    companyData.bitrix24?.procurementStageId,
    companyData.bitrix24?.procurementFinalStageId
  ]);

  const syncDeals = async (silent = false) => {
    if (!companyData?.bitrix24?.webhookUrl || !companyData?.bitrix24?.procurementStageId) {
      if (!silent) {
        showToast("Настройте Bitrix24 (webhook и стадию снабжения) в настройках компании.", "error");
      }
      return;
    }

    setIsSyncing(true);
    try {
      const catId = companyData.bitrix24.procurementCategoryId || "0";
      const startStageId = companyData.bitrix24.procurementStageId;
      const finalStageId = companyData.bitrix24.procurementFinalStageId;

      const entityId = catId === "0" ? "DEAL_STAGE" : `DEAL_STAGE_${catId}`;
      const stagesRes = await fetch("/api/bitrix24/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: companyData.bitrix24.webhookUrl,
          method: "crm.status.list",
          params: {
            filter: { ENTITY_ID: entityId },
            order: { SORT: "ASC" }
          }
        })
      });
      const stagesText = await stagesRes.text();
      if (!stagesRes.ok || stagesText.includes("Rate exceeded")) {
        throw new Error("Bitrix24: Превышен лимит запросов. Пожалуйста, подождите минуту и попробуйте снова.");
      }
      let stagesData: any;
      try {
        stagesData = JSON.parse(stagesText);
      } catch {
        throw new Error("Bitrix24: Неверный ответ сервера при загрузке стадий.");
      }

      const allStages = (stagesData.result || []).sort((a: any, b: any) => (Number(a.SORT) || 0) - (Number(b.SORT) || 0));
      if (allStages.length > 0) {
        setLocalStages(allStages.map((st: any) => ({ id: String(st.STATUS_ID), name: `${st.NAME} (${st.STATUS_ID})` })));
      }
      const startIdx = allStages.findIndex((s: any) => isSameStageHelper(s.STATUS_ID, startStageId, catId));
      const finalIdx = finalStageId ? allStages.findIndex((s: any) => isSameStageHelper(s.STATUS_ID, finalStageId, catId)) : -1;

      if (startIdx === -1) {
        throw new Error("Стадия снабжения не найдена в списке стадий B24");
      }

      let validStageIds: string[];
      if (finalIdx !== -1 && finalIdx > startIdx) {
        validStageIds = allStages
          .slice(startIdx, finalIdx)
          .filter((s: any) => !isStageClosedHelper(s.STATUS_ID) && s.SEMANTICS !== "S" && s.SEMANTICS !== "F")
          .map((s: any) => String(s.STATUS_ID));
        if (validStageIds.length === 0) validStageIds = [String(allStages[startIdx].STATUS_ID)];
      } else {
        validStageIds = [String(allStages[startIdx].STATUS_ID)];
      }

      const dealsRes = await fetch("/api/bitrix24/query", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          webhookUrl: companyData.bitrix24.webhookUrl,
          method: "crm.deal.list",
          params: {
            filter: {
              CATEGORY_ID: Number(catId),
              STAGE_ID: validStageIds,
              CLOSED: "N"
            },
            order: { DATE_CREATE: "DESC" },
            select: [
              "ID",
              "TITLE",
              "STAGE_ID",
              "CLOSEDATE",
              "BEGINDATE",
              "CLOSED",
              ...Object.values(companyData.bitrix24.fieldMappings || {})
            ]
          }
        })
      });
      const dealsText = await dealsRes.text();
      if (!dealsRes.ok || dealsText.includes("Rate exceeded")) {
        throw new Error("Bitrix24: Превышен лимит запросов при загрузке сделок. Пожалуйста, подождите.");
      }
      let dealsData: any;
      try {
        dealsData = JSON.parse(dealsText);
      } catch {
        throw new Error("Bitrix24: Неверный ответ сервера при загрузке сделок.");
      }

      const deals = (dealsData.result || []).filter((d: any) => {
        if (d.CLOSED === "Y" || isStageClosedHelper(d.STAGE_ID)) return false;
        return validStageIds.some((v) => isSameStageHelper(d.STAGE_ID, v, catId));
      });
      const activeB24Ids = new Set(deals.map((d: any) => String(d.ID)));

      const mappings = companyData.bitrix24.fieldMappings || {};
      for (const deal of deals) {
        if (deal.CLOSED === "Y") continue;
        const orderId = `b24_${deal.ID}`;

        let readyDateValue = "";
        const findField = (name: string) => {
          if (!name) return undefined;
          return deal[name] || deal[name.toUpperCase()] || deal[name.toLowerCase()];
        };

        if (mappings.readyDate) {
          readyDateValue = findField(mappings.readyDate);
        }
        if (!readyDateValue) {
          readyDateValue = deal.CLOSEDATE || deal.BEGINDATE || "";
        }

        const procurementStatus: any = {};
        const categoryMapping: Record<string, any> = {
          "Фасады заказные": mappings.expenseCustomFacades,
          "Фасады пильные": mappings.expenseFacades,
          "ЛДСП/Кромка/ХФД": mappings.expenseLDSP,
          Фурнитура: mappings.expenseHardware,
          "Зеркала/Двери/Стекла": mappings.expenseMirrors,
          "Столешницы и стеновые": mappings.expenseCountertops,
          "Столешницы и стеновые камень/компактплиты": mappings.expenseStoneCountertops
        };

        const existingDoc = allOrdersRef.current.find((o) => o.id === orderId) || orders.find((o) => o.id === orderId);
        const currentStatus = existingDoc?.procurementStatus || {};

        PROCUREMENT_DEFAULT_CATEGORIES.forEach((cat) => {
          const b24Field = categoryMapping[cat];
          const budgetAmount = Math.floor(Number(deal[b24Field]) || 0);

          const existingData = currentStatus[cat] || {};
          const items =
            existingData.items ||
            (existingData.status &&
            existingData.status !== "Не заказано" &&
            existingData.status !== "Не требуется" &&
            existingData.status !== "Нет в проекте"
              ? [
                  {
                    id: "legacy-" + Date.now(),
                    status: existingData.status,
                    actualAmount: existingData.actualAmount || 0,
                    supplierId: existingData.supplierId || "",
                    invoiceNumber: existingData.invoiceNumber || "",
                    arrivalDate: existingData.arrivalDate || ""
                  }
                ]
              : []);

          const totalActual = items.reduce((sum: number, i: any) => sum + (Number(i.actualAmount) || 0), 0);

          let derivedStatus =
            existingData.status ||
            (budgetAmount === 0 && totalActual === 0 && items.length === 0 ? "Не требуется" : "Не заказано");
          if (derivedStatus === "Нет в проекте") derivedStatus = "Не требуется";
          if (items.length > 0) {
            const hasOrdered = items.some((i: any) => i.status === "Заказано");
            const hasAnyReceived = items.some((i: any) => i.status === "Поступило");
            const allReceivedOrNotReq = items.every(
              (i: any) => i.status === "Поступило" || i.status === "Нет в проекте" || i.status === "Не требуется"
            );
            const allNotReq = items.every(
              (i: any) => i.status === "Нет в проекте" || i.status === "Не требуется"
            );
            if (allNotReq) derivedStatus = "Не требуется";
            else if (hasAnyReceived && allReceivedOrNotReq) derivedStatus = "Поступило";
            else if (hasOrdered) derivedStatus = "Заказано";
          } else if (budgetAmount === 0 && totalActual === 0 && derivedStatus === "Поступило") {
            derivedStatus = "Не требуется";
          }

          procurementStatus[cat] = {
            amount: budgetAmount,
            items,
            status: derivedStatus,
            actualAmount: totalActual,
            updatedAt: existingData.updatedAt || new Date().toISOString()
          };
        });

        await setDoc(
          doc(db, "companies", companyData.id, "projectSets", orderId),
          {
            name: deal.TITLE,
            readyDate: readyDateValue,
            b24DealId: deal.ID,
            b24DealStageId: deal.STAGE_ID,
            b24Closed: false,
            isProcurementInactive: false,
            procurementStatus,
            updatedAt: new Date().toISOString()
          },
          { merge: true }
        );
      }

      // Mark deals moved out of active stages or closed in B24 as inactive/completed WITHOUT deleting them
      const allStoredOrders = allOrdersRef.current.length > 0 ? allOrdersRef.current : orders;
      const staleOrders = allStoredOrders.filter((o: any) => {
        if (o.isProcurementInactive === true && o.b24Closed === true) return false;
        const dealId = o.b24DealId
          ? String(o.b24DealId)
          : String(o.id || "").startsWith("b24_")
            ? String(o.id).replace(/^b24_/, "")
            : "";
        if (!dealId) return false;
        return !activeB24Ids.has(dealId);
      });

      if (staleOrders.length > 0) {
        const staleIdToOrder = new Map<string, any>();
        staleOrders.forEach((o: any) => {
          const dealId = o.b24DealId ? String(o.b24DealId) : String(o.id).replace(/^b24_/, "");
          if (dealId) staleIdToOrder.set(dealId, o);
        });
        const staleIds = Array.from(staleIdToOrder.keys());
        const CHUNK_SIZE = 50;
        for (let i = 0; i < staleIds.length; i += CHUNK_SIZE) {
          const chunkIds = staleIds.slice(i, i + CHUNK_SIZE);
          try {
            const checkRes = await fetch("/api/bitrix24/query", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                webhookUrl: companyData.bitrix24.webhookUrl,
                method: "crm.deal.list",
                params: {
                  filter: { ID: chunkIds },
                  select: ["ID", "STAGE_ID", "CLOSED", "CATEGORY_ID"]
                }
              })
            });
            if (checkRes.ok) {
              const checkData = await checkRes.json();
              const checkList = Array.isArray(checkData.result) ? checkData.result : [];
              const returnedIds = new Set<string>();
              for (const cd of checkList) {
                const cid = String(cd.ID);
                returnedIds.add(cid);
                const isWrongCategory = cd.CATEGORY_ID !== undefined && String(cd.CATEGORY_ID) !== String(catId);
                const isOutOfStage = !validStageIds.some((v) => isSameStageHelper(cd.STAGE_ID, v, catId));
                const isClosed = cd.CLOSED === "Y" || isStageClosedHelper(cd.STAGE_ID);
                if (isClosed || isOutOfStage || isWrongCategory) {
                  const targetOrder = staleIdToOrder.get(cid);
                  const targetDocId = targetOrder?.id || `b24_${cid}`;
                  await updateDoc(doc(db, "companies", companyData.id, "projectSets", targetDocId), {
                    b24DealStageId: cd.STAGE_ID,
                    b24Closed: isClosed,
                    isProcurementInactive: true,
                    procurementCompletedAt: targetOrder?.procurementCompletedAt || new Date().toISOString()
                  });
                }
              }
              for (const requestedId of chunkIds) {
                if (!returnedIds.has(requestedId)) {
                  const targetOrder = staleIdToOrder.get(requestedId);
                  if (targetOrder && !targetOrder.isProcurementInactive) {
                    await updateDoc(doc(db, "companies", companyData.id, "projectSets", targetOrder.id), {
                      isProcurementInactive: true,
                      procurementCompletedAt: targetOrder?.procurementCompletedAt || new Date().toISOString()
                    });
                  }
                }
              }
            }
          } catch (err) {
            console.warn("Could not check stale deals chunk:", err);
          }
        }
      }

      if (!silent) {
        showToast(`Синхронизация завершена: актуальных сделок — ${deals.length}`, "success");
      }
    } catch (e: any) {
      console.error("Sync error:", e);
      if (!silent) {
        showToast(e?.message || "Ошибка синхронизации с Bitrix24", "error");
      }
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    if (
      companyData?.id &&
      companyData?.bitrix24?.webhookUrl &&
      companyData?.bitrix24?.procurementStageId &&
      autoSyncedCompanyRef.current !==
        `${companyData.id}_${companyData.bitrix24.procurementStageId}_${companyData.bitrix24.procurementFinalStageId || ""}`
    ) {
      autoSyncedCompanyRef.current = `${companyData.id}_${companyData.bitrix24.procurementStageId}_${companyData.bitrix24.procurementFinalStageId || ""}`;
      syncDeals(true);
    }
  }, [
    companyData?.id,
    companyData?.bitrix24?.webhookUrl,
    companyData?.bitrix24?.procurementStageId,
    companyData?.bitrix24?.procurementFinalStageId
  ]);

  const handleUpdateStatus = async () => {
    if (!editingCell) return;
    setIsSyncing(true);

    const catData = editingCell.order.procurementStatus?.[editingCell.category] || {};
    const budgetAmount = catData.amount || 0;

    let finalItems = [...categoryItems];
    if (editingItemIndex !== null && editingItemIndex >= 0) {
      finalItems[editingItemIndex] = {
        ...finalItems[editingItemIndex],
        status: editStatus,
        actualAmount: Number(editAmount) || 0,
        supplierId: editSupplierId,
        invoiceNumber: editInvoice,
        arrivalDate: editArrivalDate,
        isCredit: editIsCredit,
        updatedAt: new Date().toISOString()
      };
    } else if (editingItemIndex === -1) {
      finalItems.push({
        id: Math.random().toString(36).substr(2, 9),
        status: editStatus,
        actualAmount: Number(editAmount) || 0,
        supplierId: editSupplierId,
        invoiceNumber: editInvoice,
        arrivalDate: editArrivalDate,
        isCredit: editIsCredit,
        updatedAt: new Date().toISOString()
      });
    }

    finalItems = finalItems.filter((i) => i.status !== "Не заказано" || i.actualAmount > 0 || i.invoiceNumber);

    const actualTotal = finalItems.reduce((sum, i) => sum + (Number(i.actualAmount) || 0), 0);
    const hasOrdered = finalItems.some((i) => i.status === "Заказано");
    const hasReceived =
      finalItems.length > 0 &&
      finalItems.some((i) => i.status === "Поступило") &&
      finalItems.every((i) => i.status === "Поступило" || i.status === "Нет в проекте" || i.status === "Не требуется");
    const hasNotInProject =
      finalItems.length > 0 && finalItems.every((i) => i.status === "Нет в проекте" || i.status === "Не требуется");

    let primaryStatus = "Не заказано";
    if (hasNotInProject) primaryStatus = "Не требуется";
    else if (hasReceived) primaryStatus = "Поступило";
    else if (hasOrdered) primaryStatus = "Заказано";
    else if (finalItems.length > 0)
      primaryStatus = finalItems[0].status === "Нет в проекте" ? "Не требуется" : finalItems[0].status;
    else if (budgetAmount === 0 && actualTotal === 0) primaryStatus = "Не требуется";

    try {
      const currentProcSync = editingCell.order.procurementStatus || {};
      const updatedProcStatus = {
        ...currentProcSync,
        [editingCell.category]: {
          amount: budgetAmount,
          items: finalItems,
          status: primaryStatus,
          actualAmount: actualTotal,
          updatedAt: new Date().toISOString()
        }
      };

      setOrders((prev) =>
        prev.map((o) => (o.id === editingCell.order.id ? { ...o, procurementStatus: updatedProcStatus } : o))
      );

      await updateDoc(doc(db, "companies", companyData.id, "projectSets", editingCell.order.id), {
        procurementStatus: updatedProcStatus,
        updatedAt: new Date().toISOString()
      });
      setEditingCell(null);
      setEditingItemIndex(null);
      showToast("Данные по счетам обновлены", "success");
    } catch (error) {
      console.error("Save error:", error);
      showToast("Не удалось сохранить изменения", "error");
    } finally {
      setIsSyncing(false);
    }
  };

  const handleToggleOrderComplete = async (order: any, complete: boolean) => {
    const patch = {
      procurementCompletedManually: complete,
      procurementCompletedAt: complete ? new Date().toISOString() : null,
      updatedAt: new Date().toISOString()
    };

    setOrders((prev) => prev.map((o) => (o.id === order.id ? { ...o, ...patch } : o)));
    try {
      await updateDoc(doc(db, "companies", companyData.id, "projectSets", order.id), patch);
      showToast(
        complete ? "Задача завершена и перенесена в «Завершённые»" : "Задача возвращена в «Актуальные»",
        "success"
      );
    } catch (err) {
      console.error("Toggle complete error:", err);
      showToast("Ошибка сохранения статуса задачи", "error");
    }
  };

  const handleSaveOrderMeta = async (orderId: string, patch: Record<string, any>) => {
    const fullPatch = { ...patch, updatedAt: new Date().toISOString() };
    setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, ...fullPatch } : o)));
    try {
      await updateDoc(doc(db, "companies", companyData.id, "projectSets", orderId), fullPatch);
      showToast("Документ заказа записан", "success");
    } catch (err) {
      console.error("Save order meta error:", err);
      showToast("Ошибка при сохранении документа", "error");
    }
  };

  const handleUpdateBazisItemStatus = async (
    order: any,
    bazisIndex: number,
    patch: { procurementStatus?: string; receivedQty?: number; orderedQty?: number }
  ) => {
    if (!order?.bazisData?.items?.[bazisIndex]) return;
    const nextItems = order.bazisData.items.map((item: any, idx: number) =>
      idx === bazisIndex ? { ...item, ...patch } : item
    );
    const nextBazisData = {
      ...order.bazisData,
      items: nextItems
    };

    setOrders((prev) =>
      prev.map((o) => (o.id === order.id ? { ...o, bazisData: nextBazisData, updatedAt: new Date().toISOString() } : o))
    );
    try {
      await updateDoc(doc(db, "companies", companyData.id, "projectSets", order.id), {
        bazisData: nextBazisData,
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      console.error("Bazis item update error:", err);
      showToast("Не удалось сохранить статус позиции Базис", "error");
    }
  };

  const handleAcknowledgeWarehouseProblem = async (order: any, category: string, itemIndex: number) => {
    const newProcurementStatus = { ...(order.procurementStatus || {}) };
    const newItems = [...(newProcurementStatus[category]?.items || [])];
    if (!newItems[itemIndex]) return;
    newItems[itemIndex] = { ...newItems[itemIndex], warehouseCommentRead: true };
    newProcurementStatus[category] = {
      ...(newProcurementStatus[category] || {}),
      items: newItems
    };

    setOrders((prev) =>
      prev.map((o) => (o.id === order.id ? { ...o, procurementStatus: newProcurementStatus } : o))
    );
    try {
      await updateDoc(doc(db, "companies", companyData.id, "projectSets", order.id), {
        procurementStatus: newProcurementStatus
      });
    } catch (err) {
      console.error("Acknowledge problem error:", err);
    }
  };

  const persistSupplyRequest = async (req: SupplyRequestData) => {
    const normalized: SupplyRequestData = {
      ...req,
      items: Array.isArray(req?.items) ? req.items : [],
      supplierSplits: Array.isArray(req?.supplierSplits) ? req.supplierSplits : [],
      orderIds: Array.isArray(req?.orderIds) ? req.orderIds : [],
      orderNames: Array.isArray(req?.orderNames) ? req.orderNames : [],
    };
    setSupplyRequests((prev) => {
      const exists = prev.some((r) => r.id === normalized.id);
      return exists ? prev.map((r) => (r.id === normalized.id ? normalized : r)) : [normalized, ...prev];
    });
    if (companyData?.id && db && doc && setDoc) {
      await setDoc(doc(db, "companies", companyData.id, "supply_requests", normalized.id), normalized, { merge: true }).catch((err: any) =>
        console.warn("Supply request save error:", err)
      );
    }
  };

  const deleteSupplyRequest = async (reqId: string) => {
    setSupplyRequests((prev) => prev.filter((r) => r.id !== reqId));
    if (companyData?.id && db && doc && setDoc) {
      await setDoc(
        doc(db, "companies", companyData.id, "supply_requests", reqId),
        { archived: true, updatedAt: new Date().toISOString() },
        { merge: true }
      ).catch(() => {});
    }
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return "—";
    try {
      if (/^\d{2}\.\d{2}\.\d{4}$/.test(dateStr)) return dateStr;
      let date: Date;
      if (dateStr.includes(".")) {
        const [d, m, y] = dateStr.split(".");
        date = new Date(`${y}-${m}-${d}`);
      } else {
        date = new Date(dateStr);
      }
      if (!isNaN(date.getTime())) {
        return date.toLocaleDateString("ru-RU");
      }
      return dateStr;
    } catch {
      return dateStr;
    }
  };

  const parseDate = (dateStr?: string) => {
    if (!dateStr) return 0;
    if (dateStr.includes("-")) return new Date(dateStr).getTime() || 0;
    if (dateStr.includes(".")) {
      const [d, m, y] = dateStr.split(".");
      return new Date(`${y}-${m}-${d}`).getTime() || 0;
    }
    return new Date(dateStr).getTime() || 0;
  };

  const b24MetricsConfig = useMemo(
    () => ({
      procurementFinalStageId: companyData?.bitrix24?.procurementFinalStageId,
      procurementCategoryId: companyData?.bitrix24?.procurementCategoryId
    }),
    [companyData?.bitrix24?.procurementFinalStageId, companyData?.bitrix24?.procurementCategoryId]
  );

  // Enrich orders with computed metrics once
  const enrichedOrders = useMemo(() => {
    return orders.map((order) => {
      const metrics = computeOrderProcurementMetrics(
        order,
        PROCUREMENT_DEFAULT_CATEGORIES,
        effectiveWarehouseItems,
        b24MetricsConfig
      );
      const docNumber = order?.b24DealId
        ? `00МП-${String(order.b24DealId).padStart(4, "0")}`
        : `00МП-${String(order?.id || "").slice(-6).toUpperCase()}`;
      const supplierNames = metrics.supplierIds
        .map((id) => suppliers.find((s) => s.id === id)?.name)
        .filter(Boolean) as string[];
      const rawStage = String(order?.b24DealStageId || order?.b24StageId || "").trim();
      const stageObj = effectiveStages.find(
        (s) => s.id.toUpperCase() === rawStage.toUpperCase() || s.id.endsWith(`:${rawStage}`)
      );
      const stageName = stageObj ? stageObj.name : rawStage || "—";

      const facadeAlert = metrics.isCompleted
        ? analyzeCustomFacadeDeadline(null, facadeLeadTimes)
        : analyzeCustomFacadeDeadline(order, facadeLeadTimes);

      return {
        order,
        metrics,
        facadeAlert,
        docNumber,
        supplierNames,
        stageName
      };
    });
  }, [orders, effectiveWarehouseItems, b24MetricsConfig, suppliers, effectiveStages, facadeLeadTimes]);

  const allArrivalProblems = useMemo(() => {
    const problems: { order: any; category: string; item: any; itemIndex: number }[] = [];
    orders.forEach((o) => {
      Object.keys(o.procurementStatus || {}).forEach((category) => {
        const cat = o.procurementStatus[category];
        (cat.items || []).forEach((item: any, itemIndex: number) => {
          if (item.hasProblem || (item.status === "Поступило" && (item.receivedQty || 0) < (item.qty || 0))) {
            problems.push({ order: o, category, item, itemIndex });
          }
        });
      });
    });
    return problems;
  }, [orders]);

  const unreadArrivalProblems = useMemo(
    () => allArrivalProblems.filter((p) => !p.item.warehouseCommentRead),
    [allArrivalProblems]
  );

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    let facadeUrgent = 0;
    enrichedOrders.forEach(({ metrics, facadeAlert }) => {
      if (metrics.isCompleted) {
        completed++;
      } else {
        active++;
        if (facadeAlert.severity === "critical" || facadeAlert.severity === "warning") {
          facadeUrgent++;
        }
      }
    });
    return { active, completed, facadeUrgent, total: enrichedOrders.length };
  }, [enrichedOrders]);

  const filteredEnrichedOrders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const list = enrichedOrders.filter(({ order, metrics, facadeAlert, docNumber, supplierNames, stageName }) => {
      if (statusFilter === "active" && metrics.isCompleted) return false;
      if (statusFilter === "completed" && !metrics.isCompleted) return false;

      if (quickStateFilter === "deficit" && !(metrics.provisionPercent < 100 && !metrics.isCompleted)) return false;
      if (quickStateFilter === "facade_urgent" && !(facadeAlert.severity === "critical" || facadeAlert.severity === "warning")) return false;
      if (quickStateFilter === "ordered" && metrics.provisionPercent < 100) return false;
      if (quickStateFilter === "credit" && !metrics.hasDebt) return false;
      if (quickStateFilter === "problem" && !metrics.hasArrivalProblem) return false;

      if (!q) return true;
      return [order.name, order.b24DealId, docNumber, stageName, ...supplierNames]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });

    list.sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case "docNumber":
          cmp = a.docNumber.localeCompare(b.docNumber);
          break;
        case "name":
          cmp = (a.order.name || "").localeCompare(b.order.name || "", "ru");
          break;
        case "readyDate": {
          if (!a.order.readyDate && !b.order.readyDate) cmp = 0;
          else if (!a.order.readyDate) cmp = 1;
          else if (!b.order.readyDate) cmp = -1;
          else cmp = parseDate(a.order.readyDate) - parseDate(b.order.readyDate);
          break;
        }
        case "provisionPercent":
          cmp = a.metrics.provisionPercent - b.metrics.provisionPercent;
          break;
        case "receivedPercent":
          cmp = a.metrics.receivedPercent - b.metrics.receivedPercent;
          break;
        case "budgetPlan":
          cmp = a.metrics.totalBudget - b.metrics.totalBudget;
          break;
        case "actualSpent":
          cmp = a.metrics.totalActual - b.metrics.totalActual;
          break;
        case "updatedAt":
          cmp = parseDate(a.order.updatedAt) - parseDate(b.order.updatedAt);
          break;
        case "completedAt":
          cmp = parseDate(a.order.procurementCompletedAt) - parseDate(b.order.procurementCompletedAt);
          break;
      }
      return sortDirection === "asc" ? cmp : -cmp;
    });

    return list;
  }, [enrichedOrders, searchQuery, statusFilter, quickStateFilter, sortField, sortDirection]);

  const selectedOrder = useMemo(
    () => (selectedOrderId ? orders.find((o) => o.id === selectedOrderId) || null : null),
    [orders, selectedOrderId]
  );

  const visibleRegistryColumns = useMemo(
    () => registryColumns.filter((c) => c.visible),
    [registryColumns]
  );

  const toggleSort = (key: SortKey) => {
    if (sortField === key) {
      setSortDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(key);
      setSortDirection("asc");
    }
  };

  const toggleRowSelection = (orderId: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]
    );
  };

  const toggleSelectAllVisible = () => {
    const visibleIds = filteredEnrichedOrders.map((e) => e.order.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedOrderIds.includes(id));
    if (allSelected) {
      setSelectedOrderIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedOrderIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const renderReadyDateCell = (
    readyDate?: string,
    isCompleted?: boolean,
    facadeAlert?: FacadeDeadlineAnalysis
  ) => {
    const facadeBadge =
      !isCompleted && facadeAlert && (facadeAlert.severity === "critical" || facadeAlert.severity === "warning") ? (
        <span
          title={facadeAlert.detailMessage}
          className={cn(
            "mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold leading-tight w-fit",
            facadeAlert.severity === "critical"
              ? "bg-rose-50 text-rose-700 border-rose-200"
              : "bg-amber-50 text-amber-800 border-amber-200"
          )}
        >
          <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
          <span>{facadeAlert.shortLabel}</span>
        </span>
      ) : null;

    if (!readyDate) {
      return (
        <div className="flex flex-col leading-tight">
          <span className="text-xs text-slate-400">—</span>
          {facadeBadge}
        </div>
      );
    }
    const formatted = formatDate(readyDate);
    if (isCompleted) {
      return <span className="font-mono text-xs text-slate-600 tabular-nums">{formatted}</span>;
    }

    const targetDate = new Date(readyDate);
    if (Number.isNaN(targetDate.getTime())) {
      return <span className="font-mono text-xs text-slate-600 tabular-nums">{formatted}</span>;
    }
    targetDate.setHours(0, 0, 0, 0);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const daysDiff = Math.round((targetDate.getTime() - today.getTime()) / (1000 * 3600 * 24));

    let hintText = `${daysDiff} дн.`;
    let hintClass = "text-emerald-700";
    if (daysDiff < 0) {
      hintText = `проср. ${Math.abs(daysDiff)} дн.`;
      hintClass = "text-rose-600 font-semibold";
    } else if (daysDiff === 0) {
      hintText = "сегодня";
      hintClass = "text-amber-700 font-semibold";
    } else if (daysDiff <= 7) {
      hintText = `через ${daysDiff} дн.`;
      hintClass = "text-amber-700 font-semibold";
    }

    return (
      <div className="flex flex-col leading-tight">
        <span className="font-mono text-xs text-slate-800 tabular-nums">{formatted}</span>
        <span className={cn("text-[11px]", hintClass)}>{hintText}</span>
        {facadeBadge}
      </div>
    );
  };

  const renderRegistryCell = (
    entry: (typeof enrichedOrders)[number],
    colKey: RegistryColumnKey
  ) => {
    const { order, metrics, facadeAlert, docNumber, supplierNames, stageName } = entry;
    const b24DealUrl =
      companyData?.bitrix24?.webhookUrl && order?.b24DealId
        ? `${companyData.bitrix24.webhookUrl.split("/rest/")[0]}/crm/deal/details/${order.b24DealId}/`
        : null;

    switch (colKey) {
      case "select":
        return (
          <input
            type="checkbox"
            checked={selectedOrderIds.includes(order.id)}
            onClick={(e) => e.stopPropagation()}
            onChange={() => toggleRowSelection(order.id)}
            className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
          />
        );
      case "docNumber":
        return (
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums">
              {docNumber}
            </span>
            {b24DealUrl && (
              <a
                href={b24DealUrl}
                target="_blank"
                rel="noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-slate-400 hover:text-blue-600 transition-colors"
                title="Открыть сделку в Bitrix24"
              >
                <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        );
      case "name":
        return (
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span
              className="text-xs font-semibold text-slate-900 group-hover:text-blue-700 truncate"
              title={order.name}
            >
              {order.name || "Без названия"}
            </span>
            <ChevronRight className="w-3.5 h-3.5 text-slate-300 group-hover:text-blue-600 shrink-0" />
          </div>
        );
      case "state": {
        let label = "Требует закупки";
        let cls = "bg-rose-50 text-rose-700 border-rose-200";
        if (metrics.isCompleted) {
          label = "Завершён";
          cls = "bg-emerald-50 text-emerald-700 border-emerald-200";
        } else if (metrics.hasArrivalProblem) {
          label = "Расхождения";
          cls = "bg-rose-50 text-rose-700 border-rose-200";
        } else if (metrics.provisionPercent === 100) {
          label = "Заказан полностью";
          cls = "bg-blue-50 text-blue-700 border-blue-200";
        } else if (metrics.provisionPercent > 0) {
          label = "В работе";
          cls = "bg-amber-50 text-amber-800 border-amber-200";
        }
        return (
          <span className={cn("inline-flex items-center px-2 py-0.5 rounded border text-xs font-semibold whitespace-nowrap", cls)}>
            {label}
          </span>
        );
      }
      case "readyDate":
        return renderReadyDateCell(order.readyDate, metrics.isCompleted, facadeAlert);
      case "provisionPercent":
        return (
          <div className="flex items-center justify-end gap-2">
            <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden shrink-0">
              <div
                className={cn(
                  "h-full",
                  metrics.provisionPercent === 100
                    ? "bg-emerald-600"
                    : metrics.provisionPercent >= 50
                      ? "bg-amber-500"
                      : "bg-rose-500"
                )}
                style={{ width: `${metrics.provisionPercent}%` }}
              />
            </div>
            <span className="font-mono text-xs font-bold text-slate-900 tabular-nums w-9 text-right">
              {metrics.provisionPercent}%
            </span>
          </div>
        );
      case "receivedPercent":
        return (
          <div className="flex items-center justify-end gap-2">
            <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden shrink-0">
              <div
                className={cn("h-full", metrics.receivedPercent === 100 ? "bg-emerald-600" : "bg-blue-600")}
                style={{ width: `${metrics.receivedPercent}%` }}
              />
            </div>
            <span className="font-mono text-xs font-bold text-slate-900 tabular-nums w-9 text-right">
              {metrics.receivedPercent}%
            </span>
          </div>
        );
      case "materialsSummary":
        if (metrics.bazisTotalCount > 0 && metrics.categoriesInProject === 0) {
          return (
            <span className="font-mono text-xs text-slate-700 tabular-nums">
              {metrics.bazisReceivedCount}/{metrics.bazisTotalCount} поз.
            </span>
          );
        }
        return (
          <span className="font-mono text-xs text-slate-700 tabular-nums">
            {metrics.categoriesReceived}/{metrics.categoriesInProject} кат.
            {metrics.bazisTotalCount > 0 && (
              <span className="text-slate-400"> · {metrics.bazisTotalCount} поз.</span>
            )}
          </span>
        );
      case "warehouseCoverage":
        return (
          <span className={cn("font-mono text-xs tabular-nums", metrics.warehouseMatchedCount > 0 ? "text-emerald-700 font-semibold" : "text-slate-400")}>
            {metrics.warehouseMatchedCount > 0 ? `${metrics.warehouseMatchedCount} поз.` : "—"}
          </span>
        );
      case "budgetPlan":
        return (
          <span className="font-mono text-xs text-slate-700 tabular-nums">
            {Math.floor(metrics.totalBudget).toLocaleString("ru-RU")} ₽
          </span>
        );
      case "actualSpent":
        return (
          <span
            className={cn(
              "font-mono text-xs font-semibold tabular-nums",
              metrics.totalActual > metrics.totalBudget && metrics.totalBudget > 0
                ? "text-rose-600"
                : "text-slate-900"
            )}
          >
            {Math.floor(metrics.totalActual).toLocaleString("ru-RU")} ₽
          </span>
        );
      case "debtFlag":
        return metrics.hasDebt ? (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-semibold">
            <HandCoins className="w-3 h-3" />
            <span>В долг</span>
          </span>
        ) : (
          <span className="text-xs text-slate-300">—</span>
        );
      case "suppliers":
        return (
          <span className="text-xs text-slate-600 truncate block max-w-[180px]" title={supplierNames.join(", ")}>
            {supplierNames.length > 0 ? supplierNames.join(", ") : "—"}
          </span>
        );
      case "b24Stage":
        return (
          <span className="text-xs text-slate-600 truncate block max-w-[160px]" title={stageName}>
            {stageName}
          </span>
        );
      case "bazisFile":
        return (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSelectedOrderForBazis(order);
            }}
            className={cn(
              "px-2.5 py-1 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors",
              order.bazisData
                ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
            )}
          >
            <FileSpreadsheet className="w-3 h-3 text-emerald-600 shrink-0" />
            <span>{order.bazisData?.totalItemsCount ? `${order.bazisData.totalItemsCount} поз.` : "Загрузить"}</span>
          </button>
        );
      case "updatedAt":
        return <span className="font-mono text-xs text-slate-500 tabular-nums">{formatDate(order.updatedAt)}</span>;
      case "completedAt":
        return (
          <span className="font-mono text-xs text-slate-500 tabular-nums">
            {order.procurementCompletedAt ? formatDate(order.procurementCompletedAt) : "—"}
          </span>
        );
    }
  };

  const renderSortIndicator = (key: SortKey) => {
    if (sortField !== key) return null;
    return sortDirection === "asc" ? (
      <ChevronUp className="w-3 h-3 text-blue-600 shrink-0" />
    ) : (
      <ChevronDown className="w-3 h-3 text-blue-600 shrink-0" />
    );
  };

  const sortableKeys: Partial<Record<RegistryColumnKey, SortKey>> = {
    docNumber: "docNumber",
    name: "name",
    readyDate: "readyDate",
    provisionPercent: "provisionPercent",
    receivedPercent: "receivedPercent",
    budgetPlan: "budgetPlan",
    actualSpent: "actualSpent",
    updatedAt: "updatedAt",
    completedAt: "completedAt"
  };

  return (
    <div className="flex flex-col h-screen bg-slate-50 font-sans">
      {/* Inline Non-Blocking Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className={cn(
              "fixed top-4 right-6 z-[300] px-4 py-3 rounded-xl border shadow-lg text-xs font-semibold flex items-center gap-2.5 max-w-md",
              toast.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : toast.type === "success"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                  : "bg-slate-900 border-slate-800 text-white"
            )}
          >
            <span>{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* OPTION 1 FULL-SCREEN DOCUMENT MODE OR REGISTRY LIST */}
      {!companyData?.procurementEnabled ? (
        <div className="p-8">
          <div className="bg-white p-12 rounded-2xl border-2 border-dashed border-slate-200 flex flex-col items-center text-center max-w-lg mx-auto mt-10">
            <div className="w-16 h-16 bg-amber-50 rounded-2xl flex items-center justify-center mb-4">
              <AlertCircle className="w-8 h-8 text-amber-500" />
            </div>
            <h2 className="text-xl font-bold text-slate-900">Модуль «Снабжение» выключен</h2>
            <p className="text-slate-500 mt-2 text-sm">
              Перейдите в настройки компании, чтобы активировать раздел и настроить интеграцию с Bitrix24.
            </p>
          </div>
        </div>
      ) : selectedOrder && procurementSubTab === "table" ? (
        <ProcurementOrderDocumentView
          order={selectedOrder}
          categoriesList={PROCUREMENT_DEFAULT_CATEGORIES}
          suppliers={suppliers}
          stages={effectiveStages}
          warehouseItems={effectiveWarehouseItems}
          supplyRequests={supplyRequests}
          b24WebhookUrl={companyData?.bitrix24?.webhookUrl}
          b24Config={b24MetricsConfig}
          materialColumns={materialColumns}
          facadeLeadTimes={facadeLeadTimes}
          onOpenColumnsConfig={() => setColumnConfigModalMode("materials")}
          onBack={() => setSelectedOrderId(null)}
          onEditCategory={(ord, cat) => setEditingCell({ order: ord, category: cat })}
          onOpenBazisModal={(ord) => setSelectedOrderForBazis(ord)}
          onCreateSupplyRequestForOrder={(ord) => {
            setPreselectedOrdersForRequest([ord]);
            setShowCreateSupplyRequestModal(true);
          }}
          onToggleComplete={handleToggleOrderComplete}
          onSaveOrderMeta={handleSaveOrderMeta}
          onUpdateBazisItemStatus={handleUpdateBazisItemStatus}
          onAcknowledgeWarehouseProblem={handleAcknowledgeWarehouseProblem}
        />
      ) : (
        <>
          {/* 1C Top Header Toolbar */}
          <div className="bg-white border-b border-slate-200 px-6 py-3.5 shrink-0 z-30">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-slate-900 rounded-xl flex items-center justify-center text-amber-400 shrink-0">
                    <LayoutDashboard className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="text-lg font-bold text-slate-900 leading-tight">Снабжение</h1>
                    <p className="text-xs text-slate-500">
                      Задачи закупки и обеспечение производства
                    </p>
                  </div>
                </div>

                {/* Sub-Tab Mode */}
                <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setProcurementSubTab("table")}
                    className={cn(
                      "px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors",
                      procurementSubTab === "table"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <ClipboardList className="w-3.5 h-3.5" />
                    <span>Задачи закупки ({counts.total})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProcurementSubTab("requests")}
                    className={cn(
                      "px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors",
                      procurementSubTab === "requests"
                        ? "bg-white text-slate-900 shadow-2xs"
                        : "text-slate-600 hover:text-slate-900"
                    )}
                  >
                    <Truck className="w-3.5 h-3.5" />
                    <span>Заявки на поставку ({supplyRequests.length})</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const pre =
                      selectedOrderIds.length > 0
                        ? orders.filter((o) => selectedOrderIds.includes(o.id))
                        : null;
                    setPreselectedOrdersForRequest(pre);
                    setShowCreateSupplyRequestModal(true);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Создать заявку</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (filteredEnrichedOrders.length > 0) {
                      setSelectedOrderForBazis(filteredEnrichedOrders[0].order);
                    } else if (orders.length > 0) {
                      setSelectedOrderForBazis(orders[0]);
                    } else {
                      setShowBazisModal(true);
                    }
                  }}
                  className="px-3 py-2 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  title="Загрузить спецификацию XLSM из Базис Мебельщик"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Базис (XLSM)</span>
                </button>

                {procurementSubTab === "table" && (
                  <button
                    type="button"
                    onClick={() => setColumnConfigModalMode("registry")}
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    title="Настроить отображаемые столбцы и их порядок"
                  >
                    <Columns3 className="w-3.5 h-3.5" />
                    <span>Настройка формы</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setShowProblemsModal(true)}
                  className={cn(
                    "px-3 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer",
                    unreadArrivalProblems.length > 0
                      ? "bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                  )}
                >
                  {unreadArrivalProblems.length > 0 ? (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                      <span>События склада ({unreadArrivalProblems.length})</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>События склада</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowProcurementSettingsModal(true)}
                  className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                  title="Настройки категорий снабжения"
                >
                  <Settings className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={() => syncDeals(false)}
                  disabled={isSyncing}
                  className={cn(
                    "px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer",
                    isSyncing
                      ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                      : "bg-slate-900 hover:bg-slate-800 text-white"
                  )}
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", isSyncing && "animate-spin")} />
                  <span>{isSyncing ? "Загрузка..." : "Синхронизировать"}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Body Area */}
          {procurementSubTab === "requests" ? (
            <div className="flex-1 overflow-auto p-6">
              <SupplyRequestsView
                companyId={companyData?.id || "company_1"}
                companyEmail={companyData?.companyEmail}
                supplyRequests={supplyRequests}
                suppliers={suppliers}
                onSaveRequest={persistSupplyRequest}
                onDeleteRequest={deleteSupplyRequest}
                onOpenCreateModal={() => {
                  setPreselectedOrdersForRequest(null);
                  setShowCreateSupplyRequestModal(true);
                }}
                showAlert={(t, m) => showToast(`${t}: ${m}`, "success")}
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0 p-5 gap-3">
              {/* Filter Bar: Актуальные / Завершённые / Все + Search */}
              <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setStatusFilter("active")}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors",
                        statusFilter === "active"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      <span>Актуальные</span>
                      <span className="font-mono text-[11px] text-blue-700 font-bold tabular-nums">
                        {counts.active}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("completed")}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors",
                        statusFilter === "completed"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      <Archive className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Завершённые</span>
                      <span className="font-mono text-[11px] text-emerald-700 font-bold tabular-nums">
                        {counts.completed}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter("all")}
                      className={cn(
                        "px-3 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors",
                        statusFilter === "all"
                          ? "bg-white text-slate-900 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      <span>Все</span>
                      <span className="font-mono text-[11px] text-slate-500 font-bold tabular-nums">
                        {counts.total}
                      </span>
                    </button>
                  </div>

                  <select
                    value={quickStateFilter}
                    onChange={(e) => setQuickStateFilter(e.target.value as QuickStateFilter)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 focus:outline-none focus:border-blue-500"
                  >
                    <option value="all">Все состояния</option>
                    <option value="deficit">Есть дефицит / не заказано</option>
                    <option value="facade_urgent">Срочно заказать фасады ({counts.facadeUrgent})</option>
                    <option value="ordered">Обеспечено на 100%</option>
                    <option value="credit">С оплатой в долг</option>
                    <option value="problem">С расхождениями склада</option>
                  </select>

                  {counts.facadeUrgent > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        setQuickStateFilter((prev) =>
                          prev === "facade_urgent" ? "all" : "facade_urgent"
                        )
                      }
                      className={cn(
                        "px-2.5 py-1.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors",
                        quickStateFilter === "facade_urgent"
                          ? "bg-rose-600 text-white border-rose-600 shadow-xs"
                          : "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                      )}
                      title="Заказы, в которых пора срочно заказывать заказные фасады, иначе они не успеют к дате готовности"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Срочно фасады ({counts.facadeUrgent})</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Поиск по №, заказу, поставщику..."
                      className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-xs w-64 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Multi-row selection bar */}
              {selectedOrderIds.length > 0 && (
                <div className="bg-slate-900 text-white rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2.5 text-xs">
                    <span className="px-2 py-0.5 rounded bg-amber-400 text-slate-950 font-mono font-bold">
                      {selectedOrderIds.length}
                    </span>
                    <span className="font-semibold">
                      Выбрано задач закупки для объединения в заявку на поставку
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedOrderIds([])}
                      className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer"
                    >
                      Снять выделение
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreselectedOrdersForRequest(
                          orders.filter((o) => selectedOrderIds.includes(o.id))
                        );
                        setShowCreateSupplyRequestModal(true);
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Сформировать общую заявку</span>
                    </button>
                  </div>
                </div>
              )}

              {/* 1C Configurable Registry Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex-1 flex flex-col min-h-0">
                <div className="flex-1 overflow-auto">
                  {filteredEnrichedOrders.length === 0 ? (
                    <div className="py-20 px-6 text-center space-y-3">
                      <Package className="w-10 h-10 text-slate-300 mx-auto" />
                      <h3 className="text-base font-bold text-slate-900">
                        {statusFilter === "completed"
                          ? "Завершённых задач пока нет"
                          : orders.length === 0
                            ? "Задачи снабжения не синхронизированы"
                            : "По выбранным фильтрам задачи не найдены"}
                      </h3>
                      <p className="text-xs text-slate-500 max-w-md mx-auto">
                        {statusFilter === "completed"
                          ? "Когда заказ будет обеспечен и получен на склад на 100%, закрыт в CRM или завершён вручную, он появится здесь."
                          : "Синхронизируйте сделки Bitrix24 или сбросьте строку поиска и фильтры."}
                      </p>
                      <div className="flex items-center justify-center gap-2 pt-2">
                        {statusFilter !== "all" && orders.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setStatusFilter("all");
                              setQuickStateFilter("all");
                              setSearchQuery("");
                            }}
                            className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                          >
                            Показать все задачи ({counts.total})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => syncDeals(false)}
                          className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Синхронизировать с CRM</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <table className="w-full border-collapse text-left">
                      <thead className="sticky top-0 z-20 bg-slate-100 border-b border-slate-200">
                        <tr className="text-[11px] font-semibold text-slate-600">
                          {visibleRegistryColumns.map((col) => {
                            const sortKey = sortableKeys[col.key];
                            const isAllSelected =
                              col.key === "select" &&
                              filteredEnrichedOrders.length > 0 &&
                              filteredEnrichedOrders.every((e) => selectedOrderIds.includes(e.order.id));
                            return (
                              <th
                                key={col.key}
                                onClick={sortKey ? () => toggleSort(sortKey) : undefined}
                                className={cn(
                                  "px-3 py-2.5 border-r border-slate-200/80 last:border-r-0 whitespace-nowrap select-none",
                                  col.widthClass,
                                  sortKey && "cursor-pointer hover:bg-slate-200/60 transition-colors",
                                  col.align === "right"
                                    ? "text-right"
                                    : col.align === "center"
                                      ? "text-center"
                                      : "text-left"
                                )}
                              >
                                {col.key === "select" ? (
                                  <input
                                    type="checkbox"
                                    checked={isAllSelected}
                                    onChange={toggleSelectAllVisible}
                                    className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                    title="Выделить все видимые"
                                  />
                                ) : (
                                  <div
                                    className={cn(
                                      "inline-flex items-center gap-1",
                                      col.align === "right" && "justify-end w-full"
                                    )}
                                  >
                                    <span>{col.label}</span>
                                    {sortKey && renderSortIndicator(sortKey)}
                                  </div>
                                )}
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/70">
                        {filteredEnrichedOrders.map((entry) => {
                          const { order, metrics } = entry;
                          return (
                            <tr
                              key={order.id}
                              onClick={() => setSelectedOrderId(order.id)}
                              className={cn(
                                "h-11 cursor-pointer transition-colors group",
                                metrics.isCompleted
                                  ? "bg-emerald-50/20 hover:bg-emerald-50/50"
                                  : metrics.hasArrivalProblem
                                    ? "bg-rose-50/25 hover:bg-rose-50/60"
                                    : "bg-white hover:bg-amber-50/40"
                              )}
                            >
                              {visibleRegistryColumns.map((col) => (
                                <td
                                  key={col.key}
                                  className={cn(
                                    "px-3 py-2 border-r border-slate-100 last:border-r-0 align-middle",
                                    col.align === "right"
                                      ? "text-right"
                                      : col.align === "center"
                                        ? "text-center"
                                        : "text-left"
                                  )}
                                >
                                  {renderRegistryCell(entry, col.key)}
                                </td>
                              ))}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Footer summary strip */}
                <div className="px-4 py-2 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 shrink-0">
                  <span>
                    Показано задач: <strong className="font-mono text-slate-900">{filteredEnrichedOrders.length}</strong> из{" "}
                    <strong className="font-mono text-slate-900">{orders.length}</strong>
                  </span>
                  <span className="text-slate-500">
                    Нажмите на любую строку, чтобы открыть документ заказа и состав материалов
                  </span>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Column Config Modal (for Registry or Materials Table) */}
      {columnConfigModalMode && (
        <ProcurementTableConfigModal
          title={
            columnConfigModalMode === "registry"
              ? "Настройка формы списка задач (1С)"
              : "Настройка формы таблицы материалов"
          }
          subtitle={
            columnConfigModalMode === "registry"
              ? "Выберите нужные столбцы реестра закупок и их порядок"
              : "Выберите столбцы документа заказа и их порядок"
          }
          columns={columnConfigModalMode === "registry" ? registryColumns : materialColumns}
          defaultColumns={
            columnConfigModalMode === "registry" ? DEFAULT_REGISTRY_COLUMNS : DEFAULT_MATERIAL_COLUMNS
          }
          onSave={(nextCols) => saveColumnsConfig(columnConfigModalMode, nextCols)}
          onClose={() => setColumnConfigModalMode(null)}
        />
      )}

      {/* Precision Invoice Edit Modal */}
      <AnimatePresence>
        {editingCell && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 sm:p-8">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setEditingCell(null)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              className="relative bg-white w-full max-w-xl rounded-2xl shadow-2xl overflow-hidden border border-slate-200"
            >
              <div className="bg-slate-900 px-6 py-5 flex items-center justify-between text-white">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider mb-1">
                    {editingCell.category}
                  </div>
                  <h2 className="text-lg font-bold truncate">{editingCell.order.name}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingCell(null)}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 max-h-[72vh] overflow-y-auto">
                {editingItemIndex === null ? (
                  <div className="space-y-5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                        Список счетов и оплат
                      </h3>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingItemIndex(-1);
                          setEditStatus("Не заказано");
                          setEditAmount("");
                          setEditSupplierId("");
                          setEditInvoice("");
                          setEditArrivalDate("");
                          setEditIsCredit(false);
                        }}
                        className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Добавить счёт</span>
                      </button>
                    </div>

                    {categoryItems.length === 0 ? (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 flex flex-col items-center text-center">
                        <FileText className="w-8 h-8 text-slate-300 mb-2" />
                        <p className="text-slate-500 text-xs font-medium">Счета по категории пока не добавлены</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {categoryItems.map((item, idx) => {
                          const supplier = suppliers.find((s) => s.id === item.supplierId);
                          const config =
                            STATUS_CONFIG[item.status as keyof typeof STATUS_CONFIG] ||
                            STATUS_CONFIG["Не заказано"];

                          return (
                            <div
                              key={item.id || idx}
                              className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col gap-3"
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", config.bg)}>
                                    <config.icon className={cn("w-5 h-5", config.color)} />
                                  </div>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2 mb-0.5">
                                      <span className="text-xs font-bold text-slate-900 truncate">
                                        {item.invoiceNumber || "Без номера"}
                                      </span>
                                      <span className={cn("text-[11px] font-semibold px-2 py-0.5 rounded border", config.bg, config.color, config.border)}>
                                        {item.status}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                                      <span>{supplier?.name || "Поставщик не указан"}</span>
                                      {item.arrivalDate && <span>{formatDate(item.arrivalDate)}</span>}
                                      {item.isCredit && <span className="text-amber-700 font-semibold">В долг</span>}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="font-mono text-sm font-bold text-slate-900 tabular-nums mr-1">
                                    {Number(item.actualAmount || 0).toLocaleString("ru-RU")} ₽
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingItemIndex(idx);
                                      setEditStatus(item.status);
                                      setEditAmount(String(item.actualAmount || ""));
                                      setEditSupplierId(item.supplierId || "");
                                      setEditInvoice(item.invoiceNumber || "");
                                      setEditArrivalDate(item.arrivalDate || "");
                                      setEditIsCredit(Boolean(item.isCredit));
                                    }}
                                    className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-blue-600 hover:text-white cursor-pointer"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const newItems = categoryItems.filter((_, i) => i !== idx);
                                      const newActual = newItems.reduce(
                                        (sum: number, i: any) => sum + (Number(i.actualAmount) || 0),
                                        0
                                      );
                                      const nextStatusObj = {
                                        ...(editingCell.order.procurementStatus || {}),
                                        [editingCell.category]: {
                                          ...(editingCell.order.procurementStatus?.[editingCell.category] || {}),
                                          items: newItems,
                                          actualAmount: newActual
                                        }
                                      };
                                      setCategoryItems(newItems);
                                      setOrders((prev) =>
                                        prev.map((o) =>
                                          o.id === editingCell.order.id ? { ...o, procurementStatus: nextStatusObj } : o
                                        )
                                      );
                                      await updateDoc(doc(db, "companies", companyData.id, "projectSets", editingCell.order.id), {
                                        procurementStatus: nextStatusObj
                                      });
                                    }}
                                    className="p-2 rounded-lg bg-rose-50 text-rose-500 hover:bg-rose-600 hover:text-white cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>

                              {item.warehouseComment && (
                                <div className="bg-rose-50 border border-rose-200 rounded-lg p-2.5 flex items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-2 text-rose-800">
                                    <MessageSquare className="w-4 h-4 text-rose-500 shrink-0" />
                                    <span>{item.warehouseComment}</span>
                                  </div>
                                  {!item.warehouseCommentRead && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const newItems = [...categoryItems];
                                        newItems[idx] = { ...newItems[idx], warehouseCommentRead: true };
                                        setCategoryItems(newItems);
                                        await handleAcknowledgeWarehouseProblem(editingCell.order, editingCell.category, idx);
                                      }}
                                      className="px-2.5 py-1 bg-rose-600 text-white rounded text-[11px] font-semibold cursor-pointer shrink-0"
                                    >
                                      Ознакомлен
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="pt-4 border-t border-slate-200 flex justify-between items-center text-xs">
                      <span className="text-slate-500 font-medium">Плановый бюджет категории:</span>
                      <span className="font-mono font-bold text-slate-900">
                        {(editingCell.order.procurementStatus?.[editingCell.category]?.amount || 0).toLocaleString("ru-RU")} ₽
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-5">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setEditingItemIndex(null)}
                        className="p-2 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4 rotate-180" />
                      </button>
                      <h3 className="text-sm font-bold text-slate-900">
                        {editingItemIndex === -1 ? "Новый счёт" : "Редактировать счёт"}
                      </h3>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-600 mb-2 block">Статус</label>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {["Не требуется", "Не заказано", "Заказано", "Поступило"].map((s) => {
                          const isActive = editStatus === s || (s === "Не требуется" && editStatus === "Нет в проекте");
                          const config = STATUS_CONFIG[s as keyof typeof STATUS_CONFIG];
                          const Icon = config.icon;
                          return (
                            <button
                              key={s}
                              type="button"
                              onClick={() => setEditStatus(s)}
                              className={cn(
                                "flex flex-col items-center gap-1.5 p-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors",
                                isActive
                                  ? cn(config.bg, config.border, config.color)
                                  : "bg-slate-50 border-slate-200 text-slate-500 hover:bg-white"
                              )}
                            >
                              <Icon className="w-4 h-4" />
                              <span className="text-center leading-tight">{s}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">Поставщик</label>
                        <select
                          value={editSupplierId}
                          onChange={(e) => setEditSupplierId(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white rounded-lg font-medium outline-none"
                        >
                          <option value="">Не выбран</option>
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Номер счёта</label>
                        <input
                          type="text"
                          placeholder="№ счёта"
                          value={editInvoice}
                          onChange={(e) => setEditInvoice(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white rounded-lg outline-none"
                        />
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Дата прихода</label>
                        <input
                          type="date"
                          value={editArrivalDate}
                          onChange={(e) => setEditArrivalDate(e.target.value)}
                          className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white rounded-lg outline-none"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block font-semibold text-slate-600 mb-1">Сумма фактически (₽)</label>
                        <div className="relative">
                          <CreditCard className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="number"
                            placeholder="Введите сумму"
                            value={editAmount}
                            onChange={(e) => setEditAmount(e.target.value)}
                            className="w-full pl-9 pr-4 py-2.5 bg-slate-50 border border-slate-200 focus:border-blue-500 focus:bg-white rounded-lg font-mono font-semibold outline-none"
                          />
                        </div>
                      </div>
                    </div>

                    {editStatus === "Заказано" && (
                      <label className="flex items-center gap-3 cursor-pointer p-3 border border-amber-200 rounded-xl bg-amber-50 text-xs">
                        <input
                          type="checkbox"
                          checked={editIsCredit}
                          onChange={(e) => setEditIsCredit(e.target.checked)}
                          className="w-4 h-4 text-amber-600 rounded border-amber-300"
                        />
                        <div>
                          <div className="font-bold text-amber-900">Везут в долг</div>
                          <div className="text-amber-700">Оплата счёта будет проведена позже</div>
                        </div>
                      </label>
                    )}

                    <div className="flex gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => setEditingItemIndex(null)}
                        className="flex-1 py-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        Отмена
                      </button>
                      <button
                        type="button"
                        onClick={handleUpdateStatus}
                        className="flex-[2] py-2.5 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
                      >
                        Сохранить счёт
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Warehouse Arrival Problems Modal */}
      <AnimatePresence>
        {showProblemsModal && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs"
              onClick={() => setShowProblemsModal(false)}
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 16 }}
              className="bg-white rounded-2xl shadow-2xl border border-slate-200 relative w-full max-w-3xl overflow-hidden flex flex-col max-h-[85vh]"
            >
              <div className="p-5 border-b border-slate-200 flex items-center justify-between bg-slate-50">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-rose-100 rounded-xl flex items-center justify-center">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">События прихода на склад</h3>
                    <p className="text-xs text-slate-500">Недопоставки и комментарии приёмки</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowProblemsModal(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-auto p-5 space-y-3">
                {allArrivalProblems.length === 0 ? (
                  <div className="text-center py-10 text-slate-400 text-xs font-medium">
                    Активных проблем или расхождений при приёмке не зафиксировано.
                  </div>
                ) : (
                  allArrivalProblems.map((prob, idx) => {
                    const { order, category, item, itemIndex } = prob;
                    const isRead = item.warehouseCommentRead;
                    return (
                      <div
                        key={idx}
                        className={cn(
                          "border rounded-xl p-4 flex flex-col gap-2.5 text-xs",
                          isRead ? "border-emerald-200 bg-emerald-50/30" : "border-rose-200 bg-rose-50/60"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold text-slate-900">{order.name}</div>
                            <div className="text-slate-500">{category}</div>
                          </div>
                          <span className="font-semibold text-slate-700">
                            {suppliers.find((s) => s.id === item.supplierId)?.name || "Поставщик не выбран"}
                          </span>
                        </div>

                        <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col gap-1">
                          <div className="flex justify-between">
                            <span className="text-slate-500">Статус:</span>
                            <span className={cn("font-semibold", isRead ? "text-emerald-700" : "text-rose-600")}>
                              {item.hasProblem ? "Проблема на складе" : `Сдано ${item.receivedQty || 0} из ${item.qty || 0}`}
                            </span>
                          </div>
                          {item.warehouseComment && (
                            <div className="flex items-start gap-2 pt-1 text-slate-700">
                              <MessageSquare className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                              <span>{item.warehouseComment}</span>
                            </div>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setShowProblemsModal(false);
                              setSelectedOrderId(order.id);
                            }}
                            className="text-blue-600 hover:underline font-semibold cursor-pointer"
                          >
                            Открыть документ заказа →
                          </button>
                          {isRead ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Проверено
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleAcknowledgeWarehouseProblem(order, category, itemIndex)}
                              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>Ознакомлен</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Bazis Import Modal */}
      {showBazisModal && (
        <BazisImportModal
          categories={procurementSettingsData.customCategories}
          warehouseItems={effectiveWarehouseItems}
          showAlert={(t, m) => showToast(`${t}: ${m}`, "error")}
          onClose={() => {
            setShowBazisModal(false);
            setSelectedOrderForBazis(null);
          }}
          onImportComplete={async (items) => {
            if (selectedOrderForBazis) {
              const targetOrder = selectedOrderForBazis;
              const currentProc = targetOrder.procurementStatus || {};
              const updatedProc = { ...currentProc };

              items.forEach((item) => {
                const catName = item.matchedCategoryName || "ЛДСП/Кромка/ХФД";
                const catData = updatedProc[catName] || { amount: 0, items: [] };
                const catItems = [...(catData.items || [])];

                catItems.push({
                  id: `bzs_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
                  status: "Заказано",
                  quantity: item.quantity || 1,
                  qty: item.quantity || 1,
                  productName: item.name,
                  name: item.name,
                  article: item.article || "",
                  actualAmount: Math.round((item.quantity || 1) * 1200),
                  updatedAt: new Date().toISOString()
                });

                const catActualTotal = catItems.reduce((sum, i) => sum + (Number(i.actualAmount) || 0), 0);

                updatedProc[catName] = {
                  ...catData,
                  amount: Math.max(catData.amount || 0, catActualTotal),
                  items: catItems,
                  actualAmount: catActualTotal,
                  status: "Заказано",
                  updatedAt: new Date().toISOString()
                };
              });

              setOrders((prev) =>
                prev.map((o) => (o.id === targetOrder.id ? { ...o, procurementStatus: updatedProc } : o))
              );

              try {
                await updateDoc(doc(db, "companies", companyData.id, "projectSets", targetOrder.id), {
                  procurementStatus: updatedProc,
                  updatedAt: new Date().toISOString()
                });
              } catch (err) {
                console.error("Error updating Bazis items for deal:", err);
              }
            }
            setShowBazisModal(false);
            setSelectedOrderForBazis(null);
          }}
        />
      )}

      {/* Order Bazis Specification Modal */}
      {selectedOrderForBazis && (
        <OrderBazisSpecificationModal
          order={selectedOrderForBazis}
          categories={procurementSettingsData.customCategories}
          warehouseItems={effectiveWarehouseItems}
          suppliers={suppliers}
          showAlert={(t, m) => showToast(`${t}: ${m}`, "error")}
          onClose={() => setSelectedOrderForBazis(null)}
          onSaveBazisData={async (orderId, newBazisData, updatedProcurementStatus) => {
            setOrders((prev) =>
              prev.map((o) =>
                o.id === orderId
                  ? {
                      ...o,
                      bazisData: newBazisData,
                      procurementStatus: updatedProcurementStatus || o.procurementStatus
                    }
                  : o
              )
            );

            try {
              const updatePayload: any = {
                bazisData: newBazisData || null,
                updatedAt: new Date().toISOString()
              };
              if (updatedProcurementStatus) {
                updatePayload.procurementStatus = updatedProcurementStatus;
              }
              await updateDoc(doc(db, "companies", companyData.id, "projectSets", orderId), updatePayload);
              showToast("Спецификация Базис сохранена", "success");
            } catch (err) {
              console.error("Error updating order Bazis data:", err);
              showToast("Ошибка сохранения спецификации Базис", "error");
            }
          }}
        />
      )}

      {/* Procurement Settings Modal */}
      {showProcurementSettingsModal && (
        <ProcurementSettingsModal
          settings={procurementSettingsData}
          onClose={() => setShowProcurementSettingsModal(false)}
          onSave={async (newSettings) => {
            setProcurementSettingsData(newSettings);
            setShowProcurementSettingsModal(false);
            if (!companyData?.id) {
              showToast("Настройки снабжения обновлены локально", "success");
              return;
            }
            let saved = false;
            try {
              const ops: Promise<any>[] = [
                fetch(`/api/companies/${companyData.id}/procurement-settings`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ settings: newSettings }),
                }).then((r) => {
                  if (r.ok) saved = true;
                }),
              ];
              if (db && doc && setDoc) {
                ops.push(
                  setDoc(
                    doc(db, "companies", companyData.id, "settings", "procurement_ui"),
                    { procurementSettings: newSettings, _allowEmptyValues: true, updatedAt: new Date().toISOString() },
                    { merge: true }
                  ).then(() => {
                    saved = true;
                  })
                );
              }
              await Promise.allSettled(ops);
            } catch (_) {}
            if (saved) {
              showToast("Настройки снабжения сохранены", "success");
            } else {
              showToast("Не удалось сохранить настройки снабжения", "error");
            }
          }}
        />
      )}

      {/* Create Supply Request Modal */}
      {showCreateSupplyRequestModal && (
        <CreateSupplyRequestModal
          orders={preselectedOrdersForRequest && preselectedOrdersForRequest.length > 0 ? preselectedOrdersForRequest : orders}
          categories={procurementSettingsData.customCategories}
          suppliers={suppliers}
          warehouseItems={effectiveWarehouseItems}
          showAlert={(t, m) => showToast(`${t}: ${m}`, "error")}
          onClose={() => {
            setShowCreateSupplyRequestModal(false);
            setPreselectedOrdersForRequest(null);
          }}
          onSaveRequest={async (req) => {
            await persistSupplyRequest(req);
            setShowCreateSupplyRequestModal(false);
            setPreselectedOrdersForRequest(null);
            showToast(`Заявка ${req.requestNumber} сформирована`, "success");
          }}
        />
      )}
    </div>
  );
};
