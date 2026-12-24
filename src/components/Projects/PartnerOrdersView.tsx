import React, { useEffect, useState } from "react";
// Custom mock DB setup acting over REST API
const db = {};
function collection(db: any, ...pathParts: string[]) {
  return { path: pathParts.join('/') };
}
function doc(db: any, ...pathParts: string[]) {
  return { path: pathParts.join('/') };
}
function quickPayloadSig(str: string): string {
  const len = str.length;
  if (len === 0) return "0";
  let h = 0x811c9dc5;
  const step = Math.max(1, Math.floor(len / 512));
  for (let i = 0; i < len; i += step) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${len}:${(h >>> 0).toString(16)}`;
}
async function setDoc(docRef: any, data: any, options?: any) {
  await fetch(`/api/db/doc/${docRef.path}`, {
    method: options?.merge ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, merge: Boolean(options?.merge) })
  });
}
async function updateDoc(docRef: any, data: any, options?: any) {
  await fetch(`/api/db/doc/${docRef.path}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ data, merge: options?.merge })
  });
}
function writeBatch(db: any) {
  const operations: any[] = [];
  return {
    set: (ref: any, data: any) => operations.push({ type: 'set', ref, data }),
    update: (ref: any, data: any, options?: any) => operations.push({ type: 'update', ref, data, options }),
    delete: (ref: any) => operations.push({ type: 'delete', ref }),
    commit: async () => {
      await Promise.all(operations.map(async (op) => {
        if (op.type === 'set') await setDoc(op.ref, op.data, op.options);
        if (op.type === 'update') await updateDoc(op.ref, op.data, op.options);
      }));
    }
  };
}
function onSnapshot(ref: any, callback: (snap: any) => void, onError?: (err: any) => void) {
  const isCol = ref.path.split('/').length % 2 !== 0;
  let lastSig: string | null = null;
  let disposed = false;
  const fetchData = async () => {
    if (disposed || document.hidden) return;
    try {
      const url = isCol ? `/api/db/col/${ref.path}` : `/api/db/doc/${ref.path}`;
      const res = await fetch(url);
      if (res.ok && !disposed) {
        const text = await res.text();
        const sig = quickPayloadSig(text);
        if (sig === lastSig) return;
        lastSig = sig;
        const data = JSON.parse(text);
        if (isCol) {
          callback({
            docs: data.map((d: any) => ({
              id: d.id,
              data: () => d.data,
              exists: () => true
            })),
            size: data.length
          });
        } else {
          callback({
            id: ref.path.split('/').pop(),
            data: () => data,
            exists: () => true
          });
        }
      } else if (!disposed) {
        if (onError) onError(new Error("Failed to fetch"));
      }
    } catch (e) {
      console.error("Snapshot error:", e);
      if (onError) onError(e);
    }
  };
  
  fetchData();
  
  const interval = setInterval(fetchData, 45000);
  
  const handleSync = (ev: Event) => {
    const detailPath: string | null | undefined = (ev as CustomEvent)?.detail?.path;
    if (detailPath && detailPath !== ref.path && !detailPath.startsWith(`${ref.path}/`) && !ref.path.startsWith(`${detailPath}/`)) {
      return;
    }
    fetchData();
  };
  if (typeof window !== "undefined") {
    window.addEventListener("meb_sync_completed", handleSync);
  }

  return () => {
    disposed = true;
    clearInterval(interval);
    if (typeof window !== "undefined") {
      window.removeEventListener("meb_sync_completed", handleSync);
    }
  };
}
function query(ref: any, ...constraints: any[]) { return ref; }
function orderBy(field: string, dir: string) { return {}; }
import {
  FolderOpen,
  Calendar,
  Layers,
  FileText,
  Clock,
  CheckCircle2,
  AlertTriangle,
  Info,
  Loader2,
  Building2,
  Package,
  Eye,
  ChevronDown,
  ChevronUp,
  Link,
  ExternalLink,
  MessageSquare,
  Calculator
} from "lucide-react";
import { cn } from "../../lib/utils";
import { DealAnalysisModal, getManufacturerCoeffForRow } from "./DealAnalysisModal";
import { createBitrix24DealForPartnerOrder, syncDealProductRows, updateBitrixLeftMenuCounter } from "../../services/bitrix24";
import { B2BOrderChatModal } from "../Bitrix24";

interface PartnerOrdersViewProps {
  companyId: string;
  allCompanies?: any[];
  showAlert: (title: string, msg: string) => void;
  showConfirm: (title: string, msg: string, onConfirm: () => void) => void;
  onLoadProject?: (project: any) => void;
  onOpenSpecification?: (project: any) => void;
}

