import React, { useState, useEffect } from "react";
import { X, ArrowUp, ArrowDown, RotateCcw, Check, Columns3 } from "lucide-react";
import { cn } from "../../lib/utils";

export const PROCUREMENT_DEFAULT_CATEGORIES = [
  "Фасады заказные",
  "Фасады пильные",
  "ЛДСП/Кромка/ХФД",
  "Фурнитура",
  "Зеркала/Двери/Стекла",
  "Столешницы и стеновые",
  "Столешницы и стеновые камень/компактплиты"
];

export type RegistryColumnKey =
  | "select"
  | "docNumber"
  | "name"
  | "state"
  | "readyDate"
  | "provisionPercent"
  | "receivedPercent"
  | "materialsSummary"
  | "warehouseCoverage"
  | "budgetPlan"
  | "actualSpent"
  | "debtFlag"
  | "suppliers"
  | "b24Stage"
  | "bazisFile"
  | "updatedAt"
  | "completedAt";

export type MaterialColumnKey =
  | "rowNum"
  | "name"
  | "article"
  | "category"
  | "qty"
  | "unit"
  | "warehouseAvailable"
  | "provisionedQty"
  | "orderedQty"
  | "receivedQty"
  | "deficitQty"
  | "status"
  | "supplierInvoice"
  | "arrivalDate"
  | "amount";

export interface ColumnConfigItem<T extends string = string> {
  key: T;
  label: string;
  description?: string;
  visible: boolean;
  locked?: boolean;
  align?: "left" | "center" | "right";
  widthClass?: string;
}

export const DEFAULT_REGISTRY_COLUMNS: ColumnConfigItem<RegistryColumnKey>[] = [
  { key: "select", label: "Выбор", description: "Флажок для создания общей заявки на поставку", visible: true, align: "center", widthClass: "w-10" },
  { key: "docNumber", label: "№ / ID", description: "Номер заказа или ID сделки Битрикс24", visible: true, align: "left", widthClass: "w-28" },
  { key: "name", label: "Заказ / Задача закупки", description: "Название проекта и ссылка на сделку", visible: true, locked: true, align: "left", widthClass: "min-w-[230px]" },
  { key: "state", label: "Состояние", description: "Текущий статус задачи снабжения", visible: true, align: "left", widthClass: "w-40" },
  { key: "readyDate", label: "Срок / Готовность", description: "Плановая дата сдачи и остаток дней", visible: true, align: "left", widthClass: "w-36" },
  { key: "provisionPercent", label: "Обеспечено", description: "Процент заказанных и обеспеченных позиций/категорий", visible: true, align: "right", widthClass: "w-36" },
  { key: "receivedPercent", label: "Поступило", description: "Процент материалов, поступивших на склад", visible: true, align: "right", widthClass: "w-36" },
  { key: "materialsSummary", label: "Позиций / Категорий", description: "Количество позиций или активных категорий в заказе", visible: true, align: "right", widthClass: "w-36" },
  { key: "warehouseCoverage", label: "Склад / Резерв", description: "Позиции, доступные на складе", visible: false, align: "right", widthClass: "w-32" },
  { key: "budgetPlan", label: "План, ₽", description: "Плановый бюджет закупки", visible: true, align: "right", widthClass: "w-28" },
  { key: "actualSpent", label: "Факт / Расход, ₽", description: "Фактическая сумма счетов и оплат", visible: true, align: "right", widthClass: "w-32" },
  { key: "debtFlag", label: "В долг", description: "Отметка о счетах с отсрочкой оплаты", visible: true, align: "center", widthClass: "w-24" },
  { key: "suppliers", label: "Поставщики", description: "Контрагенты по счетам заказа", visible: false, align: "left", widthClass: "w-48" },
  { key: "b24Stage", label: "Стадия CRM", description: "Стадия сделки в Битрикс24", visible: false, align: "left", widthClass: "w-40" },
  { key: "bazisFile", label: "Спецификация (XLSM)", description: "Прикреплённый файл Базис Мебельщик", visible: true, align: "left", widthClass: "w-36" },
  { key: "updatedAt", label: "Обновлён", description: "Дата последнего изменения задачи", visible: false, align: "left", widthClass: "w-28" },
  { key: "completedAt", label: "Завершён", description: "Дата завершения задачи закупки", visible: false, align: "left", widthClass: "w-28" }
];

