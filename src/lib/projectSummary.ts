export interface ProjectSummaryResult {
  totalMaterialsPrice: number;
  totalHardwarePrice: number;
  totalServicesPrice: number;
  totalDeliveryPrice: number;
  totalAssemblyPrice: number;
  totalFacadePrice: number;
  totalCustomFacadePrice: number;
  totalProductionPrice: number;
  totalOutsourcedSupplierCost: number;
  totalOutsourcedClientPrice: number;
  totalOverall: number;
  materials: any[];
  hardware: any[];
  services: any[];
  outsourcedItems: any[];
}

export function buildProjectsSummary(
  projects: any[],
  options?: { useSeparateDelivery?: boolean; outsourcedItems?: any[] }
): ProjectSummaryResult {
  const useSeparateDelivery = options?.useSeparateDelivery ?? false;

  let totalMaterialsPrice = 0;
  let totalHardwarePrice = 0;
  let totalServicesPrice = 0;
  let totalDeliveryPrice = 0;
  let totalAssemblyPrice = 0;
  let totalFacadePrice = 0;
  let totalCustomFacadePrice = 0;
  let totalOutsourcedSupplierCost = 0;
  let totalOutsourcedClientPrice = 0;

  const materials: any[] = [];
  const hardware: any[] = [];
  const services: any[] = [];
  const outsourcedItems: any[] = [];

  const outsourcedSet = new Map();
  if (options?.outsourcedItems) {
    options.outsourcedItems.forEach(item => {
      outsourcedSet.set(item.id || item.name, item);
    });
  }

  (projects || []).forEach((p) => {
    if (!p) return;
    const pData = p.data || p;
    const rows = pData?.summaryRows || p?.summaryRows;

    const pOutsourced = pData?.outsourcedItems || p?.outsourcedItems || [];
    pOutsourced.forEach((item: any) => {
      if (!outsourcedSet.has(item.id || item.name)) {
        outsourcedSet.set(item.id || item.name, { ...item, projectName: p.name });
      }
    });

    if (Array.isArray(rows) && rows.length > 0) {
      rows.forEach((row: any) => {
        if (!row) return;
        const rowNameLower = (row.name || "").toLowerCase();
        const rowAmount = Math.round(
          row.netPaid !== undefined && row.netPaid !== null
            ? Number(row.netPaid)
            : Number(row.total || 0)
        );

        if (
          row.type === "product" ||
          row.type === "product_edge" ||
          row.type === "hardware"
        ) {
          if (row.name === "Комплект метизов") {
            totalMaterialsPrice += rowAmount;
            materials.push({ ...row, total: rowAmount, projectName: p.name });
          } else {
            totalHardwarePrice += rowAmount;
            hardware.push({ ...row, total: rowAmount, projectName: p.name });
          }
        } else if (row.type === "service") {
          if (rowNameLower.includes("доставка") || rowNameLower.includes("доставк")) {
            if (useSeparateDelivery) {
              totalServicesPrice += rowAmount;
              services.push({ ...row, total: rowAmount, projectName: p.name });
            } else {
              totalDeliveryPrice += rowAmount;
            }
          } else if (
            rowNameLower.includes("сборк") ||
            rowNameLower.includes("монтаж")
          ) {
            totalAssemblyPrice += rowAmount;
          } else {
            totalServicesPrice += rowAmount;
            services.push({ ...row, total: rowAmount, projectName: p.name });
          }
        } else if (
          row.type === "facade" ||
          (row.type !== "edge" && rowNameLower.includes("фасад"))
        ) {
          if (rowNameLower.includes("заказн") || row.isCustomFacade) {
            totalCustomFacadePrice += rowAmount;
          } else {
            totalFacadePrice += rowAmount;
          }
          materials.push({ ...row, total: rowAmount, projectName: p.name });
        } else {
          totalMaterialsPrice += rowAmount;
          materials.push({ ...row, total: rowAmount, projectName: p.name });
        }
      });
    } else if (pData) {
      // Fallback for older projects without summaryRows
      const results = pData.results || {};
      const selectedDecor = pData.selectedDecor || {};
      const edgeToEdge = pData.edgeToEdge || {};
      const edgeThickness = pData.edgeThickness || {};
      const edgeDecor = pData.edgeDecor || {};

      Object.entries(results).forEach(([key, r]: [string, any]) => {
        if (!r) return;
        const rPrice = Number(r.totalPrice || 0);
        const rNameLower = String(r.name || r.type || "").toLowerCase();
        if (rNameLower.includes("фасад")) {
          if (rNameLower.includes("заказн")) {
            totalCustomFacadePrice += rPrice;
          } else {
            totalFacadePrice += rPrice;
          }
        } else {
          totalMaterialsPrice += rPrice;
        }
        materials.push({
          projectName: p.name,
          name: r.name || r.type,
          category: r.category,
          brand: (selectedDecor[key] || "Не указан").split("|")[0],
          decor: selectedDecor[key] || "Не указан",
          qty: r.area
            ? `${Number(r.area).toFixed(2)} м²`
            : r.details?.length
            ? `Деталей: ${r.details.length}`
            : "1 шт",
          total: rPrice,
          type: rNameLower.includes("фасад") ? "facade" : "material",
        });

        if (r.details) {
          let edgeLen = 0;
          if (edgeToEdge[key] || r.type === "Фасад") {
            edgeLen =
              r.details.reduce(
                (sum: number, d: any) => sum + (d.width + d.height) * 2,
                0
              ) / 1000;
          } else {
            edgeLen =
              r.details.reduce((sum: number, d: any) => {
                const s = d.edgeSides || {
                  top: false,
                  bottom: false,
                  left: false,
                  right: false,
                };
                let sideLen = 0;
                if (s.top) sideLen += d.width;
                if (s.bottom) sideLen += d.width;
                if (s.left) sideLen += d.height;
                if (s.right) sideLen += d.height;
                return sum + sideLen;
              }, 0) / 1000;
          }
          if (edgeLen > 0) {
            materials.push({
              projectName: p.name,
              name: "Кромка",
              decor: edgeDecor[key] || "По умолчанию",
              sub: `${edgeThickness[key] || "0.4"} мм`,
              qty: `${Math.ceil(edgeLen)} м`,
              total: 0,
              type: "edge",
            });
          }
        }
      });

      (pData.addedProducts || []).forEach((item: any) => {
        const qty = parseFloat(item.quantity || item.qty || 1) || 1;
        const itemTotal = Math.round((Number(item.price || 0)) * qty);
        totalHardwarePrice += itemTotal;
        hardware.push({ ...item, qty, total: itemTotal, projectName: p.name });
      });

      (pData.addedServices || []).forEach((item: any) => {
        const qty = parseFloat(item.quantity || item.qty || 1) || 1;
        const itemTotal = Math.round((Number(item.price || 0)) * qty);
        const rowNameLower = (item.name || "").toLowerCase();
        if (rowNameLower.includes("доставка") || rowNameLower.includes("доставк")) {
          if (useSeparateDelivery) {
            totalServicesPrice += itemTotal;
            services.push({ ...item, qty, total: itemTotal, projectName: p.name });
          } else {
            totalDeliveryPrice += itemTotal;
          }
        } else if (
          rowNameLower.includes("сборк") ||
          rowNameLower.includes("монтаж")
        ) {
          totalAssemblyPrice += itemTotal;
        } else {
          totalServicesPrice += itemTotal;
          services.push({ ...item, qty, total: itemTotal, projectName: p.name });
        }
      });

      const serviceData = pData.serviceData || {};
      if (useSeparateDelivery) {
        if (serviceData.deliveryPrice) {
          totalServicesPrice += Number(serviceData.deliveryPrice);
          services.push({
            name: "Доставка",
            total: Number(serviceData.deliveryPrice),
            price: Number(serviceData.deliveryPrice),
            projectName: p.name,
            qty: 1,
          });
        }
      } else {
        totalDeliveryPrice += Number(serviceData.deliveryPrice || 0);
      }

      if (serviceData.assemblyPrice) {
        totalAssemblyPrice += Number(serviceData.assemblyPrice);
      }
    }
  });

  outsourcedSet.forEach((item) => {
    const qty = parseFloat(item.qty || item.quantity || 1) || 1;
    const supCost = Number(item.supplierCost || item.supplierCostPerUnit || 0) * qty;
    const clPrice = Number(item.clientPrice || item.clientPricePerUnit || item.price || 0) * qty;
    totalOutsourcedSupplierCost += supCost;
    totalOutsourcedClientPrice += clPrice;
    outsourcedItems.push({ ...item, qty, totalSupplierCost: supCost, totalClientPrice: clPrice });
  });

  const totalProductionPrice =
    totalMaterialsPrice + totalFacadePrice + totalCustomFacadePrice;

  let overall =
    totalProductionPrice +
    totalHardwarePrice +
    totalServicesPrice +
    totalDeliveryPrice +
    totalAssemblyPrice +
    totalOutsourcedClientPrice;

  const sumOfProjectTotals = (projects || []).reduce(
    (sum, p) => sum + Number(p?.totalPrice || p?.data?.totalPrice || 0),
    0
  );

  if (
    !(projects || []).every(
      (p) =>
        (p?.data?.summaryRows && p.data.summaryRows.length > 0) ||
        (p?.summaryRows && p.summaryRows.length > 0)
    ) &&
    sumOfProjectTotals > overall
  ) {
    overall = sumOfProjectTotals;
  }

  return {
    totalMaterialsPrice,
    totalHardwarePrice,
    totalServicesPrice,
    totalDeliveryPrice,
    totalAssemblyPrice,
    totalFacadePrice,
    totalCustomFacadePrice,
    totalProductionPrice,
    totalOutsourcedSupplierCost,
    totalOutsourcedClientPrice,
    totalOverall: overall,
    materials,
    hardware,
    services,
    outsourcedItems,
  };
}
