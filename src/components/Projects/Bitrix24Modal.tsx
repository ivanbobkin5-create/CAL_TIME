import React, { useState, useEffect, useMemo } from 'react';
import { X, ExternalLink, Loader2, Send, Settings, Link, Camera, AlertOctagon, Bell, MessageSquare, CheckCircle2 } from 'lucide-react';
import { cn } from "../../lib/utils";
import { useBitrixModalScroll } from "../../hooks/useBitrixModalScroll";
import {
  BitrixPhotoReportModal,
  BitrixReclamationModal,
  BitrixNotificationModal,
  B2BOrderChatModal
} from "../Bitrix24";
import { buildProjectsSummary } from "../../lib/projectSummary";
import { buildBitrixDealProductRows } from "../../services/bitrix24";

export const Bitrix24Modal = ({
  project,
  companyId,
  userId,
  onClose,
  showAlert,
  onDealUpdated,
  onOpenBitrixSettings,
}: {
  project: any;
  companyId: string;
  userId?: string;
  onClose: () => void;
  showAlert: (title: string, message: string) => void;
  onDealUpdated?: (projectId: string, dealId: string | null) => void;
  onOpenBitrixSettings?: () => void;
}) => {
  const { modalRef, paddingTop } = useBitrixModalScroll(true);
  const activeDealId = useMemo(() => {
    if (project?.bitrix24DealId) return String(project.bitrix24DealId);
    if (project?.b24DealId) return String(project.b24DealId);
    if (project?.dealId) return String(project.dealId);
    if (project?.bitrixDealId) return String(project.bitrixDealId);
    if (project?.data?.bitrix24DealId) return String(project.data.bitrix24DealId);
    if (project?.data?.b24DealId) return String(project.data.b24DealId);
    if (project?.data?.dealId) return String(project.data.dealId);
    if (project?.data?.bitrixDealId) return String(project.data.bitrixDealId);

    const idStr = String(project?.id || "");
    const match = idStr.match(/b24_deal_(\d+)/);
    if (match) return match[1];

    const nameStr = String(project?.name || "");
    const nameMatch = nameStr.match(/Сделка\s*#?(\d+)/i) || nameStr.match(/Deal\s*#?(\d+)/i);
    if (nameMatch) return nameMatch[1];

    return null;
  }, [project]);

  const [mode, setMode] = useState<'link' | 'create'>(activeDealId ? 'link' : 'create');
  const [dealId, setDealId] = useState(activeDealId || '');
  const [isLoading, setIsLoading] = useState(false);
  const [isUpdatingExisting, setIsUpdatingExisting] = useState(false);
  const [settings, setSettings] = useState<any>(null);
  const [companyType, setCompanyType] = useState<string | null>(null);
  const [currentUserB24Id, setCurrentUserB24Id] = useState<string | null>(null);
  const [associatedProjects, setAssociatedProjects] = useState<any[]>([]);
  const [showPhotoReport, setShowPhotoReport] = useState(false);
  const [showReclamation, setShowReclamation] = useState(false);
  const [showNotification, setShowNotification] = useState(false);
  const [showB2BChat, setShowB2BChat] = useState(false);
  const [showInstallHelper, setShowInstallHelper] = useState(false);
  const [clientPortalInput, setClientPortalInput] = useState("");
  const [copiedHandlerUrl, setCopiedHandlerUrl] = useState(false);

  const appHandlerUrl =
    typeof window !== "undefined" && window.location.origin
      ? window.location.origin
      : "https://mebel-plan.ru";

  const normalizedClientPortalDomain = useMemo(() => {
    const raw = clientPortalInput.trim().toLowerCase();
    if (!raw) return "";
    const noProto = raw.replace(/^https?:\/\//, "").split("/")[0].trim();
    if (!noProto) return "";
    if (!noProto.includes(".")) return `${noProto}.bitrix24.ru`;
    return noProto;
  }, [clientPortalInput]);

  const isBitrixConfigured = useMemo(() => {
    if (settings === null) return true;
    const hasWebhook = Boolean(String(settings?.webhookUrl || "").trim());
    const hasOAuth = Boolean(settings?.domain && settings?.accessToken);
    const hasSdk = typeof window !== "undefined" && Boolean((window as any).BX24);
    return hasWebhook || hasOAuth || hasSdk;
  }, [settings]);

  useEffect(() => {
    if (activeDealId) {
      setDealId(activeDealId);
      setMode('link');
    }
  }, [activeDealId]);

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const response = await fetch(`/api/db/doc/companies/${companyId}`);
        if (response.ok) {
          const data = await response.json();
          setSettings(data.bitrix24 || {});
          setCompanyType(data.companyType || null);
        } else {
          setSettings({});
        }
      } catch (e) {
        console.error("Error fetching bitrix settings:", e);
        setSettings({});
      }
    };
    fetchSettings();
  }, [companyId]);

  useEffect(() => {
    if (!userId) return;
    const fetchUserB24Id = async () => {
      try {
        let res = await fetch(`/api/db/doc/companies/${companyId}/employees/${userId}`);
        if (res.ok) {
          const empData = await res.json();
          if (empData.bitrix24UserId) {
            setCurrentUserB24Id(empData.bitrix24UserId);
            return;
          }
        }
        
        res = await fetch(`/api/db/doc/users/${userId}`);
        if (res.ok) {
          const userData = await res.json();
          if (userData.bitrix24UserId) {
            setCurrentUserB24Id(userData.bitrix24UserId);
          }
        }
      } catch (e) {
        console.error("Error loading user bitrix id:", e);
      }
    };
    fetchUserB24Id();
  }, [userId, companyId]);

  // Load associated projects in case this is a compilation of sets
  useEffect(() => {
    const fetchAssociatedProjects = async () => {
      const pIds = project.projectIds || project.data?.projectIds || [];
      if (pIds.length > 0) {
        try {
          const fetched: any[] = [];
          for (const pId of pIds) {
            const res = await fetch(`/api/db/doc/companies/${companyId}/projects/${pId}`);
            if (res.ok) {
              const pData = await res.json();
              fetched.push({ id: pId, ...pData });
            }
          }
          setAssociatedProjects(fetched);
        } catch (e) {
          console.error("Error fetching associated projects:", e);
        }
      } else {
        setAssociatedProjects([project]);
      }
    };
    fetchAssociatedProjects();
  }, [project, companyId]);

  // Dynamically calculate individual structural sums
  const computedSummary = useMemo(() => {
    const hasLiveRows = associatedProjects.some(
      (p) => Array.isArray(p?.data?.summaryRows) && p.data.summaryRows.length > 0,
    );
    if (hasLiveRows) {
      return buildProjectsSummary(associatedProjects);
    }
    if (project.summary) {
      return project.summary;
    }
    if (project.data?.summary) {
      return project.data.summary;
    }
    return buildProjectsSummary(associatedProjects.length > 0 ? associatedProjects : [project]);
  }, [associatedProjects, project]);

  const handleLinkDeal = async () => {
    if (!dealId.trim()) return;
    setIsLoading(true);
    try {
      let cleanDealId = dealId.trim();
      const match = cleanDealId.match(/\/crm\/deal\/details\/(\d+)\/|deal\/(\d+)/);
      if (match) cleanDealId = match[1] || match[2];

      console.log("DEBUG: Linking deal ID:", cleanDealId);

      const numericDealId = Number(cleanDealId) || cleanDealId;
      const collectionName = project.isSet ? "sets" : "projects";
      const response = await fetch(`/api/db/doc/companies/${companyId}/${collectionName}/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: {
            bitrix24DealId: String(cleanDealId),
            b24DealId: numericDealId,
            ...(project.data ? {
              data: {
                ...project.data,
                bitrix24DealId: String(cleanDealId),
                b24DealId: numericDealId,
              }
            } : {})
          }
        })
      });

      if (response.ok) {
        onDealUpdated?.(project.id, String(cleanDealId));
        showAlert('Успешно', 'Заказ связан со сделкой Bitrix24.');
        onClose();
      } else {
        const errText = await response.text();
        let errMsg = "Ошибка при сохранении связи";
        try {
          const parsed = JSON.parse(errText);
          if (parsed.error) errMsg = parsed.error;
        } catch (_) {
          if (errText) errMsg = errText.substring(0, 150);
        }
        throw new Error(errMsg);
      }
    } catch (e: any) {
      console.error(e);
      showAlert('Ошибка', `Не удалось связать заказ. Попробуйте еще раз. ${e.message ? '(' + e.message + ')' : ''}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateExistingDeal = async () => {
    const targetDealId = activeDealId || dealId.trim();
    if (!targetDealId) return;
    setIsUpdatingExisting(true);
    try {
      const mapping = settings?.fieldMappings || {};
      const data = project.data || {};
      const totalS = Number(project.totalPrice || data.totalSum || computedSummary.totalOverall || 0);

      const fields: any = {
        OPPORTUNITY: totalS,
        CURRENCY_ID: "RUB",
      };

      if (currentUserB24Id) {
        fields.ASSIGNED_BY_ID = currentUserB24Id;
      }

      const contractNum = project.contractNumber || data.contractNumber || "";
      if (mapping.contractNumber && contractNum) fields[mapping.contractNumber] = contractNum;
      if (mapping.totalSum && totalS) fields[mapping.totalSum] = totalS;
      if (mapping.hardwareSum && computedSummary.totalHardwarePrice) {
        fields[mapping.hardwareSum] = computedSummary.totalHardwarePrice;
      }
      if (mapping.cabinetSum && computedSummary.totalMaterialsPrice) {
        fields[mapping.cabinetSum] = computedSummary.totalMaterialsPrice;
      }
      if (mapping.facadeSum && computedSummary.totalFacadePrice) {
        fields[mapping.facadeSum] = computedSummary.totalFacadePrice;
      }
      if (mapping.customFacadeSum && computedSummary.totalCustomFacadePrice) {
        fields[mapping.customFacadeSum] = computedSummary.totalCustomFacadePrice;
      }
      if (mapping.assemblySum && computedSummary.totalAssemblyPrice) {
        fields[mapping.assemblySum] = computedSummary.totalAssemblyPrice;
      }
      if (mapping.deliverySum && computedSummary.totalDeliveryPrice) {
        fields[mapping.deliverySum] = computedSummary.totalDeliveryPrice;
      }

      // 1. Update deal opportunity and fields
      await fetch("/api/bitrix24/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          method: "crm.deal.update",
          id: targetDealId,
          fields: fields
        })
      });

      // 2. Sync product rows in Bitrix24 deal so their sum matches totalS
      const liveSummaryRows = associatedProjects.flatMap((p: any) =>
        Array.isArray(p?.data?.summaryRows) ? p.data.summaryRows : []
      );
      const fallbackSummaryRows = [
        ...(computedSummary.materials || []).map((m: any) => ({ ...m, qty: m.qty || m.quantity || 1 })),
        ...(computedSummary.hardware || []).map((h: any) => ({ ...h, qty: h.qty || h.quantity || 1 })),
        ...(computedSummary.services || []).map((s: any) => ({ ...s, qty: s.qty || s.quantity || 1 })),
        ...(computedSummary.totalDeliveryPrice > 0
          ? [{ name: "Доставка на объект", qty: "1 усл", total: computedSummary.totalDeliveryPrice, netPaid: computedSummary.totalDeliveryPrice }]
          : []),
        ...(computedSummary.totalAssemblyPrice > 0
          ? [{ name: "Сборка и монтаж", qty: "1 усл", total: computedSummary.totalAssemblyPrice, netPaid: computedSummary.totalAssemblyPrice }]
          : []),
      ];
      const productRows = buildBitrixDealProductRows(
        liveSummaryRows.length > 0 ? liveSummaryRows : fallbackSummaryRows,
        totalS,
        project.name || "Изготовление мебели по проекту"
      );

      await fetch("/api/bitrix24/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          method: "crm.deal.productrows.set",
          id: targetDealId,
          rows: productRows
        })
      }).catch(() => {});

      await fetch("/api/bitrix24/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          method: "crm.deal.update",
          id: targetDealId,
          fields: { OPPORTUNITY: Math.round(totalS) }
        })
      }).catch(() => {});

      // 3. Add timeline comment with summary
      const commentText = `Обновлен расчет по проекту "${project.name}":\n` +
        `• Итоговая сумма: ${totalS.toLocaleString("ru-RU")} руб.\n` +
        (computedSummary.totalMaterialsPrice ? `• Материалы корпуса: ${computedSummary.totalMaterialsPrice.toLocaleString()} руб.\n` : "") +
        (computedSummary.totalFacadePrice ? `• Фасады: ${computedSummary.totalFacadePrice.toLocaleString()} руб.\n` : "") +
        (computedSummary.totalHardwarePrice ? `• Фурнитура: ${computedSummary.totalHardwarePrice.toLocaleString()} руб.\n` : "") +
        (computedSummary.totalAssemblyPrice ? `• Сборка: ${computedSummary.totalAssemblyPrice.toLocaleString()} руб.\n` : "") +
        (computedSummary.totalDeliveryPrice ? `• Доставка: ${computedSummary.totalDeliveryPrice.toLocaleString()} руб.\n` : "") +
        `Передано из онлайн-кабинета Mebelev.`;

      await fetch("/api/bitrix24/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          method: "crm.timeline.comment.add",
          fields: {
            ENTITY_ID: targetDealId,
            ENTITY_TYPE: "deal",
            COMMENT: commentText
          }
        })
      }).catch(() => {});

      // Ensure local project document has bitrix24DealId persisted
      const numericDealId = Number(targetDealId) || targetDealId;
      const collectionName = project.isSet ? "sets" : "projects";
      await fetch(`/api/db/doc/companies/${companyId}/${collectionName}/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: {
            bitrix24DealId: String(targetDealId),
            b24DealId: numericDealId,
            ...(project.data ? {
              data: {
                ...project.data,
                bitrix24DealId: String(targetDealId),
                b24DealId: numericDealId,
              }
            } : {})
          }
        })
      }).catch(() => {});

      onDealUpdated?.(project.id, String(targetDealId));
      showAlert('Успешно', `Спецификация и расчет на сумму ${totalS.toLocaleString("ru-RU")} ₽ успешно отправлены в сделку #${targetDealId} в Битрикс24.`);
      onClose();
    } catch (e: any) {
      console.error(e);
      showAlert('Ошибка', `Не удалось отправить данные в сделку. ${e.message || ''}`);
    } finally {
      setIsUpdatingExisting(false);
    }
  };

  const handleCreateNewDeal = async () => {
    setIsLoading(true);
    try {
      const mapping = settings?.fieldMappings || {};
      const data = project.data || {};

      // Basic fields for the deal
      const fields: any = {
        TITLE: project.isSet ? `Спецификация комплекта: ${project.name}` : `Спецификация проекта: ${project.name}`,
        CURRENCY_ID: "RUB",
      };

      if (settings?.categoryId) fields.CATEGORY_ID = settings.categoryId;
      if (settings?.stageId) fields.STAGE_ID = settings.stageId;
      if (currentUserB24Id) {
        fields.ASSIGNED_BY_ID = currentUserB24Id;
      }

      const contractNum = project.contractNumber || data.contractNumber || "";
      const contractDt = project.contractDate || data.contractDate || "";
      const readyDt = project.readyDate || data.readyDate || "";
      const totalS = project.totalPrice || data.totalSum || computedSummary.totalOverall || 0;

      // 1. Latest ready date across all projects
      let latestReadyDateStr = "";
      let latestReadyDateObj: Date | null = null;
      associatedProjects.forEach((p) => {
        const dStr = p.readyDate || p.data?.readyDate;
        if (dStr) {
          const dObj = new Date(dStr);
          if (!isNaN(dObj.getTime())) {
            if (!latestReadyDateObj || dObj > latestReadyDateObj) {
              latestReadyDateObj = dObj;
              latestReadyDateStr = dStr;
            }
          }
        }
      });
      if (!latestReadyDateStr) {
        latestReadyDateStr = project.readyDate || data.readyDate || "";
      }
      let formattedReadyDate = latestReadyDateStr;
      if (latestReadyDateStr && latestReadyDateStr.includes("T")) {
        formattedReadyDate = latestReadyDateStr.split("T")[0];
      }

      // 2. Manufacturing period (max lead time)
      let maxLeadTimeDays = 0;
      associatedProjects.forEach((p) => {
        const days = parseInt(p.leadTimeDays || p.data?.leadTimeDays);
        if (!isNaN(days) && days > maxLeadTimeDays) {
          maxLeadTimeDays = days;
        }
      });
      if (maxLeadTimeDays === 0) {
        maxLeadTimeDays = parseInt(project.leadTimeDays || data.leadTimeDays) || 30;
      }

      // 3. Delivery Address
      let deliveryAddressStr = "";
      associatedProjects.forEach((p) => {
        const sData = p.data?.serviceData || {};
        const addr = sData.address || {};
        if (addr.street) {
          const parts = [
            addr.street,
            addr.house ? `д. ${addr.house}` : "",
            addr.apartment ? `кв. ${addr.apartment}` : ""
          ].filter(Boolean);
          const fullAddr = parts.join(", ");
          if (fullAddr && !deliveryAddressStr.includes(fullAddr)) {
            if (deliveryAddressStr) deliveryAddressStr += "; ";
            deliveryAddressStr += fullAddr;
          }
        }
      });
      if (!deliveryAddressStr) {
        const sData = project.data?.serviceData || data.serviceData || {};
        const addr = sData.address || {};
        if (addr.street) {
          const parts = [
            addr.street,
            addr.house ? `д. ${addr.house}` : "",
            addr.apartment ? `кв. ${addr.apartment}` : ""
          ].filter(Boolean);
          deliveryAddressStr = parts.join(", ");
        }
      }

      // 4. Floor
      let deliveryFloorVal = "";
      associatedProjects.forEach((p) => {
        const sData = p.data?.serviceData || {};
        const addr = sData.address || {};
        if (addr.floor) {
          if (!deliveryFloorVal.includes(String(addr.floor))) {
            if (deliveryFloorVal) deliveryFloorVal += ", ";
            deliveryFloorVal += String(addr.floor);
          }
        }
      });
      if (!deliveryFloorVal) {
        const sData = project.data?.serviceData || data.serviceData || {};
        const addr = sData.address || {};
        if (addr.floor) {
          deliveryFloorVal = String(addr.floor);
        }
      }

      // 5. Elevator
      let deliveryElevatorVal = "";
      associatedProjects.forEach((p) => {
        const sData = p.data?.serviceData || {};
        const addr = sData.address || {};
        if (addr.elevator && addr.elevator !== "none") {
          const elText = addr.elevator === "passenger" ? "Пассажирский" : "Грузовой";
          if (!deliveryElevatorVal.includes(elText)) {
            if (deliveryElevatorVal) deliveryElevatorVal += ", ";
            deliveryElevatorVal += elText;
          }
        }
      });
      if (!deliveryElevatorVal) {
        const sData = project.data?.serviceData || data.serviceData || {};
        const addr = sData.address || {};
        if (addr.elevator && addr.elevator !== "none") {
          deliveryElevatorVal = addr.elevator === "passenger" ? "Пассажирский" : "Грузовой";
        } else {
          deliveryElevatorVal = "Отсутствует";
        }
      }

      // 6. Delivery selected
      let deliveryFurnitureVal = "Нет";
      associatedProjects.forEach((p) => {
        const sData = p.data?.serviceData || {};
        if (sData.delivery) {
          deliveryFurnitureVal = "Да";
        }
      });
      if (deliveryFurnitureVal === "Нет") {
        const sData = project.data?.serviceData || data.serviceData || {};
        if (sData.delivery) {
          deliveryFurnitureVal = "Да";
        }
      }

      // Add comments
      let comments = `Создано из приложения Mebelev.\n`;
      if (contractNum) comments += `Договор №: ${contractNum}\n`;
      if (contractDt) comments += `Дата договора: ${contractDt}\n`;
      if (formattedReadyDate) comments += `Дата готовности: ${formattedReadyDate}\n`;
      if (data.comment) comments += `Комментарий: ${data.comment}`;
      fields.COMMENTS = comments;

      // Map dynamic fields from Project Data
      if (mapping.contractNumber && contractNum) fields[mapping.contractNumber] = contractNum;
      if (mapping.totalSum && totalS) fields[mapping.totalSum] = totalS;
      if (mapping.contractDate && contractDt) fields[mapping.contractDate] = contractDt;
      if (mapping.readyDate && readyDt) fields[mapping.readyDate] = readyDt;
      if (mapping.appReadyDate && formattedReadyDate) fields[mapping.appReadyDate] = formattedReadyDate;
      if (mapping.leadTimeDays && maxLeadTimeDays) fields[mapping.leadTimeDays] = maxLeadTimeDays;
      if (mapping.deliveryAddress && deliveryAddressStr) fields[mapping.deliveryAddress] = deliveryAddressStr;
      if (mapping.deliveryFloor && deliveryFloorVal) fields[mapping.deliveryFloor] = deliveryFloorVal;
      if (mapping.deliveryElevator && deliveryElevatorVal) fields[mapping.deliveryElevator] = deliveryElevatorVal;
      if (mapping.deliveryFurniture) fields[mapping.deliveryFurniture] = deliveryFurnitureVal;
      
      // Values from structural summary
      if (mapping.hardwareSum && computedSummary.totalHardwarePrice) {
        fields[mapping.hardwareSum] = computedSummary.totalHardwarePrice;
      }
      if (mapping.cabinetSum && computedSummary.totalMaterialsPrice) {
        fields[mapping.cabinetSum] = computedSummary.totalMaterialsPrice;
      }
      if (mapping.facadeSum && computedSummary.totalFacadePrice) {
        fields[mapping.facadeSum] = computedSummary.totalFacadePrice;
      }
      if (mapping.customFacadeSum && computedSummary.totalCustomFacadePrice) {
        fields[mapping.customFacadeSum] = computedSummary.totalCustomFacadePrice;
      }
      if (mapping.assemblySum && computedSummary.totalAssemblyPrice) {
        fields[mapping.assemblySum] = computedSummary.totalAssemblyPrice;
      }
      if (mapping.deliverySum && computedSummary.totalDeliveryPrice) {
        fields[mapping.deliverySum] = computedSummary.totalDeliveryPrice;
      }

      // Calculate new advanced synchronization fields: Product Cost and Expenses
      const parseQty = (qtyStr: any): number => {
        if (typeof qtyStr === 'number') return qtyStr;
        if (!qtyStr) return 0;
        const str = String(qtyStr).trim();
        const match = str.match(/^([\d.,]+)/);
        if (match) {
          return parseFloat(match[1].replace(',', '.')) || 0;
        }
        return 0;
      };

      const getRowPurchaseSum = (row: any) => {
        if (row.isStandardEquipment) {
          return 0;
        }
        const isKitchen = row.rawProduct?.category === "Кухонные гарнитуры" || row.rawProduct?.category === "Кухонный гарнитур" || row.sub === "Кухонные гарнитуры" || row.sub === "Кухонный гарнитур";
        if (isKitchen) {
          const qty = parseQty(row.qty);
          const pr = row.rawProduct?.purchasePrice || row.purchasePrice || 0;
          if (pr > 0) return qty * pr;
        }

        if (row.total !== undefined) {
          if (row.coef && row.coef > 0) {
            return row.total / row.coef;
          }
          return row.total;
        }
        const qty = parseQty(row.qty);
        const pr = row.rawPrice !== undefined ? row.rawPrice : (row.price || 0);
        return qty * pr;
      };

      // Collate allRows across all associated projects
      const allRows: any[] = [];
      associatedProjects.forEach((p) => {
        if (!p.data) return;
        if (p.data.summaryRows && p.data.summaryRows.length > 0) {
          allRows.push(...p.data.summaryRows.map((row: any) => ({ ...row, _project: p })));
        } else {
          // Build rows from fallback schema
          const results = p.data.results || {};
          const selectedDecor = p.data.selectedDecor || {};
          const facadeType = p.data.facadeType || {};
          const facadeCustomType = p.data.facadeCustomType || {};

          Object.entries(results).forEach(([key, r]: [string, any]) => {
            const decor = selectedDecor[key] || "Не выбран";
            const isFacade = r.type === "Фасад";
            
            allRows.push({
              type: isFacade ? "facade" : "material",
              name: isFacade ? `Фасад (${facadeCustomType[key] || "Пленка"})` : r.name || r.type,
              sub: r.category || "",
              decor: decor,
              qty: r.totalArea ? `${r.totalArea.toFixed(2)} м²` : "1 л.",
              price: r.totalPrice / (r.totalArea || 1), 
              rawPrice: r.totalPrice / (r.totalArea || 1),
              total: r.totalPrice,
              coef: 1.5, 
              _project: p,
              key: key
            });
          });

          (p.data.addedProducts || []).forEach((item: any) => {
            allRows.push({
              type: "product",
              name: item.name,
              sub: item.category || "",
              decor: "-",
              qty: `${item.quantity} шт`,
              price: item.price || 0,
              total: (item.price || 0) * (item.quantity || 1),
              coef: 1,
              _project: p,
              id: item.id
            });
          });
        }
      });

      const isFacadeOrMdfEdge = (row: any) => {
        const parentProj = row._project;
        if (parentProj?.data?.results && row.key && parentProj.data.results[row.key]) {
          const parentMat = parentProj.data.results[row.key];
          if (parentMat.type === "МДФ" || parentMat.type === "Фасад") {
            return true;
          }
        }
        const rowNameL = (row.name || "").toLowerCase();
        const subL = (row.sub || "").toLowerCase();
        const decorL = (row.decor || "").toLowerCase();
        return rowNameL.includes("мдф") || subL.includes("мдф") || decorL.includes("мдф") || rowNameL.includes("фасад") || subL.includes("фасад");
      };

      // 1. Стоимость продукции: (Корпус+Фасады) это сумма без фурнитуры (customer sales price)
      const corpPlusFacadesSum = (computedSummary.totalMaterialsPrice || 0) + (computedSummary.totalFacadePrice || 0) + (computedSummary.totalCustomFacadePrice || 0);

      // 2. Расходы на корпус
      let expenseCorp = 0;
      allRows.forEach((row) => {
        const nameL = (row.name || "").toLowerCase();
        const subL = (row.sub || "").toLowerCase();
        const type = row.type;
        
        const isLdsp = nameL.includes("лдсп") || subL.includes("лдсп");
        const isHdfOrBack = nameL.includes("хдф") || nameL.includes("двп") || nameL.includes("задняя") || subL.includes("задняя");
        const isEdge = type === "edge" || type === "product_edge" || nameL.includes("кромка");
        const isHardwareKit = row.name === "Комплект метизов" || nameL.includes("метиз");

        const belongsToCorp = isLdsp || isHdfOrBack || (isEdge && !isFacadeOrMdfEdge(row)) || (isHardwareKit && (companyType === "Салон" || companyType === "Дизайнер"));
        
        if (belongsToCorp) {
          expenseCorp += getRowPurchaseSum(row);
        }
      });

      // 3. Расходы на фасады (плитные МДФ и кромка к нему)
      let expenseFacades = 0;
      allRows.forEach((row) => {
        const nameL = (row.name || "").toLowerCase();
        const subL = (row.sub || "").toLowerCase();
        const type = row.type;
        
        const isMdf = nameL.includes("мдф") || subL.includes("мдф");
        const isEdge = type === "edge" || type === "product_edge" || nameL.includes("кромка");
        const isFacade = type === "facade" || nameL.includes("фасад");
        const isCustomFacade = isFacade && (nameL.includes("заказн") || nameL.includes("пленка") || nameL.includes("эмаль") || nameL.includes("эмалирован") || subL.includes("заказн") || subL.includes("пленка") || subL.includes("эмаль"));

        const belongsToPlitnyFacades = (isMdf && !isCustomFacade) || (isFacade && !isCustomFacade && !isEdge) || (isEdge && isFacadeOrMdfEdge(row));

        if (belongsToPlitnyFacades) {
          expenseFacades += getRowPurchaseSum(row);
        }
      });

      // 4. Расходы на фасады заказные (сумма закупки м2 из прайс листа)
      let expenseCustomFacades = 0;
      allRows.forEach((row) => {
        const nameL = (row.name || "").toLowerCase();
        const subL = (row.sub || "").toLowerCase();
        const type = row.type;
        
        const isFacade = type === "facade" || nameL.includes("фасад");
        const isCustomFacade = isFacade && (nameL.includes("заказн") || nameL.includes("пленка") || nameL.includes("эмаль") || nameL.includes("эмалирован") || subL.includes("заказн") || subL.includes("пленка") || subL.includes("эмаль"));

        if (isCustomFacade) {
          expenseCustomFacades += getRowPurchaseSum(row);
        }
      });

      // 5. Расходы фурнитура (за исключением столешниц из камня / компактламината и техники)
      let expenseHardware = 0;
      allRows.forEach((row) => {
        const nameL = (row.name || "").toLowerCase();
        const subL = (row.sub || "").toLowerCase();
        const type = row.type;
        
        const isHardwareKit = row.name === "Комплект метизов" || nameL.includes("метиз");
        const isStoneCountertop = nameL.includes("камень") || nameL.includes("компактламинат") || nameL.includes("компакт ламинат") || nameL.includes("компакт-ламинат") || nameL.includes("акрил") || nameL.includes("кварц") || subL.includes("камень") || subL.includes("компактламинат") || subL.includes("компакт ламинат") || subL.includes("компакт-ламинат");
        const isAppliance = nameL.includes("техника") || nameL.includes("духовой") || nameL.includes("варочная") || nameL.includes("вытяжка") || nameL.includes("холодильник") || nameL.includes("посудомойка") || subL.includes("техника");
        
        const isHardwareRow = type === "hardware" || type === "product" || isHardwareKit;

        if (isHardwareRow && !isStoneCountertop && !isAppliance) {
          if (isHardwareKit && (companyType === "Салон" || companyType === "Дизайнер")) {
            return;
          }
          expenseHardware += getRowPurchaseSum(row);
        }
      });

      // 6 & 7. Запас на корпус ДОП ЛИСТЫ & Запас на фасады ДОП ЛИСТЫ
      const reserveCorpExtraSheets = project.reserveCorpExtraSheets || project.data?.reserveCorpExtraSheets || 0;
      const reserveFacadesExtraSheets = project.reserveFacadesExtraSheets || project.data?.reserveFacadesExtraSheets || 0;

      // 8. Расходы столешницы камень/компактламинат
      let expenseStoneCountertops = 0;
      allRows.forEach((row) => {
        const nameL = (row.name || "").toLowerCase();
        const subL = (row.sub || "").toLowerCase();
        
        const isStoneCountertop = nameL.includes("камень") || nameL.includes("компактламинат") || nameL.includes("компакт ламинат") || nameL.includes("компакт-ламинат") || nameL.includes("акрил") || nameL.includes("кварц") || subL.includes("камень") || subL.includes("компактламинат") || subL.includes("компакт ламинат") || subL.includes("компакт-ламинат");
        
        if (isStoneCountertop) {
          expenseStoneCountertops += getRowPurchaseSum(row);
        }
      });

      // 9. Расходы техника
      let expenseAppliances = 0;
      allRows.forEach((row) => {
        const nameL = (row.name || "").toLowerCase();
        const subL = (row.sub || "").toLowerCase();
        
        const isAppliance = nameL.includes("техника") || nameL.includes("духовой") || nameL.includes("варочная") || nameL.includes("вытяжка") || nameL.includes("холодильник") || nameL.includes("посудомойка") || subL.includes("техника");
        
        if (isAppliance) {
          expenseAppliances += getRowPurchaseSum(row);
        }
      });

      // Map everything into fields
      if (mapping.corpPlusFacadesSum && corpPlusFacadesSum) fields[mapping.corpPlusFacadesSum] = Math.round(corpPlusFacadesSum);
      if (mapping.expenseCorp && expenseCorp) fields[mapping.expenseCorp] = Math.round(expenseCorp);
      if (mapping.expenseFacades && expenseFacades) fields[mapping.expenseFacades] = Math.round(expenseFacades);
      if (mapping.expenseCustomFacades && expenseCustomFacades) fields[mapping.expenseCustomFacades] = Math.round(expenseCustomFacades);
      if (mapping.expenseHardware && expenseHardware) fields[mapping.expenseHardware] = Math.round(expenseHardware);
      if (mapping.reserveCorpExtraSheets && reserveCorpExtraSheets) fields[mapping.reserveCorpExtraSheets] = reserveCorpExtraSheets;
      if (mapping.reserveFacadesExtraSheets && reserveFacadesExtraSheets) fields[mapping.reserveFacadesExtraSheets] = reserveFacadesExtraSheets;
      if (mapping.expenseStoneCountertops && expenseStoneCountertops) fields[mapping.expenseStoneCountertops] = Math.round(expenseStoneCountertops);
      if (mapping.expenseAppliances && expenseAppliances) fields[mapping.expenseAppliances] = Math.round(expenseAppliances);

      // Generate Delivery comment detail if delivery is split across multiple products
      let deliveryCommentText = "";
      if (associatedProjects.length > 1) {
        deliveryCommentText = "Доставка разбита по проектам:\n";
        associatedProjects.forEach((p) => {
          let pDelivery = 0;
          if (p.data?.summaryRows) {
            p.data.summaryRows.forEach((row: any) => {
              if (row.type === "service" && (row.name || "").toLowerCase().includes("доставка")) {
                pDelivery += row.total || 0;
              }
            });
          } else {
            const serviceData = p.data?.serviceData || {};
            pDelivery += serviceData.deliveryPrice || 0;
            if (p.data?.addedServices) {
              p.data.addedServices.forEach((item: any) => {
                if ((item.name || "").toLowerCase().includes("доставка")) {
                  const qty = parseFloat(item.quantity || item.qty || 1) || 1;
                  pDelivery += (item.price || 0) * qty;
                }
              });
            }
          }
          deliveryCommentText += `- ${p.name || p.id}: ${(pDelivery || 0).toLocaleString()} ₽\n`;
        });
      } else {
        deliveryCommentText = data.comment || project.name || "";
      }

      if (mapping.deliveryComment && deliveryCommentText) {
        fields[mapping.deliveryComment] = deliveryCommentText;
      }

      // Opportunity field
      fields.OPPORTUNITY = totalS;

      console.log("DEBUG: Sending request to Bitrix24 with fields:", fields);

      const response = await fetch("/api/bitrix24/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId,
          method: "crm.deal.add",
          fields: fields
        })
      });
      
      let resData: any;
      try {
        resData = await response.json();
      } catch (jsonErr) {
        throw new Error("Неверный формат ответа от сервера (ожидался JSON)");
      }
      if (resData.result) {
        const createdDealStr = String(resData.result);
        const createdDealNum = Number(resData.result) || resData.result;
        const collectionName = project.isSet ? "sets" : "projects";
        await fetch(`/api/db/doc/companies/${companyId}/${collectionName}/${project.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            data: {
              bitrix24DealId: createdDealStr,
              b24DealId: createdDealNum,
              ...(project.data ? {
                data: {
                  ...project.data,
                  bitrix24DealId: createdDealStr,
                  b24DealId: createdDealNum,
                }
              } : {})
            }
          })
        });

        onDealUpdated?.(project.id, createdDealStr);
        showAlert('Успешно', 'Сделка сохранена и связана с Bitrix24.');
        onClose();
      } else {
        throw new Error(resData.error_description || resData.error || "Ошибка создания сделки");
      }
    } catch (e: any) {
      console.error(e);
      showAlert('Ошибка', `Не удалось создать сделку в Bitrix24. ${e.message || ''}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      ref={modalRef}
      style={{ paddingTop: paddingTop > 0 ? `${paddingTop}px` : undefined }}
      className="fixed inset-0 bg-black/60 flex items-start justify-center z-50 p-4 backdrop-blur-sm overflow-y-auto animate-fade-in"
    >
      <div className="bg-white rounded-3xl p-8 max-w-lg w-full shadow-2xl border border-gray-50 flex flex-col max-h-[90vh]">
        <div className="flex justify-between items-center mb-6 flex-shrink-0">
          <div>
            <span className="text-[10px] uppercase font-black tracking-wider text-orange-500 bg-orange-50 px-2.5 py-1 rounded-full">
              Интеграция CRM
            </span>
            <h2 className="text-xl font-black text-gray-900 mt-2 truncate max-w-[340px]">
              {project.name}
            </h2>
          </div>
          <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 hover:bg-gray-50 rounded-xl transition-all">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto pr-1 space-y-6 py-2">
          {settings === null ? (
            <div className="py-12 flex flex-col items-center justify-center text-gray-400 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
              <span className="text-xs font-semibold">Проверка подключения Битрикс24...</span>
            </div>
          ) : !isBitrixConfigured ? (
            <div className="space-y-4">
              <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-5 text-left space-y-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <Settings className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-sm font-black text-gray-900">
                      Битрикс24 ещё не подключён
                    </h3>
                    <p className="text-xs text-gray-600 leading-relaxed">
                      Чтобы создавать сделки и прикреплять расчёты к CRM, укажите входящий вебхук Битрикс24 или установите приложение «Мебель План» на ваш портал.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      if (onOpenBitrixSettings) {
                        onOpenBitrixSettings();
                      } else if (typeof window !== "undefined") {
                        try {
                          localStorage.setItem("meb_settings_subtab", "bitrix24");
                        } catch (_) {}
                        window.dispatchEvent(new CustomEvent("meb_open_settings_bitrix24"));
                      }
                    }}
                    className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-3 px-4 rounded-xl text-xs font-black transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Settings className="w-4 h-4 shrink-0" />
                    <span>Перейти к настройкам интеграции</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInstallHelper((prev) => !prev)}
                    className="flex-1 bg-white hover:bg-gray-50 text-gray-800 border border-gray-200 py-3 px-4 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0 text-blue-600" />
                    <span>Установить приложение в Битрикс24</span>
                  </button>
                </div>
              </div>

              {showInstallHelper && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 text-left space-y-3">
                  <div className="text-xs font-black text-slate-900">
                    Установка на ваш или клиентский портал Битрикс24
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    У каждой компании в Битрикс24 свой адрес портала (<code className="bg-white px-1 py-0.5 rounded border border-slate-200">компания.bitrix24.ru</code>). Универсальная установка в 1 клик возможна только через публикацию в <b>Битрикс24.Маркет</b>, а для быстрого подключения вручную используйте адрес обработчика ниже:
                  </p>
                  <div className="bg-white p-2.5 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                    <code className="text-[11px] font-mono text-blue-700 truncate select-all">
                      {appHandlerUrl}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(appHandlerUrl).catch(() => {});
                        setCopiedHandlerUrl(true);
                        setTimeout(() => setCopiedHandlerUrl(false), 2000);
                      }}
                      className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer"
                    >
                      {copiedHandlerUrl ? "Скопировано" : "Копировать URL"}
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500">
                      Открыть установку на портале Битрикс24
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="например: mycompany.bitrix24.ru"
                        value={clientPortalInput}
                        onChange={(e) => setClientPortalInput(e.target.value)}
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      {normalizedClientPortalDomain && (
                        <a
                          href={`https://${normalizedClientPortalDomain}/devops/section/standard/`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 shrink-0"
                        >
                          <span>Открыть</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      На открывшейся странице выберите <b>Другое → Локальное приложение</b> (или <b>Входящий вебхук</b>), вставьте URL <code className="bg-white px-1 rounded">{appHandlerUrl}</code> и выдайте права <code className="bg-white px-1 rounded">crm</code> и <code className="bg-white px-1 rounded">user</code>.
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <>
              {/* Real-time parameters to sync preview */}
              <div className="bg-gray-50/50 rounded-2xl p-5 border border-gray-100 space-y-3">
                <h4 className="text-[11px] font-black uppercase tracking-wider text-gray-400">
                  Передаваемые показатели спецификации
                </h4>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="bg-white p-3 rounded-xl border border-gray-50">
                    <div className="text-gray-400 font-medium">Номер договора</div>
                    <div className="font-extrabold text-gray-900 mt-1">
                      {project.contractNumber || project.data?.contractNumber || "—"}
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-gray-50">
                    <div className="text-gray-400 font-medium">Сумма договора</div>
                    <div className="font-extrabold text-emerald-600 mt-1 tabular-nums">
                      {(project.totalPrice || project.data?.totalSum || computedSummary.totalOverall || 0).toLocaleString()} ₽
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-gray-50">
                    <div className="text-gray-400 font-medium">Корпус (ЛДСП/ХДФ)</div>
                    <div className="font-bold text-gray-800 mt-1 tabular-nums">
                      {(computedSummary.totalMaterialsPrice || 0).toLocaleString()} ₽
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-gray-50">
                    <div className="text-gray-400 font-medium font-bold text-gray-800">Фурнитура</div>
                    <div className="font-bold text-gray-800 mt-1 tabular-nums">
                      {(computedSummary.totalHardwarePrice || 0).toLocaleString()} ₽
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-gray-50">
                    <div className="text-gray-400 font-medium">Плитные фасады</div>
                    <div className="font-bold text-gray-800 mt-1 tabular-nums">
                      {(computedSummary.totalFacadePrice || 0).toLocaleString()} ₽
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-gray-50">
                    <div className="text-gray-400 font-medium">Заказные фасады</div>
                    <div className="font-bold text-gray-800 mt-1 tabular-nums">
                      {(computedSummary.totalCustomFacadePrice || 0).toLocaleString()} ₽
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-gray-50">
                    <div className="text-gray-400 font-medium">Монтаж и сборка</div>
                    <div className="font-bold text-gray-800 mt-1 tabular-nums">
                      {(computedSummary.totalAssemblyPrice || 0).toLocaleString()} ₽
                    </div>
                  </div>
                  <div className="bg-white p-3 rounded-xl border border-gray-50">
                    <div className="text-gray-400 font-medium">Доставка</div>
                    <div className="font-bold text-gray-800 mt-1 tabular-nums">
                      {(computedSummary.totalDeliveryPrice || 0).toLocaleString()} ₽
                    </div>
                  </div>
                </div>
                {associatedProjects.length > 1 && (
                  <div className="mt-2 text-[10px] text-orange-600 font-semibold bg-orange-50/50 p-2.5 rounded-xl border border-orange-100">
                    Для комплекта доставка разделена индивидуально по {associatedProjects.length} проектам и передается детализированным комментарием!
                  </div>
                )}
              </div>

              <div className="flex gap-2 p-1 bg-gray-50 rounded-xl relative">
                <button
                  onClick={() => setMode('link')}
                  disabled={!!activeDealId}
                  className={cn(
                    "flex-1 py-2.5 rounded-lg text-xs font-black transition-all",
                    mode === 'link' ? "bg-white text-gray-900 shadow-sm border border-gray-100/10" : "text-gray-500 hover:text-gray-800",
                    activeDealId && "opacity-50 cursor-not-allowed"
                  )}
                >
                  Связать с существующей
                </button>
                <button
                  onClick={() => setMode('create')}
                  disabled={!!activeDealId}
                  className={cn(
                    "flex-1 py-2.5 rounded-lg text-xs font-black transition-all",
                    mode === 'create' ? "bg-white text-gray-900 shadow-sm border border-gray-100/10" : "text-gray-500 hover:text-gray-800",
                    activeDealId && "opacity-50 cursor-not-allowed"
                  )}
                >
                  Создать новую сделку
                </button>
              </div>

              <div>
                {activeDealId ? (
                  <div className="bg-emerald-50/70 p-6 rounded-2xl border border-emerald-200/80 text-center space-y-4 shadow-xs">
                    <div className="flex items-center justify-center gap-2 text-emerald-800 font-black text-sm">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      <span>Проект автоматически связан со сделкой Bitrix24!</span>
                    </div>
                    <div className="text-xs text-emerald-700 font-bold">
                      Идентификатор в CRM: <span className="font-mono bg-white px-2 py-0.5 rounded border border-emerald-200 text-slate-800">#{activeDealId}</span>
                    </div>

                    {/* Primary Action Button: Send Specification & Product Rows directly into this Deal */}
                    <button
                      type="button"
                      disabled={isUpdatingExisting}
                      onClick={handleUpdateExistingDeal}
                      className="w-full bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 text-white py-3.5 px-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/25 cursor-pointer hover:scale-[1.01] active:scale-[0.99]"
                    >
                      {isUpdatingExisting ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Отправка данных в сделку #{activeDealId}...</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-4 h-4" />
                          <span>Отправить спецификацию и товары в сделку #{activeDealId}</span>
                        </>
                      )}
                    </button>

                    {(() => {
                      const bUrl = settings?.webhookUrl?.split('/rest/')[0];
                      if (!bUrl) return null;
                      return (
                        <a 
                          href={`${bUrl}/crm/deal/details/${activeDealId}/`} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-blue-600 font-extrabold text-xs hover:underline bg-white px-4 py-2 rounded-xl shadow-xs border border-gray-100"
                        >
                          Открыть сделку в CRM <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      );
                    })()}

                    {/* Direct CRM Timeline & Notification Actions */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 text-left">
                      <button
                        type="button"
                        onClick={() => setShowPhotoReport(true)}
                        className="p-2.5 bg-white hover:bg-blue-50/80 border border-blue-200/80 rounded-xl text-blue-800 transition-all flex flex-col items-center justify-center gap-1 text-center shadow-2xs group cursor-pointer"
                        title="Сдать фотоотчет монтажа в таймлайн сделки Битрикс24"
                      >
                        <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                          <Camera className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-bold text-[10px] leading-tight">Фотоотчет</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowReclamation(true)}
                        className="p-2.5 bg-white hover:bg-rose-50/80 border border-rose-200/80 rounded-xl text-rose-800 transition-all flex flex-col items-center justify-center gap-1 text-center shadow-2xs group cursor-pointer"
                        title="Зафиксировать рекламацию и создать задачу в Битрикс24"
                      >
                        <div className="w-7 h-7 rounded-lg bg-rose-100 text-rose-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                          <AlertOctagon className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-bold text-[10px] leading-tight">Рекламация</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowB2BChat(true)}
                        className="p-2.5 bg-white hover:bg-emerald-50/80 border border-emerald-200/80 rounded-xl text-emerald-800 transition-all flex flex-col items-center justify-center gap-1 text-center shadow-2xs group cursor-pointer"
                        title="Сквозной B2B-чат между Салоном и Фабрикой"
                      >
                        <div className="w-7 h-7 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                          <MessageSquare className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-bold text-[10px] leading-tight">B2B-Чат</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowNotification(true)}
                        className="p-2.5 bg-white hover:bg-indigo-50/80 border border-indigo-200/80 rounded-xl text-indigo-800 transition-all flex flex-col items-center justify-center gap-1 text-center shadow-2xs group cursor-pointer"
                        title="Отправить мгновенное уведомление в колокольчик (im.notify)"
                      >
                        <div className="w-7 h-7 rounded-lg bg-indigo-100 text-indigo-600 flex items-center justify-center group-hover:scale-110 transition-transform">
                          <Bell className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-bold text-[10px] leading-tight">Оповестить</span>
                      </button>
                    </div>

                    <div className="pt-2 border-t border-emerald-200/60 flex items-center justify-between">
                      <span className="text-[10px] text-emerald-700 font-medium">Сделка привязана автоматически</span>
                      <button
                        onClick={async () => {
                          try {
                            const collectionName = project.isSet ? "sets" : "projects";
                            await fetch(`/api/db/doc/companies/${companyId}/${collectionName}/${project.id}`, {
                              method: "PATCH",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                data: {
                                  bitrix24DealId: null,
                                  b24DealId: null,
                                  dealId: null,
                                  ...(project.data ? {
                                    data: {
                                      ...project.data,
                                      bitrix24DealId: null,
                                      b24DealId: null,
                                      dealId: null,
                                    }
                                  } : {})
                                }
                              })
                            });
                            onDealUpdated?.(project.id, null);
                            showAlert('Успешно', 'Связь со сделкой удалена.');
                            onClose();
                          } catch (e) {
                            showAlert('Ошибка', 'Не удалось удалить связь со сделкой.');
                          }
                        }}
                        className="text-red-500 hover:text-red-700 text-[10px] font-black tracking-wider uppercase cursor-pointer"
                      >
                        Отвязать сделку
                      </button>
                    </div>
                  </div>
                ) : mode === 'link' ? (
                  <div className="space-y-4">
                    <div>
                      <label className="block text-[10px] font-black uppercase tracking-wider text-gray-400 mb-2">
                        ID сделки или Ссылка
                      </label>
                      <input
                        type="text"
                        placeholder="Пример: 15478 или ссылка на страницу CRM"
                        value={dealId}
                        onChange={(e) => setDealId(e.target.value)}
                        className="w-full px-4 py-3 bg-gray-50 border border-gray-100 focus:ring-2 focus:ring-blue-500 focus:bg-white rounded-xl outline-none font-bold text-xs transition-all"
                      />
                    </div>
                    <button
                      onClick={handleLinkDeal}
                      disabled={isLoading || !dealId.trim()}
                      className="w-full bg-blue-600 hover:bg-blue-700 text-white py-3.5 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-500/10"
                    >
                      {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Link className="w-4 h-4" />}
                      Связать проект со сделкой
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={handleCreateNewDeal}
                    disabled={isLoading}
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-4 rounded-xl text-xs font-black transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/10"
                  >
                    {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                    Создать новую сделку Битрикс24
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {showPhotoReport && (
          <BitrixPhotoReportModal
            dealId={project.bitrix24DealId}
            dealTitle={project.name}
            companyId={companyId}
            onClose={() => setShowPhotoReport(false)}
            showAlert={showAlert}
          />
        )}

        {showReclamation && (
          <BitrixReclamationModal
            dealId={project.bitrix24DealId}
            dealTitle={project.name}
            companyId={companyId}
            onClose={() => setShowReclamation(false)}
            showAlert={showAlert}
          />
        )}

        {showNotification && (
          <BitrixNotificationModal
            dealId={project.bitrix24DealId}
            dealTitle={project.name}
            companyId={companyId}
            onClose={() => setShowNotification(false)}
            showAlert={showAlert}
          />
        )}

        {showB2BChat && (
          <B2BOrderChatModal
            orderId={project.id}
            orderName={project.name}
            currentCompanyId={companyId}
            currentCompanyName={companyType === "Производство" ? "Производство" : "Салон"}
            currentCompanyType={companyType || "Салон"}
            partnerCompanyId={project.manufacturerId || project.originalSalonId}
            partnerCompanyName={project.manufacturerName || project.originalSalonName || "Партнер"}
            partnerDealId={project.bitrix24DealId}
            currentDealId={project.bitrix24DealId}
            onClose={() => setShowB2BChat(false)}
            showAlert={showAlert}
          />
        )}
      </div>
    </div>
  );
};