export const DEFAULT_MATERIAL_COLUMNS: ColumnConfigItem<MaterialColumnKey>[] = [
  { key: "rowNum", label: "№", description: "Порядковый номер строки", visible: true, align: "center", widthClass: "w-12" },
  { key: "name", label: "Номенклатура / Позиция", description: "Наименование материала или категории", visible: true, locked: true, align: "left", widthClass: "min-w-[240px]" },
  { key: "article", label: "Артикул", description: "Артикул или код позиции", visible: true, align: "left", widthClass: "w-28" },
  { key: "category", label: "Категория", description: "Категория снабжения", visible: true, align: "left", widthClass: "w-40" },
  { key: "qty", label: "Количество", description: "Требуемое количество по заказу", visible: true, align: "right", widthClass: "w-24" },
  { key: "unit", label: "Ед.", description: "Единица измерения", visible: true, align: "center", widthClass: "w-16" },
  { key: "warehouseAvailable", label: "Можно использовать", description: "Свободный остаток на складе", visible: true, align: "right", widthClass: "w-32" },
  { key: "provisionedQty", label: "Обеспечено (всего)", description: "Закрыто заказом, складом или приходом", visible: true, align: "right", widthClass: "w-32" },
  { key: "orderedQty", label: "Заказано (в пути)", description: "Заказано у поставщика, ожидается", visible: true, align: "right", widthClass: "w-28" },
  { key: "receivedQty", label: "Поступило", description: "Фактически принято на склад", visible: true, align: "right", widthClass: "w-28" },
  { key: "deficitQty", label: "К заказу", description: "Необеспеченный остаток потребности", visible: true, align: "right", widthClass: "w-24" },
  { key: "status", label: "Статус", description: "Текущий этап обеспечения", visible: true, align: "left", widthClass: "w-36" },
  { key: "supplierInvoice", label: "Поставщик / Счёт", description: "Поставщик и номер счёта", visible: true, align: "left", widthClass: "w-44" },
  { key: "arrivalDate", label: "Дата прихода", description: "Ожидаемая или фактическая дата поступления", visible: false, align: "left", widthClass: "w-28" },
  { key: "amount", label: "Сумма, ₽", description: "План или факт затрат по строке", visible: true, align: "right", widthClass: "w-32" }
];

export function mergeColumnConfigs<T extends string>(
  defaults: ColumnConfigItem<T>[],
  saved?: Array<Partial<ColumnConfigItem<T>>> | null
): ColumnConfigItem<T>[] {
  if (!Array.isArray(saved) || saved.length === 0) {
    return defaults.map((d) => ({ ...d }));
  }
  const byKey = new Map(defaults.map((d) => [d.key, d]));
  const result: ColumnConfigItem<T>[] = [];
  const seen = new Set<string>();

  for (const item of saved) {
    if (!item?.key || seen.has(item.key)) continue;
    const def = byKey.get(item.key as T);
    if (!def) continue;
    seen.add(def.key);
    result.push({
      ...def,
      visible: def.locked ? true : item.visible !== undefined ? Boolean(item.visible) : def.visible
    });
  }

  for (const def of defaults) {
    if (!seen.has(def.key)) {
      result.push({ ...def });
    }
  }
  return result;
}

export function isStageClosedHelper(stageId?: string): boolean {
  if (!stageId) return false;
  const sid = String(stageId).trim().toUpperCase();
  return (
    sid === "WON" ||
    sid === "LOSE" ||
    sid === "APOLOGY" ||
    sid.endsWith(":WON") ||
    sid.endsWith(":LOSE") ||
    sid.endsWith(":APOLOGY") ||
    sid.includes(":LOSE") ||
    sid.includes(":APOLOGY")
  );
}