export const PartnerOrdersView = ({
  companyId,
  allCompanies = [],
  showAlert,
  showConfirm,
  onLoadProject,
  onOpenSpecification
}: PartnerOrdersViewProps) => {
  const [sets, setSets] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [mCoeffs, setMCoeffs] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeFilter, setActiveFilter] = useState<"all" | "pending" | "accepted">("all");
  const [selectedSetForAnalysis, setSelectedSetForAnalysis] = useState<any | null>(null);
  const [selectedOrderForChat, setSelectedOrderForChat] = useState<any | null>(null);
  const [expandedSetIds, setExpandedSetIds] = useState<Set<string>>(new Set());

  const resolvePartnerSalonName = (record: any): string => {
    const rawName = String(
      record?.originalSalonName ||
      record?.salonName ||
      record?.sourceCompanyName ||
      record?.data?.originalSalonName ||
      ""
    ).trim();
    const isGeneric =
      !rawName ||
      rawName === "Салон-партнер" ||
      rawName === "Салон" ||
      rawName === "Партнер";
    const salonId = String(
      record?.originalSalonId ||
      record?.sourceCompanyId ||
      record?.data?.originalSalonId ||
      ""
    ).trim();
    if (isGeneric && salonId) {
      const comp = allCompanies.find((c: any) => String(c.id) === salonId);
      if (comp?.name) return String(comp.name);
    }
    return rawName || "Салон-партнер";
  };

  useEffect(() => {
    if (!companyId) return;
    let isCancelled = false;
    fetch(`/api/db/doc/companies/${companyId}/settings/production`)
      .then(res => (res.ok ? res.json() : null))
      .then(docData => {
        if (!isCancelled && docData) {
          setMCoeffs(docData?.data || docData);
        }
      })
      .catch(() => {});
    return () => {
      isCancelled = true;
    };
  }, [companyId]);

  useEffect(() => {
    if (!companyId) return;

    setIsLoading(true);

    let partnerSetsList: any[] = [];
    let mainSetsList: any[] = [];
    let partnerProjsList: any[] = [];
    let mainProjsList: any[] = [];

    const rebuildState = () => {
      const projsMap = new Map<string, any>();
      partnerProjsList.forEach(p => {
        if (String(p.id || "").startsWith("b24_deal_")) return;
        if (p.originalSalonId && p.originalSalonId === companyId) return;
        projsMap.set(p.id, p);
      });
      mainProjsList.forEach(p => {
        if (String(p.id || "").startsWith("b24_deal_")) return;
        const isGenuinePartner = (p.isPartnerOrder || (p.originalSalonId && p.originalSalonId !== companyId) || (p.sourceCompanyId && p.sourceCompanyId !== companyId)) && p.originalSalonId !== companyId;
        if (isGenuinePartner) {
          if (!projsMap.has(p.id)) {
            projsMap.set(p.id, p);
          } else {
            projsMap.set(p.id, { ...p, ...projsMap.get(p.id) });
          }
        }
      });
      const allPartnerProjs = Array.from(projsMap.values());
      setProjects(allPartnerProjs);

      const setsMap = new Map<string, any>();
      partnerSetsList.forEach(s => {
        if (s.originalSalonId && s.originalSalonId === companyId) return;
        if (!s.name && (!Array.isArray(s.projectIds) || s.projectIds.length === 0)) return;
        setsMap.set(s.id, s);
      });
      mainSetsList.forEach(s => {
        const isGenuinePartner = (s.isPartnerOrder || (s.originalSalonId && s.originalSalonId !== companyId) || (s.sourceCompanyId && s.sourceCompanyId !== companyId)) && s.originalSalonId !== companyId;
        if (isGenuinePartner) {
          if (!s.name && (!Array.isArray(s.projectIds) || s.projectIds.length === 0)) return;
          if (!setsMap.has(s.id)) {
            setsMap.set(s.id, s);
          } else {
            setsMap.set(s.id, { ...s, ...setsMap.get(s.id) });
          }
        }
      });

      // Synthesize virtual set records for any standalone partner_projects that don't match an existing set
      allPartnerProjs.forEach(p => {
        const matchedExistingSet = Array.from(setsMap.values()).find(s =>
          p.setId === s.id ||
          p.data?.setId === s.id ||
          s.projectIds?.includes(p.id) ||
          s.id === p.id ||
          s.id === `set_${p.id}` ||
          s.sourceSetId === p.id
        );
        if (!matchedExistingSet) {
          const synthSetId = p.setId || p.data?.setId || `set_${p.id}`;
          setsMap.set(synthSetId, {
            id: synthSetId,
            sourceSetId: p.id,
            name: p.name || `Заказ #${String(p.id).slice(0, 6)}`,
            contractNumber: p.contractNumber || p.data?.contractNumber || String(p.id).slice(0, 6),
            contractDate: p.contractDate || p.data?.contractDate || p.createdAt,
            readyDate: p.readyDate || p.data?.readyDate || null,
            leadTimeDays: p.leadTimeDays || p.data?.leadTimeDays || null,
            projectIds: [p.id],
            status: p.status === "production_transferred" ? "pending" : (p.status || "pending"),
            originalSalonId: p.originalSalonId || p.sourceCompanyId,
            originalSalonName: p.originalSalonName || p.companyName || "Салон-партнер",
            targetManufacturerId: companyId,
            isPartnerOrder: true,
            createdAt: p.createdAt || new Date().toISOString(),
            totalPrice: p.totalPrice || 0,
          });
        }
      });

      const combined = Array.from(setsMap.values()).sort((a, b) => {
        const tA = new Date(a.createdAt || 0).getTime() || 0;
        const tB = new Date(b.createdAt || 0).getTime() || 0;
        return tB - tA;
      });
      setSets(combined);
      setIsLoading(false);

      const unreadCount = combined.filter((s: any) => !s.status || s.status === 'pending' || s.status === 'new' || s.status === 'draft').length;
      updateBitrixLeftMenuCounter(unreadCount);
    };

    const qPartnerSets = query(
      collection(db, "companies", companyId, "partner_sets"),
      orderBy("createdAt", "desc")
    );
    const qMainSets = query(
      collection(db, "companies", companyId, "sets"),
      orderBy("createdAt", "desc")
    );
    const qPartnerProjs = query(
      collection(db, "companies", companyId, "partner_projects"),
      orderBy("createdAt", "desc")
    );
    const qMainProjs = query(
      collection(db, "companies", companyId, "projects"),
      orderBy("createdAt", "desc")
    );

    const unsub1 = onSnapshot(qPartnerSets, (snap) => {
      partnerSetsList = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      rebuildState();
    }, () => setIsLoading(false));

    const unsub2 = onSnapshot(qMainSets, (snap) => {
      mainSetsList = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      rebuildState();
    }, () => setIsLoading(false));

    const unsub3 = onSnapshot(qPartnerProjs, (snap) => {
      partnerProjsList = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      rebuildState();
    });

    const unsub4 = onSnapshot(qMainProjs, (snap) => {
      mainProjsList = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      rebuildState();
    });

    return () => {
      unsub1();
      unsub2();
      unsub3();
      unsub4();
    };
  }, [companyId]);

  const getSubProjectsForSet = (setRecord: any) => {
    const matched = projects.filter(p =>
      !String(p.id || "").startsWith("b24_deal_") && (
        p.setId === setRecord.id ||
        p.data?.setId === setRecord.id ||
        setRecord.projectIds?.includes(p.id) ||
        p.id === setRecord.id ||
        `set_${p.id}` === setRecord.id ||
        p.id === setRecord.sourceSetId
      )
    );
    if (matched.length > 0) return matched;
    if (Array.isArray(setRecord.projects) && setRecord.projects.length > 0) return setRecord.projects;
    if (Array.isArray(setRecord.subProjects) && setRecord.subProjects.length > 0) return setRecord.subProjects;
    if (setRecord.data?.summaryRows || setRecord.specification?.summaryRows) return [setRecord];
    return [];
  };

  const toggleSetExpand = (setId: string) => {
    setExpandedSetIds(prev => {
      const next = new Set(prev);
      if (next.has(setId)) {
        next.delete(setId);
      } else {
        next.add(setId);
      }
      return next;
    });
  };

  // Filtered sets based on active filter tab
  const filteredSets = sets.filter(s => {
    if (activeFilter === "all") return true;
    if (activeFilter === "pending") return s.status === "pending" || !s.status;
    if (activeFilter === "accepted") return s.status === "accepted" || s.status === "accepted_with_revisions";
    return true;
  });

  const ACCEPTED_STATUSES = new Set([
    "accepted",
    "accepted_with_revisions",
    "in_production",
    "shipped",
    "installed",
    "completed",
  ]);

  const calculateSubProjectProductionCost = (p: any, setRecord: any) => {
    const projectCompanyId =
      setRecord?.originalSalonId ||
      setRecord?.sourceCompanyId ||
      p?.originalSalonId ||
      p?.sourceCompanyId ||
      p?.companyId;

    let totalCost = 0;
    const rows = p?.data?.summaryRows || p?.specification?.summaryRows || [];
    rows.forEach((row: any) => {
      if (row.isStandardEquipment) return;
      const qty = parseFloat(row.qty) || 1;
      const rawProd = row.rawProduct;
      const isFromProduction =
        row.isCustomFacade ||
        row.isManufacturer ||
        row.fromProduction ||
        row.source === "manufacturer" ||
        row.type === "material" ||
        row.type === "edge" ||
        (rawProd && (
          rawProd.source === "manufacturer" ||
          rawProd.isManufacturer ||
          rawProd.fromProduction ||
          rawProd.isManufacturerProduct ||
          (rawProd.companyId && rawProd.companyId === companyId) ||
          (rawProd.source !== "own" && rawProd.companyId && projectCompanyId && rawProd.companyId !== projectCompanyId)
        )) ||
        (row.type === "product" && !rawProd) ||
        (row.type === "service" && (row.isFromProduction || row.isProductionService || row.createdByProduction));

      if (isFromProduction) {
        const mCoeff = getManufacturerCoeffForRow(row, mCoeffs, projectCompanyId);
        let baseCost = row.rawPrice || (row.coef ? row.price / row.coef : row.price) || 0;
        let appliedMCoeff = 1;
        if (row.rawProduct?.purchasePrice !== undefined && row.rawProduct.purchasePrice > 0) {
          baseCost = row.rawProduct.purchasePrice;
          appliedMCoeff = mCoeff;
        } else if (row.type === "material" || row.type === "edge" || row.isCustomFacade) {
          baseCost = row.rawPrice || (row.coef ? row.price / row.coef : row.price) || 0;
          appliedMCoeff = mCoeff;
        } else {
          const rowCoefVal = parseFloat(row.coef) || 1.0;
          const isUnmultipliedRaw = row.rawPrice && Math.abs((row.price || 0) - row.rawPrice) < 0.01 && rowCoefVal === 1;
          appliedMCoeff = isUnmultipliedRaw ? mCoeff : 1;
        }
        totalCost += Math.round(baseCost * appliedMCoeff * qty);
      }
    });
    return totalCost;
  };

  // Calculate the production cost for a set based on its projects and manufacturer coefficients for that salon
  const calculateSetProductionCost = (setRecord: any) => {
    const subProjs = getSubProjectsForSet(setRecord);
    return subProjs.reduce((sum, p) => sum + calculateSubProjectProductionCost(p, setRecord), 0);
  };

  // Confirm accept order (as-is)
  const handleAcceptOrder = async (setRecord: any) => {
    if (ACCEPTED_STATUSES.has(String(setRecord?.status || ""))) {
      setSelectedSetForAnalysis(null);
      showAlert("Заказ уже принят", "Этот заказ уже принят в работу и не требует повторного подтверждения.");
      return;
    }
    const resolvedPartnerName = resolvePartnerSalonName(setRecord);
    setSelectedSetForAnalysis(null);
    showConfirm(
      "Подтверждение заказа",
      `Вы действительно хотите принять в работу заказ "${setRecord.name || `Договор №${setRecord.contractNumber}`}" от партнера "${resolvedPartnerName}"?`,
      async () => {
        try {
          const batch = writeBatch(db);
          const timestamp = new Date().toISOString();

          // 1. Update status in Production's copy
          batch.update(doc(db, "companies", companyId, "partner_sets", setRecord.id), {
            status: "accepted",
            acceptedAt: timestamp,
            originalSalonName: resolvedPartnerName,
          });

          const subProjs = getSubProjectsForSet(setRecord);
          for (const sp of subProjs) {
            if (!sp?.id || String(sp.id).startsWith("b24_deal_")) continue;
            batch.update(doc(db, "companies", companyId, "partner_projects", sp.id), {
              status: "accepted",
              acceptedAt: timestamp,
              originalSalonName: resolvedPartnerName,
            });
          }

          // 2. Update status in Salon's copy (never upsert b24_deal_* or virtual set_ docs into Salon)
          if (setRecord.originalSalonId) {
            const isRealSalonSet =
              setRecord.id.startsWith("set-") &&
              !subProjs.some((sp: any) => `set_${sp.id}` === setRecord.id || sp.id === setRecord.id);
            if (isRealSalonSet) {
              batch.update(doc(db, "companies", setRecord.originalSalonId, "sets", setRecord.id), {
                status: "accepted",
                acceptedAt: timestamp,
              });
            }
            for (const sp of subProjs) {
              const salonProjId = sp.sourceProjectId || sp.id;
              if (!salonProjId || String(salonProjId).startsWith("b24_deal_") || String(salonProjId).startsWith("set_")) continue;
              batch.update(doc(db, "companies", setRecord.originalSalonId, "projects", salonProjId), {
                status: "accepted",
                acceptedAt: timestamp,
              });
            }
          }

          await batch.commit();
          showAlert("Успех", "Заказ успешно принят в работу");
        } catch (err) {
          console.error("Error accepting order:", err);
          showAlert("Ошибка", "Не удалось принять заказ");
        }
      }
    );
  };

  const handleCreateDealInB24 = async (setRecord: any, subProjs: any[], totalPrice: number) => {
    const existingDealId = setRecord.productionDealId || setRecord.bitrix24DealId || setRecord.b24DealId;
    if (existingDealId) {
      if (typeof window !== "undefined" && (window as any).BX24?.openPath) {
        (window as any).BX24.openPath(`/crm/deal/details/${String(existingDealId).replace(/^b24_deal_/, "")}/`);
        return;
      }
    }

    const resolvedSalonName = resolvePartnerSalonName(setRecord);
    const effectiveSubProjs = subProjs.length > 0
      ? subProjs
      : [
          {
            id: setRecord.id,
            name: setRecord.name || `Заказ от ${resolvedSalonName}`,
            totalPrice: totalPrice || 0,
            data: setRecord.data || {},
          },
        ];

    const subProjWholesalePrices = effectiveSubProjs.map((sp: any) => calculateSubProjectProductionCost(sp, setRecord));
    const sumSubWholesale = subProjWholesalePrices.reduce((acc: number, v: number) => acc + v, 0);
    const factoryOpportunity = sumSubWholesale > 0 ? sumSubWholesale : (Number(totalPrice) || 0);

    const title = `Заказ от ${resolvedSalonName}: ${setRecord.name || ('Договор №' + (setRecord.contractNumber || setRecord.id.slice(0, 6)))}`;
    const details = `Состав проекта (${effectiveSubProjs.length} изд.):\n` + effectiveSubProjs.map((p: any) => `- ${p.name}`).join('\n');

    const res = await createBitrix24DealForPartnerOrder({
      title,
      opportunity: factoryOpportunity,
      salonName: resolvedSalonName,
      contractNumber: setRecord.contractNumber || setRecord.id.slice(0, 6),
      details
    });

    if (res.success && res.dealId) {
      const newDealIdStr = String(res.dealId).trim();
      const newDealIdNum = Number(newDealIdStr) || undefined;
      const timestamp = new Date().toISOString();

      try {
        const batch = writeBatch(db);

        // 1. Link partner_set to the created Bitrix24 Deal
        batch.update(doc(db, "companies", companyId, "partner_sets", setRecord.id), {
          bitrix24DealId: newDealIdStr,
          b24DealId: newDealIdNum,
          productionDealId: newDealIdStr,
          dealCreatedAt: timestamp,
          originalSalonName: resolvedSalonName,
        });

        // 2. Save the project copy into production's `projects` collection linked to this Deal using factory wholesale price
        effectiveSubProjs.forEach((sp: any, idx: number) => {
          const dealProjectDocId =
            effectiveSubProjs.length === 1
              ? `b24_deal_${newDealIdStr}`
              : idx === 0
              ? `b24_deal_${newDealIdStr}`
              : `b24_deal_${newDealIdStr}_${idx + 1}`;

          const projFactoryPrice =
            subProjWholesalePrices[idx] > 0
              ? subProjWholesalePrices[idx]
              : (effectiveSubProjs.length === 1 ? factoryOpportunity : 0);

          const linkedProjectDoc = {
            ...sp,
            id: dealProjectDocId,
            name: sp.name || setRecord.name || title,
            totalPrice: projFactoryPrice,
            bitrix24DealId: newDealIdStr,
            b24DealId: newDealIdNum,
            dealId: newDealIdStr,
            productionDealId: newDealIdStr,
            setId: setRecord.id,
            sourceSetId: setRecord.id,
            sourceProjectId: sp.id,
            isPartnerOrder: true,
            originalSalonId: setRecord.originalSalonId || sp.originalSalonId || "",
            originalSalonName: resolvedSalonName,
            contractNumber: setRecord.contractNumber || sp.contractNumber || "",
            contractDate: setRecord.contractDate || sp.contractDate || timestamp,
            readyDate: setRecord.readyDate || sp.readyDate || null,
            leadTimeDays: setRecord.leadTimeDays || sp.leadTimeDays || null,
            updatedAt: timestamp,
            createdAt: sp.createdAt || timestamp,
            data: {
              ...(sp.data || {}),
              totalPrice: projFactoryPrice,
              bitrix24DealId: newDealIdStr,
              b24DealId: newDealIdNum,
              dealId: newDealIdStr,
              isPartnerOrder: true,
              originalSalonId: setRecord.originalSalonId || sp.originalSalonId || "",
              originalSalonName: resolvedSalonName,
              sourceProjectId: sp.id,
              sourceSetId: setRecord.id,
            },
          };

          batch.set(doc(db, "companies", companyId, "projects", dealProjectDocId), linkedProjectDoc);

          // Update partner_projects copy if it exists
          if (subProjs.length > 0 && sp.id && !String(sp.id).startsWith("b24_deal_")) {
            batch.update(doc(db, "companies", companyId, "partner_projects", sp.id), {
              bitrix24DealId: newDealIdStr,
              b24DealId: newDealIdNum,
              productionDealId: newDealIdStr,
            });
          }

          // Mirror productionDealId back to the salon's genuine project only
          const salonProjId = sp.sourceProjectId || sp.id;
          if (
            setRecord.originalSalonId &&
            salonProjId &&
            !String(salonProjId).startsWith("b24_deal_") &&
            !String(salonProjId).startsWith("set_")
          ) {
            batch.update(doc(db, "companies", setRecord.originalSalonId, "projects", salonProjId), {
              productionDealId: newDealIdStr,
            });
          }
        });

        await batch.commit();

        // Update local state immediately so the card shows the linked Deal number
        setSets((prev) =>
          prev.map((s) =>
            s.id === setRecord.id
              ? { ...s, bitrix24DealId: newDealIdStr, b24DealId: newDealIdNum, productionDealId: newDealIdStr }
              : s
          )
        );

        // Populate Bitrix24 Deal «Товары» tab with factory wholesale prices (never retail!)
        syncDealProductRows({
          companyId,
          dealId: newDealIdStr,
          projectName: setRecord.name || title,
          totalPrice: factoryOpportunity,
          items: effectiveSubProjs.map((sp: any, idx: number) => ({
            name: sp.name || setRecord.name || "Мебельное изделие",
            price:
              subProjWholesalePrices[idx] > 0
                ? subProjWholesalePrices[idx]
                : (effectiveSubProjs.length === 1 ? factoryOpportunity : 0),
            quantity: 1,
          })),
        }).catch(() => {});
      } catch (linkErr) {
        console.warn("Could not persist project copy for created B24 deal:", linkErr);
      }

      showAlert(
        "Сделка создана в Битрикс24",
        `Создана сделка №${newDealIdStr} на сумму ${factoryOpportunity.toLocaleString()} руб.\n\nПроект автоматически привязан к сделке — откройте вкладку «Мебель План» внутри сделки, чтобы увидеть состав и расчет.`
      );
    } else {
      showAlert("Битрикс24", res.message || "Не удалось создать сделку в Битрикс24");
    }
  };

  // Confirm accept order with revisions
  const handleAcceptOrderWithRevisions = async (setRecord: any, comment: string) => {
    if (ACCEPTED_STATUSES.has(String(setRecord?.status || ""))) {
      setSelectedSetForAnalysis(null);
      showAlert("Заказ уже принят", "Этот заказ уже принят в работу и не требует повторного подтверждения.");
      return;
    }
    const resolvedPartnerName = resolvePartnerSalonName(setRecord);
    setSelectedSetForAnalysis(null);
    try {
      const batch = writeBatch(db);
      const timestamp = new Date().toISOString();

      // 1. Update status and comment in Production's copy
      batch.update(doc(db, "companies", companyId, "partner_sets", setRecord.id), {
        status: "accepted_with_revisions",
        acceptedAt: timestamp,
        productionRevisionsComment: comment,
        originalSalonName: resolvedPartnerName,
      });

      const subProjs = getSubProjectsForSet(setRecord);
      for (const sp of subProjs) {
        if (!sp?.id || String(sp.id).startsWith("b24_deal_")) continue;
        batch.update(doc(db, "companies", companyId, "partner_projects", sp.id), {
          status: "accepted_with_revisions",
          acceptedAt: timestamp,
          productionRevisionsComment: comment,
          originalSalonName: resolvedPartnerName,
        });
      }

      // 2. Update status and comment in Salon's copy (never upsert b24_deal_* or virtual set_ docs)
      if (setRecord.originalSalonId) {
        const isRealSalonSet =
          setRecord.id.startsWith("set-") &&
          !subProjs.some((sp: any) => `set_${sp.id}` === setRecord.id || sp.id === setRecord.id);
        if (isRealSalonSet) {
          batch.update(doc(db, "companies", setRecord.originalSalonId, "sets", setRecord.id), {
            status: "accepted_with_revisions",
            acceptedAt: timestamp,
            productionRevisionsComment: comment,
          });
        }
        for (const sp of subProjs) {
          const salonProjId = sp.sourceProjectId || sp.id;
          if (!salonProjId || String(salonProjId).startsWith("b24_deal_") || String(salonProjId).startsWith("set_")) continue;
          batch.update(doc(db, "companies", setRecord.originalSalonId, "projects", salonProjId), {
            status: "accepted_with_revisions",
            acceptedAt: timestamp,
            productionRevisionsComment: comment,
          });
        }
      }

      await batch.commit();
      showAlert("Успех", "Заказ принят с внесенными правками");
    } catch (err) {
      console.error("Error accepting order with revisions:", err);
      showAlert("Ошибка", "Не удалось принять заказ с правками");
    }
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <Loader2 className="w-10 h-10 animate-spin text-indigo-600 mb-4" />
        <p className="text-sm font-semibold text-slate-500">Загрузка переданных заказов...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      
      {/* Intro section */}
      <div className="bg-white p-6 rounded-3xl border border-slate-100 shadow-2xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Заказы от салонов-партнеров</h1>
          <p className="text-sm text-slate-500 font-medium mt-1">
            Здесь отображаются спецификации и заказы, переданные салонами и дизайнерами на ваше производство
          </p>
        </div>
        <div className="flex bg-slate-100 p-1.5 rounded-2xl border border-slate-200/50">
          <button
            onClick={() => setActiveFilter("all")}
            className={cn(
              "px-4 py-2 rounded-xl text-xs font-black tracking-wide uppercase transition-all",
              activeFilter === "all" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-800"
            )}
          >
            Все ({sets.length})
          </button>
          <button
            onClick={() => setActiveFilter("pending")}
            className={cn(
              "px-4 py-2 rounded-xl text-xs font-black tracking-wide uppercase transition-all",
              activeFilter === "pending" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-800"
            )}
          >
            Новые ({sets.filter(s => s.status === "pending" || !s.status).length})
          </button>
          <button
            onClick={() => setActiveFilter("accepted")}
            className={cn(
              "px-4 py-2 rounded-xl text-xs font-black tracking-wide uppercase transition-all",
              activeFilter === "accepted" ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:text-slate-800"
            )}
          >
            Принятые ({sets.filter(s => s.status === "accepted" || s.status === "accepted_with_revisions").length})
          </button>
        </div>
      </div>

      {/* Orders List */}
      <div className="space-y-4">
        {filteredSets.length === 0 ? (
          <div className="py-20 border-2 border-dashed border-slate-200 rounded-[2rem] flex flex-col items-center justify-center bg-white text-slate-400">
            <Building2 className="w-12 h-12 text-slate-300 mb-3" />
            <p className="text-base font-black text-slate-700">Нет заказов в этой вкладке</p>
            <p className="text-xs text-slate-400 font-bold uppercase mt-1 tracking-wider">Ожидайте поступлений от ваших партнеров</p>
          </div>
        ) : (
          filteredSets.map((setRecord) => {
            const subProjs = getSubProjectsForSet(setRecord);
            const totalProductionPrice = calculateSetProductionCost(setRecord);
            const isExpanded = expandedSetIds.has(setRecord.id);

            const partnerDisplayName = resolvePartnerSalonName(setRecord);

            return (
              <div
                key={setRecord.id}
                className={cn(
                  "bg-white rounded-[2rem] border transition-all hover:shadow-xs overflow-hidden",
                  setRecord.status === "accepted" || setRecord.status === "accepted_with_revisions"
                    ? "border-slate-100"
                    : "border-indigo-100 bg-indigo-50/5"
                )}
              >
                
                {/* Header card body */}
                <div className="p-6 md:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
                  
                  {/* Left info column */}
                  <div className="space-y-3 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="px-3 py-1 bg-indigo-50 text-indigo-700 rounded-xl text-[11px] font-black tracking-wide flex items-center gap-1.5 border border-indigo-200/70">
                        <Building2 className="w-3.5 h-3.5 shrink-0" />
                        <span>Партнёр: {partnerDisplayName}</span>
                      </span>
                      <span className="px-2.5 py-1 bg-slate-100 text-slate-600 rounded-xl text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5" /> {subProjs.length > 1 ? `Комплект (${subProjs.length})` : `Заказ (${subProjs.length || 1} изд.)`}
                      </span>
                      {setRecord.status === "accepted" && (
                        <span className="px-2.5 py-1 bg-emerald-50 text-emerald-600 border border-emerald-100 rounded-xl text-[10px] font-black uppercase tracking-wider">
                          ✓ Принят в работу
                        </span>
                      )}
                      {setRecord.status === "accepted_with_revisions" && (
                        <span className="px-2.5 py-1 bg-amber-50 text-amber-600 border border-amber-100 rounded-xl text-[10px] font-black uppercase tracking-wider">
                          ⚠ Принят с правками
                        </span>
                      )}
                      {(setRecord.status === "pending" || !setRecord.status) && (
                        <span className="px-2.5 py-1 bg-blue-50 text-blue-600 border border-blue-100 rounded-xl text-[10px] font-black uppercase tracking-wider">
                          Новый заказ
                        </span>
                      )}
                    </div>

                    <h3 className="text-lg md:text-xl font-black text-slate-900 leading-tight">
                      {setRecord.name || `Договор №${setRecord.contractNumber || setRecord.id.slice(0, 6)}`}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-400 font-bold">
                      <div className="flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-slate-300" />
                        <span>Дата договора: {setRecord.contractDate ? new Date(setRecord.contractDate).toLocaleDateString("ru-RU") : "Не указана"}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-4 h-4 text-slate-300" />
                        <span>Срок готовности: {setRecord.leadTimeDays || "—"} дн. ({setRecord.readyDate ? new Date(setRecord.readyDate).toLocaleDateString("ru-RU") : "не указана"})</span>
                      </div>
                    </div>
                  </div>

                  {/* Right side metrics and action button column */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 w-full lg:w-auto flex-shrink-0">
                    
                    <div className="text-left sm:text-right min-w-[140px]">
                      <span className="text-[10px] text-slate-400 font-extrabold uppercase tracking-widest block">Стоимость заказа</span>
                      <span className="text-xl font-black text-indigo-600 tabular-nums">
                        {(totalProductionPrice || 0).toLocaleString()} ₽
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                      {subProjs.length === 1 && onLoadProject && (
                        <button
                          onClick={() => onLoadProject({ ...subProjs[0], isPartnerOrder: true, originalSalonId: setRecord.originalSalonId || subProjs[0].originalSalonId })}
                          className="px-4 py-3.5 bg-slate-50 hover:bg-slate-100 text-slate-700 font-extrabold text-xs rounded-xl border border-slate-200 transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                          title="Открыть проект в калькуляторе с оптовыми ценами для этого салона"
                        >
                          <Calculator className="w-4 h-4 text-indigo-600" />
                          <span>В калькулятор</span>
                        </button>
                      )}

                      {typeof window !== "undefined" && (window.BX24 || (window.location.search && window.location.search.includes('DOMAIN'))) && (
                        (() => {
                          const linkedB24Deal = setRecord.productionDealId || setRecord.bitrix24DealId || setRecord.b24DealId;
                          return (
                            <button
                              onClick={() => handleCreateDealInB24(setRecord, subProjs, totalProductionPrice)}
                              className={cn(
                                "px-4 py-3.5 font-extrabold text-xs rounded-xl border transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs",
                                linkedB24Deal
                                  ? "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
                                  : "bg-blue-50 hover:bg-blue-100 text-blue-700 border-blue-200"
                              )}
                              title={
                                linkedB24Deal
                                  ? `Открыть созданную сделку №${linkedB24Deal} в Битрикс24`
                                  : "Передать этот заказ салона в сделку Битрикс24 с привязкой проекта"
                              }
                            >
                              {linkedB24Deal ? (
                                <>
                                  <ExternalLink className="w-4 h-4 text-emerald-600" />
                                  <span>Сделка №{String(linkedB24Deal).replace(/^b24_deal_/, "")}</span>
                                </>
                              ) : (
                                <>
                                  <Link className="w-4 h-4 text-blue-600" />
                                  <span>Передать в сделку Б24</span>
                                </>
                              )}
                            </button>
                          );
                        })()
                      )}

                      <button
                        onClick={() => setSelectedOrderForChat({ ...setRecord, subProjects: subProjs })}
                        className="px-4 py-3.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-extrabold text-xs rounded-xl border border-indigo-200 transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                        title="Обсудить заказ в чате с салоном (с уведомлением в Битрикс24)"
                      >
                        <MessageSquare className="w-4 h-4 text-indigo-600" />
                        <span>Чат с салоном</span>
                      </button>

                      <button
                        onClick={() => setSelectedSetForAnalysis({ ...setRecord, subProjects: subProjs })}
                        className="flex-1 sm:flex-none px-5 py-3.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-md shadow-indigo-100 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                        Анализ и решение
                      </button>
                      
                      <button
                        onClick={() => toggleSetExpand(setRecord.id)}
                        className="p-3 hover:bg-slate-100 rounded-xl text-slate-400 hover:text-slate-800 transition-colors flex-shrink-0 cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </button>
                    </div>

                  </div>

                </div>

                {/* Expanded Project Details (Inline mapping of projects inside the set) */}
                {isExpanded && (
                  <div className="bg-slate-50/50 px-6 pb-6 pt-2 border-t border-slate-50 space-y-3">
                    <div className="text-[10px] text-slate-400 font-extrabold uppercase tracking-widest mb-1.5 block">Состав заказа ({subProjs.length} изд.):</div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {subProjs.map((p) => {
                        const projRows = p.data?.summaryRows || p.specification?.summaryRows || [];
                        return (
                          <div key={p.id} className="bg-white p-4 rounded-2xl border border-slate-100 flex items-center justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <h4 className="font-extrabold text-sm text-slate-800 truncate">{p.name}</h4>
                              <p className="text-[11px] text-slate-500 font-medium">Позиций в спецификации: {projRows.length} шт.</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {onLoadProject && (
                                <button
                                  onClick={() => onLoadProject({ ...p, isPartnerOrder: true, originalSalonId: setRecord.originalSalonId || p.originalSalonId })}
                                  className="px-3 py-1.5 rounded-xl text-[11px] font-black bg-indigo-600 hover:bg-indigo-700 text-white transition-all flex items-center gap-1.5 cursor-pointer"
                                >
                                  <Calculator className="w-3.5 h-3.5" />
                                  В калькулятор
                                </button>
                              )}
                              {onOpenSpecification && (
                                <button
                                  onClick={() => onOpenSpecification({ ...p, isPartnerOrder: true, originalSalonId: setRecord.originalSalonId || p.originalSalonId })}
                                  className="px-2.5 py-1.5 rounded-xl text-[10px] font-black bg-indigo-50 hover:bg-indigo-100 text-indigo-700 uppercase tracking-wide transition-all cursor-pointer"
                                >
                                  Спецификация
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {setRecord.productionRevisionsComment && (
                      <div className="mt-4 p-4 bg-amber-50 rounded-2xl border border-amber-100 text-sm">
                        <span className="font-bold text-amber-800 uppercase text-[10px] tracking-wider block mb-1">Ваш комментарий к правкам:</span>
                        <p className="text-amber-900 font-semibold">{setRecord.productionRevisionsComment}</p>
                      </div>
                    )}
                  </div>
                )}

              </div>
            );
          })
        )}
      </div>

      {/* Selected Set Deal Analysis Modal */}
      {selectedSetForAnalysis && (
        <DealAnalysisModal
          project={selectedSetForAnalysis}
          companyType="Мебельное производство"
          isProductionView={true}
          manufacturerId={companyId}
          onClose={() => setSelectedSetForAnalysis(null)}
          onAccept={() => handleAcceptOrder(selectedSetForAnalysis)}
          onAcceptWithRevisions={(comment) => handleAcceptOrderWithRevisions(selectedSetForAnalysis, comment)}
        />
      )}

      {/* B2B Order Chat with Salon */}
      {selectedOrderForChat && (
        <B2BOrderChatModal
          orderId={selectedOrderForChat.id}
          orderName={selectedOrderForChat.name || `Договор №${selectedOrderForChat.contractNumber || selectedOrderForChat.id.slice(0, 6)}`}
          currentCompanyId={companyId}
          currentCompanyName="Производство"
          currentCompanyType="Производство"
          partnerCompanyId={selectedOrderForChat.originalSalonId}
          partnerCompanyName={selectedOrderForChat.originalSalonName || "Салон-партнер"}
          partnerDealId={selectedOrderForChat.bitrix24DealId || null}
          onClose={() => setSelectedOrderForChat(null)}
          showAlert={showAlert}
        />
      )}

    </div>
  );
};