export function isSameStageHelper(st1?: string, st2?: string, catId?: string): boolean {
  if (!st1 || !st2) return false;
  const s1 = String(st1).trim().toUpperCase();
  const s2 = String(st2).trim().toUpperCase();
  if (s1 === s2) return true;
  const cId = String(catId || "0").trim();
  if (cId !== "0" && (`C${cId}:${s1}` === s2 || s1 === `C${cId}:${s2}`)) return true;
  const stripPrefix = (s: string) => {
    const idx = s.indexOf(":");
    return idx !== -1 ? s.slice(idx + 1) : s;
  };
  return stripPrefix(s1) === stripPrefix(s2);
}

export interface OrderProcurementMetrics {
  categoriesInProject: number;
  categoriesPurchased: number;
  categoriesReceived: number;
  bazisTotalCount: number;
  bazisProvisionedCount: number;
  bazisReceivedCount: number;
  warehouseMatchedCount: number;
  provisionPercent: number;
  receivedPercent: number;
  totalBudget: number;
  totalActual: number;
  hasDebt: boolean;
  hasArrivalProblem: boolean;
  unreadProblemCount: number;
  supplierIds: string[];
  isCompleted: boolean;
  completionReason: string;
}

export function matchWarehouseItem(
  itemName: string,
  article: string | undefined,
  warehouseItems: any[]
): any | null {
  if (!Array.isArray(warehouseItems) || warehouseItems.length === 0) return null;
  const artLower = String(article || "").trim().toLowerCase();
  const nameLower = String(itemName || "").trim().toLowerCase();
  if (!artLower && !nameLower) return null;

  return (
    warehouseItems.find((w) => {
      const wArt = String(w.article || w.sku || "").trim().toLowerCase();
      const wName = String(w.name || w.materialName || "").trim().toLowerCase();
      if (artLower && wArt && wArt === artLower) return true;
      if (nameLower && wName && (wName === nameLower || wName.includes(nameLower) || nameLower.includes(wName))) {
        return true;
      }
      return false;
    }) || null
  );
}

export function getWarehouseFreeQty(warehouseItem: any): number {
  if (!warehouseItem) return 0;
  if (typeof warehouseItem.availableQty === "number") return Math.max(0, warehouseItem.availableQty);
  const stock = Number(warehouseItem.quantity ?? warehouseItem.stock ?? warehouseItem.freeQty ?? 0);
  const reserved = Number(warehouseItem.reserved ?? warehouseItem.reservedQty ?? 0);
  return Math.max(0, stock - reserved);
}

export function computeOrderProcurementMetrics(
  order: any,
  categoriesList: string[],
  warehouseItems: any[] = [],
  b24Config?: { procurementFinalStageId?: string; procurementCategoryId?: string }
): OrderProcurementMetrics {
  const status = order?.procurementStatus || {};
  const activeCategoryNames = Array.from(
    new Set([...categoriesList, ...Object.keys(status || {})])
  );

  let totalBudget = 0;
  let totalActual = 0;
  let categoriesInProject = 0;
  let categoriesPurchased = 0;
  let categoriesReceived = 0;
  let hasDebt = false;
  let hasArrivalProblem = false;
  let unreadProblemCount = 0;
  const supplierSet = new Set<string>();

  activeCategoryNames.forEach((cat) => {
    const catData = status[cat];
    if (!catData) return;
    const budget = Number(catData.amount) || 0;
    const items = Array.isArray(catData.items) ? catData.items : [];
    const actualAmount = items.reduce((sum: number, i: any) => sum + (Number(i.actualAmount) || 0), 0);
    const realItems = items.filter(
      (i: any) => i.status !== "Нет в проекте" && i.status !== "Не требуется"
    );

    items.forEach((i: any) => {
      if (i.supplierId) supplierSet.add(String(i.supplierId));
      if (i.status === "Заказано" && i.isCredit) hasDebt = true;
      const isShort = i.status === "Поступило" && Number(i.qty || 0) > 0 && Number(i.receivedQty || 0) < Number(i.qty || 0);
      if (i.hasProblem || isShort) {
        hasArrivalProblem = true;
        if (!i.warehouseCommentRead) unreadProblemCount++;
      }
    });

    const isNotInProject =
      catData.status === "Нет в проекте" ||
      catData.status === "Не требуется" ||
      (items.length > 0 && realItems.length === 0) ||
      (budget === 0 && actualAmount === 0 && realItems.length === 0);

    const isReceived =
      !isNotInProject &&
      ((realItems.length > 0 &&
        realItems.every((i: any) => i.status === "Поступило")) ||
        (realItems.length === 0 && catData.status === "Поступило" && budget > 0));

    const isPurchased =
      !isNotInProject &&
      (isReceived ||
        realItems.some((i: any) => i.status === "Заказано" || i.status === "Поступило") ||
        catData.status === "Заказано");

    if (!isNotInProject && (budget > 0 || realItems.length > 0)) {
      categoriesInProject++;
      if (isReceived) {
        categoriesPurchased++;
        categoriesReceived++;
      } else if (isPurchased) {
        categoriesPurchased++;
      }
    }

    totalBudget += budget;
    totalActual += actualAmount;
  });

  // Bazis items telemetry if present
  const bazisItems: any[] = Array.isArray(order?.bazisData?.items) ? order.bazisData.items : [];
  const activeBazisItems = bazisItems.filter((b) => b.procurementStatus !== "Нет в проекте");
  let bazisProvisionedCount = 0;
  let bazisReceivedCount = 0;
  let warehouseMatchedCount = 0;

  activeBazisItems.forEach((b) => {
    const qty = Number(b.quantity) || 0;
    const wMatch = matchWarehouseItem(b.name, b.article, warehouseItems);
    const freeQty = getWarehouseFreeQty(wMatch);
    if (freeQty > 0) warehouseMatchedCount++;

    const st = b.procurementStatus || "Не заказано";
    const receivedQty = Number(b.receivedQty ?? (st === "Поступило" ? qty : 0));
    const orderedQty = Number(b.orderedQty ?? (st === "Заказано" ? qty : 0));
    const reservedQty = Number(b.reservedQty ?? Math.min(qty, freeQty));

    if (st === "Поступило" || (qty > 0 && receivedQty >= qty)) {
      bazisReceivedCount++;
      bazisProvisionedCount++;
    } else if (st === "Заказано" || orderedQty + receivedQty + reservedQty >= qty) {
      bazisProvisionedCount++;
    }
  });

  const bazisTotalCount = activeBazisItems.length;

  let provisionPercent = 0;
  let receivedPercent = 0;

  if (bazisTotalCount > 0 && categoriesInProject === 0) {
    provisionPercent = Math.round((bazisProvisionedCount / bazisTotalCount) * 100);
    receivedPercent = Math.round((bazisReceivedCount / bazisTotalCount) * 100);
  } else if (categoriesInProject > 0) {
    provisionPercent = Math.round((categoriesPurchased / categoriesInProject) * 100);
    receivedPercent = Math.round((categoriesReceived / categoriesInProject) * 100);
  }

  const dealStage = String(order?.b24DealStageId || order?.b24StageId || order?.stageId || "").trim();
  const catId = b24Config?.procurementCategoryId || "0";
  const finalStageId = b24Config?.procurementFinalStageId;

  const allCategoriesReceived = categoriesInProject > 0 && categoriesReceived === categoriesInProject;
  const allBazisReceived = bazisTotalCount > 0 && bazisReceivedCount === bazisTotalCount && categoriesInProject === 0;
  const movedOutInB24 =
    Boolean(order?.b24Closed === true || order?.b24Closed === "Y" || order?.closed === true || order?.isProcurementInactive === true) ||
    Boolean(dealStage && isStageClosedHelper(dealStage)) ||
    Boolean(finalStageId && dealStage && isSameStageHelper(dealStage, finalStageId, catId));

  let isCompleted = false;
  let completionReason = "";
  if (order?.procurementCompletedManually === true) {
    isCompleted = true;
    completionReason = "Завершено вручную";
  } else if (order?.procurementCompletedManually === false) {
    isCompleted = false;
  } else if (allCategoriesReceived || allBazisReceived) {
    isCompleted = true;
    completionReason = "100% материалов поступило";
  } else if (movedOutInB24) {
    isCompleted = true;
    completionReason = "Завершено / закрыто в CRM";
  }

  return {
    categoriesInProject,
    categoriesPurchased,
    categoriesReceived,
    bazisTotalCount,
    bazisProvisionedCount,
    bazisReceivedCount,
    warehouseMatchedCount,
    provisionPercent,
    receivedPercent,
    totalBudget,
    totalActual,
    hasDebt,
    hasArrivalProblem,
    unreadProblemCount,
    supplierIds: Array.from(supplierSet),
    isCompleted,
    completionReason
  };
}

export interface FacadeLeadTimeEntry {
  typeName: string;
  categoryName?: string;
  ourProductionDays: number;
  clientProductionDays?: number;
}

export interface FacadeDeadlineAnalysis {
  hasCustomFacadesNeed: boolean;
  isOrderedOrReceived: boolean;
  hasConfiguredLeadTime: boolean;
  matchedTypeName: string;
  ourProductionDays: number;
  clientProductionDays?: number;
  daysUntilReady: number | null;
  daysLeftToOrder: number | null;
  latestOrderDate: string | null;
  severity: "critical" | "warning" | "ok" | "ordered" | "unconfigured" | "none";
  shortLabel: string;
  detailMessage: string;
}

export function extractFacadeLeadTimes(productionConfig: any): FacadeLeadTimeEntry[] {
  if (!productionConfig || typeof productionConfig !== "object") return [];
  const entries: FacadeLeadTimeEntry[] = [];

  const collectFromSettings = (settings: any, fallbackName: string) => {
    if (!settings || typeof settings !== "object") return;
    const typeName = String(settings.displayName || fallbackName || "").trim();
    const baseOur = Number(settings.ourProductionDays) || 0;
    const baseClient = Number(settings.clientProductionDays) || 0;

    if (baseOur > 0) {
      entries.push({
        typeName,
        ourProductionDays: baseOur,
        clientProductionDays: baseClient > 0 ? baseClient : undefined,
      });
    }

    if (Array.isArray(settings.categories)) {
      settings.categories.forEach((cat: any) => {
        const catOur = Number(cat?.ourProductionDays) || 0;
        const catClient = Number(cat?.clientProductionDays) || 0;
        if (catOur > 0) {
          entries.push({
            typeName,
            categoryName: String(cat?.name || "").trim() || undefined,
            ourProductionDays: catOur,
            clientProductionDays: catClient > 0 ? catClient : baseClient > 0 ? baseClient : undefined,
          });
        }
      });
    }
  };

  collectFromSettings(productionConfig.facadeSettings, "Пленка");
  collectFromSettings(productionConfig.enamelSettings, "Эмаль");
  if (Array.isArray(productionConfig.extraFacadeTypes)) {
    productionConfig.extraFacadeTypes.forEach((extra: any) => {
      collectFromSettings(extra?.settings, extra?.displayName || extra?.name || "Заказные фасады");
    });
  }

  return entries;
}

const formatRuDateShort = (d: Date): string =>
  d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });

const normalizeRuText = (s: string): string =>
  String(s || "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .trim();

export function analyzeCustomFacadeDeadline(
  order: any,
  facadeLeadTimes: FacadeLeadTimeEntry[] = []
): FacadeDeadlineAnalysis {
  const empty: FacadeDeadlineAnalysis = {
    hasCustomFacadesNeed: false,
    isOrderedOrReceived: false,
    hasConfiguredLeadTime: facadeLeadTimes.length > 0,
    matchedTypeName: "",
    ourProductionDays: 0,
    daysUntilReady: null,
    daysLeftToOrder: null,
    latestOrderDate: null,
    severity: "none",
    shortLabel: "",
    detailMessage: "",
  };

  if (!order) return empty;

  const statusMap = order.procurementStatus || {};
  const facadeCatKey = Object.keys(statusMap).find(
    (k) => normalizeRuText(k) === normalizeRuText("Фасады заказные")
  );
  const catData = facadeCatKey ? statusMap[facadeCatKey] : null;

  const items: any[] = Array.isArray(catData?.items) ? catData.items : [];
  const realItems = items.filter(
    (i: any) => i.status !== "Нет в проекте" && i.status !== "Не требуется"
  );
  const budget = Number(catData?.amount) || 0;
  const actualAmount = items.reduce((sum: number, i: any) => sum + (Number(i.actualAmount) || 0), 0);

  // Also check Bazis specification items under "Фасады заказные"
  const bazisFacadeItems: any[] = Array.isArray(order?.bazisData?.items)
    ? order.bazisData.items.filter(
        (b: any) =>
          b.procurementStatus !== "Нет в проекте" &&
          b.procurementStatus !== "Не требуется" &&
          normalizeRuText(b.category || b.procurementCategory || "") === normalizeRuText("Фасады заказные")
      )
    : [];

  const isCatNotInProject =
    !catData ||
    catData.status === "Нет в проекте" ||
    catData.status === "Не требуется" ||
    (items.length > 0 && realItems.length === 0) ||
    (budget === 0 && actualAmount === 0 && realItems.length === 0);

  const hasCustomFacadesNeed = !isCatNotInProject || bazisFacadeItems.length > 0;
  if (!hasCustomFacadesNeed) return empty;

  // Determine whether all custom facades are already ordered or received
  const catOrderedOrReceived =
    !isCatNotInProject &&
    ((realItems.length > 0 &&
      realItems.every((i: any) => i.status === "Заказано" || i.status === "Поступило")) ||
      (realItems.length === 0 &&
        (catData?.status === "Заказано" || catData?.status === "Поступило")));

  const bazisOrderedOrReceived =
    bazisFacadeItems.length === 0 ||
    bazisFacadeItems.every(
      (b: any) => b.procurementStatus === "Заказано" || b.procurementStatus === "Поступило"
    );

  const isOrderedOrReceived =
    (!isCatNotInProject ? catOrderedOrReceived : true) && bazisOrderedOrReceived;

  if (isOrderedOrReceived) {
    return {
      ...empty,
      hasCustomFacadesNeed: true,
      isOrderedOrReceived: true,
      severity: "ordered",
      shortLabel: "Фасады заказаны",
      detailMessage: "Заказные фасады уже заказаны или поступили на склад.",
    };
  }

  // If no lead times configured in Price List yet
  if (!facadeLeadTimes || facadeLeadTimes.length === 0) {
    return {
      ...empty,
      hasCustomFacadesNeed: true,
      hasConfiguredLeadTime: false,
      severity: "unconfigured",
      shortLabel: "Срок фасадов не задан",
      detailMessage:
        "Укажите «Срок пр-ва (для нас)» в Прайс-листе → «Фасады заказные», чтобы система предупреждала о крайнем сроке заказа фасадов.",
    };
  }

  // Try to match the facade type/category mentioned in order metadata/items
  const orderTextCorpus = normalizeRuText(
    [
      order.name,
      order.procurementNotes,
      catData?.comment,
      ...realItems.map((i: any) => `${i.name || ""} ${i.comment || ""} ${i.supplierName || ""}`),
      ...bazisFacadeItems.map((b: any) => `${b.name || ""} ${b.material || ""}`),
    ]
      .filter(Boolean)
      .join(" ")
  );

  // Prefer most specific match (type + category), then type match, then conservative maximum lead time
  let matched: FacadeLeadTimeEntry | undefined = facadeLeadTimes.find(
    (entry) =>
      entry.categoryName &&
      orderTextCorpus.includes(normalizeRuText(entry.typeName)) &&
      orderTextCorpus.includes(normalizeRuText(entry.categoryName))
  );

  if (!matched) {
    const typeMatches = facadeLeadTimes.filter(
      (entry) =>
        entry.typeName &&
        normalizeRuText(entry.typeName).length >= 3 &&
        orderTextCorpus.includes(normalizeRuText(entry.typeName))
    );
    if (typeMatches.length > 0) {
      matched = typeMatches.reduce((best, cur) =>
        cur.ourProductionDays > best.ourProductionDays ? cur : best
      );
    }
  }

  let matchedTypeName = "";
  if (matched) {
    matchedTypeName = matched.categoryName
      ? `${matched.typeName} (${matched.categoryName})`
      : matched.typeName;
  } else {
    matched = facadeLeadTimes.reduce((best, cur) =>
      cur.ourProductionDays > best.ourProductionDays ? cur : best
    );
    matchedTypeName =
      facadeLeadTimes.length > 1
        ? `макс. срок: ${matched.typeName}`
        : matched.typeName;
  }

  const ourProductionDays = matched.ourProductionDays;
  const clientProductionDays = matched.clientProductionDays;

  if (!order.readyDate) {
    return {
      ...empty,
      hasCustomFacadesNeed: true,
      hasConfiguredLeadTime: true,
      matchedTypeName,
      ourProductionDays,
      clientProductionDays,
      severity: "ok",
      shortLabel: `Пр-во фасадов: ${ourProductionDays} дн.`,
      detailMessage: `Укажите дату готовности заказа, чтобы рассчитать крайний срок заказа фасадов (срок производства: ${ourProductionDays} дн.).`,
    };
  }

  const readyDateObj = new Date(order.readyDate);
  if (Number.isNaN(readyDateObj.getTime())) {
    return {
      ...empty,
      hasCustomFacadesNeed: true,
      hasConfiguredLeadTime: true,
      matchedTypeName,
      ourProductionDays,
      clientProductionDays,
      severity: "none",
    };
  }

  readyDateObj.setHours(0, 0, 0, 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const dayMs = 1000 * 3600 * 24;
  const daysUntilReady = Math.round((readyDateObj.getTime() - today.getTime()) / dayMs);
  const daysLeftToOrder = daysUntilReady - ourProductionDays;

  const latestDateObj = new Date(readyDateObj.getTime() - ourProductionDays * dayMs);
  const latestOrderDate = formatRuDateShort(latestDateObj);

  if (daysLeftToOrder < 0) {
    const overdueDays = Math.abs(daysLeftToOrder);
    return {
      hasCustomFacadesNeed: true,
      isOrderedOrReceived: false,
      hasConfiguredLeadTime: true,
      matchedTypeName,
      ourProductionDays,
      clientProductionDays,
      daysUntilReady,
      daysLeftToOrder,
      latestOrderDate,
      severity: "critical",
      shortLabel: `Фасады: опоздание ${overdueDays} дн.!`,
      detailMessage: `Срок изготовления фасадов (${matchedTypeName}: ${ourProductionDays} дн.) уже превышает остаток до готовности заказа (${daysUntilReady} дн.). Крайний срок запуска был ${latestOrderDate} — фасады не успеют приехать к сдаче!`,
    };
  }

  if (daysLeftToOrder === 0) {
    return {
      hasCustomFacadesNeed: true,
      isOrderedOrReceived: false,
      hasConfiguredLeadTime: true,
      matchedTypeName,
      ourProductionDays,
      clientProductionDays,
      daysUntilReady,
      daysLeftToOrder,
      latestOrderDate,
      severity: "critical",
      shortLabel: "Заказать фасады СЕГОДНЯ!",
      detailMessage: `Сегодня крайний день (${latestOrderDate}) для заказа фасадов (${matchedTypeName}, срок пр-ва ${ourProductionDays} дн.), иначе они не успеют приехать к дате готовности заказа.`,
    };
  }

  if (daysLeftToOrder <= 3) {
    return {
      hasCustomFacadesNeed: true,
      isOrderedOrReceived: false,
      hasConfiguredLeadTime: true,
      matchedTypeName,
      ourProductionDays,
      clientProductionDays,
      daysUntilReady,
      daysLeftToOrder,
      latestOrderDate,
      severity: "critical",
      shortLabel: `Заказать фасады за ${daysLeftToOrder} дн.!`,
      detailMessage: `Осталось всего ${daysLeftToOrder} дн. (до ${latestOrderDate}), чтобы заказать фасады (${matchedTypeName}, пр-во ${ourProductionDays} дн.) и успеть к дате готовности заказа.`,
    };
  }

  if (daysLeftToOrder <= 7) {
    return {
      hasCustomFacadesNeed: true,
      isOrderedOrReceived: false,
      hasConfiguredLeadTime: true,
      matchedTypeName,
      ourProductionDays,
      clientProductionDays,
      daysUntilReady,
      daysLeftToOrder,
      latestOrderDate,
      severity: "warning",
      shortLabel: `Фасады: заказать за ${daysLeftToOrder} дн.`,
      detailMessage: `Чтобы фасады (${matchedTypeName}, пр-во ${ourProductionDays} дн.) успели приехать на склад к готовности заказа, их нужно заказать не позднее ${latestOrderDate} (осталось ${daysLeftToOrder} дн.).`,
    };
  }

  return {
    hasCustomFacadesNeed: true,
    isOrderedOrReceived: false,
    hasConfiguredLeadTime: true,
    matchedTypeName,
    ourProductionDays,
    clientProductionDays,
    daysUntilReady,
    daysLeftToOrder,
    latestOrderDate,
    severity: "ok",
    shortLabel: `Фасады: запас ${daysLeftToOrder} дн.`,
    detailMessage: `Заказные фасады (${matchedTypeName}, пр-во ${ourProductionDays} дн.) нужно заказать не позднее ${latestOrderDate} (осталось ${daysLeftToOrder} дн.).`,
  };
}

interface ProcurementTableConfigModalProps<T extends string> {
  title: string;
  subtitle: string;
  columns: ColumnConfigItem<T>[];
  defaultColumns: ColumnConfigItem<T>[];
  onSave: (nextColumns: ColumnConfigItem<T>[]) => void;
  onClose: () => void;
}

export function ProcurementTableConfigModal<T extends string>({
  title,
  subtitle,
  columns,
  defaultColumns,
  onSave,
  onClose
}: ProcurementTableConfigModalProps<T>) {
  const [draft, setDraft] = useState<ColumnConfigItem<T>[]>(() =>
    columns.map((c) => ({ ...c }))
  );

  useEffect(() => {
    setDraft(columns.map((c) => ({ ...c })));
  }, [columns]);

  const toggleCol = (key: T) => {
    setDraft((prev) =>
      prev.map((c) => {
        if (c.key !== key || c.locked) return c;
        return { ...c, visible: !c.visible };
      })
    );
  };

  const moveCol = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= draft.length) return;
    setDraft((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next;
    });
  };

  const visibleCount = draft.filter((c) => c.visible).length;

  return (
    <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xs">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl max-h-[85vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Columns3 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 truncate">{title}</h3>
              <p className="text-xs text-slate-500 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-5 py-2.5 bg-amber-50/70 border-b border-amber-200/70 flex items-center justify-between text-xs text-amber-900">
          <span>Отметьте нужные столбцы и настройте их порядок отображения</span>
          <span className="font-mono font-semibold tabular-nums">
            Показано: {visibleCount} из {draft.length}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {draft.map((col, idx) => (
            <div
              key={col.key}
              className={cn(
                "px-5 py-2.5 flex items-center justify-between gap-3 transition-colors",
                col.visible ? "bg-white" : "bg-slate-50/60 opacity-75"
              )}
            >
              <label className="flex items-start gap-3 flex-1 min-w-0 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={col.visible}
                  disabled={col.locked}
                  onChange={() => toggleCol(col.key)}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-50"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 flex items-center gap-2">
                    <span>{col.label}</span>
                    {col.locked && (
                      <span className="text-[10px] font-medium text-slate-400">
                        (обязательный)
                      </span>
                    )}
                  </div>
                  {col.description && (
                    <div className="text-[11px] text-slate-500 truncate">
                      {col.description}
                    </div>
                  )}
                </div>
              </label>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => moveCol(idx, -1)}
                  disabled={idx === 0}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                  title="Переместить левее / выше"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => moveCol(idx, 1)}
                  disabled={idx === draft.length - 1}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                  title="Переместить правее / ниже"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setDraft(defaultColumns.map((c) => ({ ...c })))}
            className="px-3 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Стандартная форма</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(draft);
                onClose();
              }}
              className="px-4 py-2 rounded-lg bg-amber-400 hover:bg-amber-500 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Применить</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
