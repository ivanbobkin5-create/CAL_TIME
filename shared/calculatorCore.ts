/**
 * Shared Furniture Calculator Core
 * Used by BOTH the React frontend (src/App.tsx) and the Node.js backend (/api/mcp).
 * Pure TypeScript with zero browser/DOM/React dependencies.
 */

export type CalcMethodMode = "area" | "sheet" | "coefficients";
export type AreaCalcBasis = "material_volume" | "finished_parts";
export type CustomerPriceRole = "retail" | "wholesale" | "designer";

export interface SharedDetail {
  id: string;
  type: string;
  name: string;
  height: number;
  edgeProc: string;
  width: number;
  thickness: number;
  qty: number;
  color: string;
  area: number;
  edgeLength: number;
  edgeSides?: {
    top: boolean;
    bottom: boolean;
    left: boolean;
    right: boolean;
  };
  packedX?: number;
  packedY?: number;
  label?: string;
  rotated?: boolean;
  canRotate?: boolean;
  manuallyRotated?: boolean;
  origWidth?: number;
  origHeight?: number;
  oversized?: boolean;
  edgeThicknessOverride?: string;
  edgeDecorOverride?: string;
}

export interface SharedSheetConfig {
  width: number;
  height: number;
  name?: string;
  thickness?: string | number;
}

export interface SharedMaterialWorkCost {
  retail?: number;
  salon?: number;
  designer?: number;
  salons?: Record<string, number>;
}

export interface SharedBrandCoefficient {
  categoryId: string;
  brand: string;
  retail: number;
  wholesale: number;
  designer: number;
  standardSalon?: number;
  salonCoeffs?: Record<string, number>;
}

export interface SharedFacadeSettings {
  displayName?: string;
  minOrderVolume?: number;
  categories?: Array<{ id: string; name: string }>;
  millings?: Array<{ id: string; name: string }>;
  priceGrid?: Record<string, number>;
  thicknessGrid?: Record<string, number>;
  thicknessPrices?: Record<string, number>;
}

export interface SharedProductionConfig {
  ldspBrands?: Array<{
    id?: string;
    brand: string;
    type?: string;
    width?: number;
    height?: number;
    thicknesses?: string[];
  }>;
  facadeSettings?: SharedFacadeSettings;
  enamelSettings?: SharedFacadeSettings;
  extraFacadeTypes?: Array<{
    id?: string;
    displayName: string;
    settings?: SharedFacadeSettings;
  }>;
  salonCoefficients?: Record<string, Record<string, number>>;
  specialConditionIds?: string[];
  standardCoefficients?: Record<string, number>;
  brandCoefficients?: SharedBrandCoefficient[];
  clientCalcModesEnabled?: boolean;
  clientCalcModes?: {
    retail?: CalcMethodMode;
    salon?: CalcMethodMode;
    designer?: CalcMethodMode;
    custom?: Record<string, CalcMethodMode>;
  };
  priorityCalcModes?: {
    retail?: CalcMethodMode;
    salon?: CalcMethodMode;
    designer?: CalcMethodMode;
    custom?: Record<string, CalcMethodMode>;
  };
  areaCalculationBasis?: AreaCalcBasis;
  clientAreaCalcBasis?: {
    retail?: AreaCalcBasis;
    salon?: AreaCalcBasis;
    designer?: AreaCalcBasis;
    custom?: Record<string, AreaCalcBasis>;
  };
  areaWorkCosts?: Record<string, SharedMaterialWorkCost>;
  sheetWorkCosts?: Record<string, SharedMaterialWorkCost>;
  materialMarkupPercent?: number;
  prices?: Record<string, number>;
}

export interface SharedGeneralSettings {
  calcMode?: CalcMethodMode;
  defaultCuttingType?: "nesting" | "saw";
  trimming?: number;
  sawKerf?: number;
  coefficients?: {
    retail?: Record<string, any>;
    wholesale?: Record<string, any>;
    designer?: Record<string, any>;
    products?: Record<string, number>;
  };
  assemblyPercentage?: number;
  assemblyPercentages?: Record<string, number>;
  minAssemblyPrice?: number;
  hardwareKitPrice?: number | Record<string, number>;
  deliveryTariffs?: any;
  companyInfo?: Record<string, any>;
}

export interface CompanyPricingContext {
  companyId: string;
  companyName?: string;
  companyType?: string;
  general: SharedGeneralSettings;
  production: SharedProductionConfig;
  prices: Record<string, number>;
  edgePrices: Record<string, number>;
  catalogProducts?: Array<{
    id: string;
    name: string;
    category?: string;
    brand?: string;
    manufacturer?: string;
    price?: number;
    purchasePrice?: number;
    unit?: string;
  }>;
}

// ---------------------------------------------------------------------------
// 1. PURE CORE FUNCTIONS (shared between Frontend App.tsx and Backend MCP)
// ---------------------------------------------------------------------------

export const resolveMaterialPrice = (
  decor: string,
  thickness: string | number,
  prices: Record<string, number> | null | undefined,
): number => {
  if (!decor || !prices) return 0;
  const thickStr = String(thickness || "16");

  if (thickStr === "16") {
    const keysToCheck = [
      decor,
      decor.replace(" ", "|"),
      decor.replace(/ /g, "|"),
    ];
    for (const key of keysToCheck) {
      if (prices[key] !== undefined && prices[key] !== null && prices[key] !== 0) {
        return Number(prices[key]) || 0;
      }
    }
    return 0;
  }

  const keysToCheck = [
    `${decor}|${thickStr}`,
    `${decor.replace(" ", "|")}|${thickStr}`,
    `${decor.replace(/ /g, "|")}|${thickStr}`,
  ];
  for (const key of keysToCheck) {
    if (prices[key] !== undefined && prices[key] !== null && prices[key] !== 0) {
      return Number(prices[key]) || 0;
    }
  }
  return 0;
};

export const getCleanCategoryName = (category: string): string => {
  if (!category) return "";
  const cat = category.toLowerCase().trim();
  if (cat === "c1" || cat === "e1" || cat === "1") return "Категория 1";
  if (cat === "c2" || cat === "e2" || cat === "2") return "Категория 2";
  if (cat === "c3" || cat === "e3" || cat === "3") return "Категория 3";
  if (cat === "c4" || cat === "4") return "Категория 4";
  if (cat === "c5" || cat === "5") return "Категория 5";
  if (/^[ce]\d+$/i.test(category)) {
    return `Категория ${category.replace(/^[ceCE]/, "")}`;
  }
  return category;
};

export const getCleanMillingName = (milling: string): string => {
  if (!milling) return "";
  const mill = milling.toLowerCase().trim();
  if (mill === "m1" || mill === "em1" || mill === "мыло") return "Фрезеровка мыло";
  if (mill === "m2" || mill === "em2" || mill === "фрезеровка тип 1") return "Фрезеровка тип 1";
  if (mill === "m3" || mill === "фрезеровка тип 2") return "Фрезеровка тип 2";
  if (mill === "m4" || mill === "фрезеровка тип 3") return "Фрезеровка тип 3";
  if (mill === "m5" || mill === "фрезеровка тип 4") return "Фрезеровка тип 4";
  if (/^[em]\d+$/i.test(milling)) {
    const numPart = milling.replace(/^[a-zA-Z]+/, "");
    if (numPart === "1") {
      return "Фрезеровка мыло";
    }
    return `Фрезеровка ТИП ${numPart}`;
  }
  if (!/^фрезеровка/i.test(mill)) {
    return `Фрезеровка ${milling}`;
  }
  return milling;
};

/**
 * Optimized Packing Algorithm with 'First Fit' across all sheets.
 * Supports both 'saw' (shelf packing) and 'nesting' (MaxRects BSSF).
 */
export const packDetails = <T extends SharedDetail>(
  details: T[],
  sheetWidth: number,
  sheetHeight: number,
  kerf: number = 4,
  allowRotation: boolean = false,
  mode: "nesting" | "saw" = "saw",
  isTextureAligned: boolean = false,
): T[][] => {
  const sheets: T[][] = [];

  const isSheetLandscape = sheetWidth >= sheetHeight;
  const preprocessedDetails: T[] = details.map((d) => {
    const base: T = {
      ...d,
      origWidth: d.origWidth ?? d.width,
      origHeight: d.origHeight ?? d.height,
    };
    const isLongAxisMismatch =
      (isSheetLandscape && base.height > base.width) ||
      (!isSheetLandscape && base.width > base.height);
    if (!isTextureAligned && !base.manuallyRotated && isLongAxisMismatch) {
      return {
        ...base,
        width: base.height,
        height: base.width,
        rotated: !base.rotated,
      };
    }
    return base;
  });

  const sortedDetails = [...preprocessedDetails].sort((a, b) => {
    const areaA = a.width * a.height;
    const areaB = b.width * b.height;
    if (areaB !== areaA) return areaB - areaA;
    const maxDimA = Math.max(a.width, a.height);
    const maxDimB = Math.max(b.width, b.height);
    return maxDimB - maxDimA;
  });

  if (mode === "saw") {
    interface Shelf {
      y: number;
      height: number;
      usedX: number;
    }
    const sheetShelves: Shelf[][] = [];

    for (const detail of sortedDetails) {
      let placed = false;
      const lockTextureDirection = Boolean(isTextureAligned);
      const physicallyMustRotate =
        (detail.width + kerf > sheetWidth || detail.height + kerf > sheetHeight) &&
        detail.height + kerf <= sheetWidth &&
        detail.width + kerf <= sheetHeight;
      const canRotateDetail =
        physicallyMustRotate ||
        (detail.manuallyRotated
          ? false
          : lockTextureDirection
            ? false
            : allowRotation || Boolean(detail.canRotate));

      for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
        const shelves = sheetShelves[sIdx];
        for (const shelf of shelves) {
          const normalFits = detail.height <= shelf.height && shelf.usedX + detail.width + kerf <= sheetWidth;
          if (normalFits) {
            sheets[sIdx].push({
              ...detail,
              width: detail.width,
              height: detail.height,
              packedX: shelf.usedX,
              packedY: shelf.y,
              label: `${detail.width}x${detail.height}`,
              rotated: Boolean(detail.rotated),
            });
            shelf.usedX += detail.width + kerf;
            placed = true;
            break;
          }

          const rotatedFits =
            canRotateDetail && detail.width <= shelf.height && shelf.usedX + detail.height + kerf <= sheetWidth;
          if (rotatedFits) {
            sheets[sIdx].push({
              ...detail,
              width: detail.height,
              height: detail.width,
              packedX: shelf.usedX,
              packedY: shelf.y,
              label: `${detail.height}x${detail.width}`,
              rotated: !detail.rotated,
            });
            shelf.usedX += detail.height + kerf;
            placed = true;
            break;
          }
        }
        if (placed) break;

        const lastShelf = shelves[shelves.length - 1];
        const nextY = lastShelf ? lastShelf.y + lastShelf.height + kerf : 0;

        const normalFitsNew = nextY + detail.height + kerf <= sheetHeight && detail.width + kerf <= sheetWidth;
        if (normalFitsNew) {
          const newShelf = { y: nextY, height: detail.height, usedX: detail.width + kerf };
          shelves.push(newShelf);
          sheets[sIdx].push({
            ...detail,
            width: detail.width,
            height: detail.height,
            packedX: 0,
            packedY: nextY,
            label: `${detail.width}x${detail.height}`,
            rotated: Boolean(detail.rotated),
          });
          placed = true;
          break;
        }

        const rotatedFitsNew =
          canRotateDetail && nextY + detail.width + kerf <= sheetHeight && detail.height + kerf <= sheetWidth;
        if (rotatedFitsNew) {
          const newShelf = { y: nextY, height: detail.width, usedX: detail.height + kerf };
          shelves.push(newShelf);
          sheets[sIdx].push({
            ...detail,
            width: detail.height,
            height: detail.width,
            packedX: 0,
            packedY: nextY,
            label: `${detail.height}x${detail.width}`,
            rotated: !detail.rotated,
          });
          placed = true;
          break;
        }
      }

      if (!placed) {
        const normalFitsNewSheet = detail.width + kerf <= sheetWidth && detail.height + kerf <= sheetHeight;
        if (normalFitsNewSheet) {
          sheets.push([
            {
              ...detail,
              width: detail.width,
              height: detail.height,
              packedX: 0,
              packedY: 0,
              label: `${detail.width}x${detail.height}`,
              rotated: Boolean(detail.rotated),
            },
          ]);
          sheetShelves.push([{ y: 0, height: detail.height, usedX: detail.width + kerf }]);
          placed = true;
        } else {
          const rotatedFitsNewSheet =
            canRotateDetail && detail.height + kerf <= sheetWidth && detail.width + kerf <= sheetHeight;
          if (rotatedFitsNewSheet) {
            sheets.push([
              {
                ...detail,
                width: detail.height,
                height: detail.width,
                packedX: 0,
                packedY: 0,
                label: `${detail.height}x${detail.width}`,
                rotated: !detail.rotated,
              },
            ]);
            sheetShelves.push([{ y: 0, height: detail.width, usedX: detail.height + kerf }]);
            placed = true;
          }
        }
        if (!placed) {
          const flipOversized =
            !isTextureAligned &&
            !detail.manuallyRotated &&
            ((isSheetLandscape && detail.height > detail.width) ||
              (!isSheetLandscape && detail.width > detail.height));
          const ovW = flipOversized ? detail.height : detail.width;
          const ovH = flipOversized ? detail.width : detail.height;
          sheets.push([
            {
              ...detail,
              width: ovW,
              height: ovH,
              packedX: 0,
              packedY: 0,
              label: `${ovW}x${ovH}`,
              rotated: flipOversized ? !detail.rotated : Boolean(detail.rotated),
              oversized: true,
            },
          ]);
          sheetShelves.push([{ y: 0, height: ovH, usedX: ovW + kerf }]);
          placed = true;
        }
      }
    }
  } else {
    interface Rect {
      x: number;
      y: number;
      w: number;
      h: number;
    }

    const pruneFreeList = (freeRects: Rect[]) => {
      for (let i = 0; i < freeRects.length; i++) {
        for (let j = i + 1; j < freeRects.length; j++) {
          const a = freeRects[i];
          const b = freeRects[j];
          if (b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h) {
            freeRects.splice(j, 1);
            j--;
          } else if (a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h) {
            freeRects.splice(i, 1);
            i--;
            break;
          }
        }
      }
    };

    const splitFreeRect = (freeRects: Rect[], placed: Rect): Rect[] => {
      const newRects: Rect[] = [];
      for (let i = 0; i < freeRects.length; i++) {
        const r = freeRects[i];
        if (
          placed.x < r.x + r.w &&
          placed.x + placed.w > r.x &&
          placed.y < r.y + r.h &&
          placed.y + placed.h > r.y
        ) {
          if (placed.x > r.x && placed.x < r.x + r.w) {
            newRects.push({ x: r.x, y: r.y, w: placed.x - r.x, h: r.h });
          }
          if (placed.x + placed.w < r.x + r.w) {
            newRects.push({
              x: placed.x + placed.w,
              y: r.y,
              w: r.x + r.w - (placed.x + placed.w),
              h: r.h,
            });
          }
          if (placed.y > r.y && placed.y < r.y + r.h) {
            newRects.push({ x: r.x, y: r.y, w: r.w, h: placed.y - r.y });
          }
          if (placed.y + placed.h < r.y + r.h) {
            newRects.push({
              x: r.x,
              y: placed.y + placed.h,
              w: r.w,
              h: r.y + r.h - (placed.y + placed.h),
            });
          }
        } else {
          newRects.push(r);
        }
      }
      pruneFreeList(newRects);
      return newRects;
    };

    const sheetFreeRects: Rect[][] = [];

    for (const detail of sortedDetails) {
      let placed = false;
      const lockTextureDirection = Boolean(isTextureAligned);
      const physicallyMustRotate =
        (detail.width + kerf > sheetWidth || detail.height + kerf > sheetHeight) &&
        detail.height + kerf <= sheetWidth &&
        detail.width + kerf <= sheetHeight;
      const canRotateDetail =
        physicallyMustRotate ||
        (detail.manuallyRotated
          ? false
          : lockTextureDirection
            ? false
            : allowRotation || Boolean(detail.canRotate));

      for (let sIdx = 0; sIdx < sheets.length; sIdx++) {
        const freeRects = sheetFreeRects[sIdx];
        let bestRect: Rect | null = null;
        let bestRotated = false;
        let bestShortSide = Infinity;
        let bestLongSide = Infinity;

        for (let i = 0; i < freeRects.length; i++) {
          const r = freeRects[i];
          if (detail.width + kerf <= r.w && detail.height + kerf <= r.h) {
            const remW = r.w - (detail.width + kerf);
            const remH = r.h - (detail.height + kerf);
            const shortSide = Math.min(remW, remH);
            const longSide = Math.max(remW, remH);
            if (
              shortSide < bestShortSide ||
              (shortSide === bestShortSide && longSide < bestLongSide) ||
              (shortSide === bestShortSide &&
                longSide === bestLongSide &&
                (r.y < (bestRect?.y ?? Infinity) ||
                  (r.y === (bestRect?.y ?? Infinity) && r.x < (bestRect?.x ?? Infinity))))
            ) {
              bestShortSide = shortSide;
              bestLongSide = longSide;
              bestRect = r;
              bestRotated = false;
            }
          }

          if (canRotateDetail && detail.height + kerf <= r.w && detail.width + kerf <= r.h) {
            const remW = r.w - (detail.height + kerf);
            const remH = r.h - (detail.width + kerf);
            const shortSide = Math.min(remW, remH);
            const longSide = Math.max(remW, remH);
            if (
              shortSide < bestShortSide ||
              (shortSide === bestShortSide && longSide < bestLongSide) ||
              (shortSide === bestShortSide &&
                longSide === bestLongSide &&
                (r.y < (bestRect?.y ?? Infinity) ||
                  (r.y === (bestRect?.y ?? Infinity) && r.x < (bestRect?.x ?? Infinity))))
            ) {
              bestShortSide = shortSide;
              bestLongSide = longSide;
              bestRect = r;
              bestRotated = true;
            }
          }
        }

        if (bestRect) {
          const w = bestRotated ? detail.height : detail.width;
          const h = bestRotated ? detail.width : detail.height;

          sheets[sIdx].push({
            ...detail,
            width: w,
            height: h,
            packedX: bestRect.x,
            packedY: bestRect.y,
            label: `${w}x${h}`,
            rotated: bestRotated ? !detail.rotated : Boolean(detail.rotated),
          });

          const occW = Math.min(w + kerf, sheetWidth - bestRect.x);
          const occH = Math.min(h + kerf, sheetHeight - bestRect.y);
          sheetFreeRects[sIdx] = splitFreeRect(sheetFreeRects[sIdx], {
            x: bestRect.x,
            y: bestRect.y,
            w: occW,
            h: occH,
          });
          placed = true;
          break;
        }
      }

      if (!placed) {
        const normalFitsSheet = detail.width + kerf <= sheetWidth && detail.height + kerf <= sheetHeight;
        const rotatedFitsSheet =
          canRotateDetail && detail.height + kerf <= sheetWidth && detail.width + kerf <= sheetHeight;

        if (normalFitsSheet || rotatedFitsSheet) {
          const useRotated = !normalFitsSheet;
          const w = useRotated ? detail.height : detail.width;
          const h = useRotated ? detail.width : detail.height;

          sheets.push([
            {
              ...detail,
              width: w,
              height: h,
              packedX: 0,
              packedY: 0,
              label: `${w}x${h}`,
              rotated: useRotated ? !detail.rotated : Boolean(detail.rotated),
            },
          ]);

          let free: Rect[] = [{ x: 0, y: 0, w: sheetWidth, h: sheetHeight }];
          const occW = Math.min(w + kerf, sheetWidth);
          const occH = Math.min(h + kerf, sheetHeight);
          free = splitFreeRect(free, { x: 0, y: 0, w: occW, h: occH });
          sheetFreeRects.push(free);
          placed = true;
        } else {
          const flipOversized =
            !isTextureAligned &&
            !detail.manuallyRotated &&
            ((isSheetLandscape && detail.height > detail.width) ||
              (!isSheetLandscape && detail.width > detail.height));
          const ovW = flipOversized ? detail.height : detail.width;
          const ovH = flipOversized ? detail.width : detail.height;
          sheets.push([
            {
              ...detail,
              width: ovW,
              height: ovH,
              packedX: 0,
              packedY: 0,
              label: `${ovW}x${ovH}`,
              rotated: flipOversized ? !detail.rotated : Boolean(detail.rotated),
              oversized: true,
            },
          ]);
          sheetFreeRects.push([]);
          placed = true;
        }
      }
    }
  }

  return sheets;
};

export const resolveEffectiveCalcMode = (
  general: SharedGeneralSettings,
  production: SharedProductionConfig,
  customerRole: CustomerPriceRole,
  selectedSalonId?: string,
  overrideMode?: string,
): CalcMethodMode => {
  if (overrideMode === "area" || overrideMode === "sheet" || overrideMode === "coefficients") {
    return overrideMode;
  }
  const fallback: CalcMethodMode = general?.calcMode || "coefficients";
  const prio = production?.priorityCalcModes;
  if (prio) {
    if (selectedSalonId && prio.custom?.[selectedSalonId]) return prio.custom[selectedSalonId]!;
    if (selectedSalonId || customerRole === "wholesale") {
      if (prio.salon) return prio.salon;
    } else if (customerRole === "designer") {
      if (prio.designer) return prio.designer;
    } else if (prio.retail) {
      return prio.retail;
    }
  }
  if (production?.clientCalcModesEnabled && production?.clientCalcModes) {
    if (selectedSalonId && production.clientCalcModes.custom?.[selectedSalonId]) {
      return production.clientCalcModes.custom[selectedSalonId]!;
    }
    if (selectedSalonId || customerRole === "wholesale") {
      return production.clientCalcModes.salon || fallback;
    }
    if (customerRole === "designer") {
      return production.clientCalcModes.designer || fallback;
    }
    return production.clientCalcModes.retail || fallback;
  }
  return fallback;
};

export const resolveEffectiveAreaBasis = (
  production: SharedProductionConfig,
  customerRole: CustomerPriceRole,
  selectedSalonId?: string,
): AreaCalcBasis => {
  if (selectedSalonId && production?.clientAreaCalcBasis?.custom?.[selectedSalonId]) {
    return production.clientAreaCalcBasis.custom[selectedSalonId]!;
  }
  if (selectedSalonId || customerRole === "wholesale") {
    return production?.clientAreaCalcBasis?.salon || production?.areaCalculationBasis || "material_volume";
  }
  if (customerRole === "designer") {
    return production?.clientAreaCalcBasis?.designer || production?.areaCalculationBasis || "material_volume";
  }
  return production?.clientAreaCalcBasis?.retail || production?.areaCalculationBasis || "material_volume";
};

export const resolveBrandCoefficientCore = (params: {
  categoryId: string;
  brand: string;
  customerRole: CustomerPriceRole;
  selectedSalonId?: string;
  companyType?: string;
  general: SharedGeneralSettings;
  production: SharedProductionConfig;
}): number => {
  const { categoryId, brand, customerRole, selectedSalonId, companyType, general, production } = params;
  const rawCat = categoryId.startsWith("cat_") ? categoryId.replace("cat_", "") : categoryId;
  const roleCoeffs = general?.coefficients?.[customerRole] || general?.coefficients?.retail || {};

  let baseMarkup =
    roleCoeffs?.products?.[rawCat] ??
    general?.coefficients?.products?.[rawCat] ??
    roleCoeffs?.[rawCat] ??
    roleCoeffs?.[categoryId] ??
    undefined;

  if (customerRole === "wholesale") {
    if (selectedSalonId && production?.salonCoefficients?.[selectedSalonId]?.[categoryId] !== undefined) {
      baseMarkup = Number(production.salonCoefficients[selectedSalonId][categoryId]);
    } else if (production?.standardCoefficients?.[categoryId] !== undefined) {
      baseMarkup = Number(production.standardCoefficients[categoryId]);
    }
  }

  if (production?.brandCoefficients && brand) {
    const match = production.brandCoefficients.find(
      (bc) =>
        bc.categoryId === categoryId &&
        brand.toLowerCase().includes((bc.brand || "").toLowerCase()),
    );
    if (match) {
      const isManufacturer =
        companyType === "Мебельное производство" ||
        companyType === "Производство" ||
        (typeof companyType === "string" && companyType.toLowerCase().includes("производств"));
      if (customerRole === "wholesale" && isManufacturer) {
        if (selectedSalonId && match.salonCoeffs?.[selectedSalonId]) {
          return Number(match.salonCoeffs[selectedSalonId]);
        }
        if (match.standardSalon) return Number(match.standardSalon);
      }
      const roleVal = match[customerRole];
      if (roleVal !== undefined && Number(roleVal) > 0) return Number(roleVal);
    }
  }

  return Number(baseMarkup) > 0 ? Number(baseMarkup) : 1.5;
};

export const resolveMaterialSheetCost = (params: {
  mode: CalcMethodMode;
  areaBasis: AreaCalcBasis;
  sheetCount: number;
  sheetAreaM2: number;
  detailsNetAreaM2: number;
  matWorkKey: string;
  unitSheetPriceWithMarkup: number;
  coefficient: number;
  customerRole: CustomerPriceRole;
  selectedSalonId?: string;
  production: SharedProductionConfig;
}): number => {
  const {
    mode,
    areaBasis,
    sheetCount,
    sheetAreaM2,
    detailsNetAreaM2,
    matWorkKey,
    unitSheetPriceWithMarkup,
    coefficient,
    customerRole,
    selectedSalonId,
    production,
  } = params;

  if (mode === "area") {
    const sheetGrossArea = sheetCount * sheetAreaM2;
    const totalArea = areaBasis === "finished_parts" ? detailsNetAreaM2 : sheetGrossArea;
    const roundedArea = Number(totalArea.toFixed(2));
    const workCostObj = production?.areaWorkCosts?.[matWorkKey];
    let workCostPerM2 = 0;
    if (selectedSalonId && workCostObj?.salons?.[selectedSalonId] !== undefined) {
      workCostPerM2 = Number(workCostObj.salons[selectedSalonId]) || 0;
    } else if (selectedSalonId || customerRole === "wholesale") {
      workCostPerM2 = Number(workCostObj?.salon) || 0;
    } else if (customerRole === "designer") {
      workCostPerM2 = Number(workCostObj?.designer) || 0;
    } else {
      workCostPerM2 = Number(workCostObj?.retail) || 0;
    }
    return sheetCount * unitSheetPriceWithMarkup + roundedArea * workCostPerM2;
  }

  if (mode === "sheet") {
    const workCostObj = production?.sheetWorkCosts?.[matWorkKey];
    let workCostPerSheet = 0;
    if (selectedSalonId && workCostObj?.salons?.[selectedSalonId] !== undefined) {
      workCostPerSheet = Number(workCostObj.salons[selectedSalonId]) || 0;
    } else if (selectedSalonId || customerRole === "wholesale") {
      workCostPerSheet = Number(workCostObj?.salon) || 0;
    } else if (customerRole === "designer") {
      workCostPerSheet = Number(workCostObj?.designer) || 0;
    } else {
      workCostPerSheet = Number(workCostObj?.retail) || 0;
    }
    if (workCostPerSheet > 0) {
      return sheetCount * (unitSheetPriceWithMarkup + workCostPerSheet);
    }
    return sheetCount * unitSheetPriceWithMarkup * (coefficient || 1);
  }

  return sheetCount * unitSheetPriceWithMarkup * (coefficient || 1);
};

// ---------------------------------------------------------------------------
// 2. PUBLIC PRICELIST EXTRACTOR FOR MCP (ZERO PURCHASE PRICES EXPOSED)
// ---------------------------------------------------------------------------

export interface PublicPricelistProfile {
  id: string;
  name: string;
  calcMethod: CalcMethodMode;
}

export interface PublicFacadeTypeInfo {
  id: string;
  name: string;
  categories: string[];
  millings: string[];
}

export interface CompanyPricelistsPublicSummary {
  companyName: string;
  defaultCalcMethod: CalcMethodMode;
  priceProfiles: PublicPricelistProfile[];
  carcassBrands: Array<{ brand: string; type: string; thicknesses: string[] }>;
  facadeTypes: PublicFacadeTypeInfo[];
  availableCalcMethods: Array<{ id: CalcMethodMode; name: string }>;
}

export function extractPublicPricelists(
  ctx: CompanyPricingContext,
  defaultProfile = "retail",
  defaultCalcOverride = "auto",
): CompanyPricelistsPublicSummary {
  const profiles: PublicPricelistProfile[] = [
    {
      id: "retail",
      name: "Розница (частный клиент)",
      calcMethod: resolveEffectiveCalcMode(ctx.general, ctx.production, "retail"),
    },
    {
      id: "wholesale",
      name: "Опт / Салон",
      calcMethod: resolveEffectiveCalcMode(ctx.general, ctx.production, "wholesale"),
    },
    {
      id: "designer",
      name: "Дизайнер",
      calcMethod: resolveEffectiveCalcMode(ctx.general, ctx.production, "designer"),
    },
  ];

  // Include named custom salon profiles if any exist (names/IDs only, NO coefficients!)
  const customSalonIds = new Set<string>([
    ...Object.keys(ctx.production?.salonCoefficients || {}),
    ...Object.keys(ctx.production?.clientCalcModes?.custom || {}),
    ...(ctx.production?.specialConditionIds || []),
  ]);
  for (const salonId of customSalonIds) {
    if (!salonId || ["retail", "wholesale", "designer"].includes(salonId)) continue;
    profiles.push({
      id: salonId,
      name: `Партнерский прайс (${salonId})`,
      calcMethod: resolveEffectiveCalcMode(ctx.general, ctx.production, "wholesale", salonId),
    });
  }

  // Extract carcass brands (names & thicknesses only — NO purchase prices!)
  const brandMap = new Map<string, { brand: string; type: string; thicknesses: Set<string> }>();
  for (const b of ctx.production?.ldspBrands || []) {
    if (!b?.brand) continue;
    const key = b.brand.trim().toLowerCase();
    const existing = brandMap.get(key) || {
      brand: b.brand.trim(),
      type: b.type || "ЛДСП",
      thicknesses: new Set<string>(),
    };
    for (const th of b.thicknesses || ["16"]) {
      existing.thicknesses.add(String(th));
    }
    brandMap.set(key, existing);
  }
  if (brandMap.size === 0) {
    for (const rawKey of Object.keys(ctx.prices || {})) {
      if (rawKey.startsWith("manual_") || !rawKey.includes("|")) continue;
      const parts = rawKey.split("|");
      const brandName = parts[0]?.trim();
      if (!brandName || brandName.length > 40) continue;
      const key = brandName.toLowerCase();
      const existing = brandMap.get(key) || {
        brand: brandName,
        type: brandName.toLowerCase().includes("мдф") ? "МДФ" : "ЛДСП",
        thicknesses: new Set<string>(["16"]),
      };
      if (parts[2] && /^\d+$/.test(parts[2])) existing.thicknesses.add(parts[2]);
      brandMap.set(key, existing);
    }
  }
  const carcassBrands = Array.from(brandMap.values())
    .slice(0, 25)
    .map((b) => ({
      brand: b.brand,
      type: b.type,
      thicknesses: Array.from(b.thicknesses),
    }));

  // Extract facade types (names, categories, millings only — NO base grid prices!)
  const facadeTypes: PublicFacadeTypeInfo[] = [];
  const pushFacadeSettings = (id: string, fallbackName: string, s?: SharedFacadeSettings) => {
    if (!s) return;
    facadeTypes.push({
      id,
      name: s.displayName || fallbackName,
      categories: (s.categories || []).map((c) => getCleanCategoryName(c.name || c.id)).filter(Boolean),
      millings: (s.millings || []).map((m) => getCleanMillingName(m.name || m.id)).filter(Boolean),
    });
  };

  pushFacadeSettings("film", "МДФ в пленке ПВХ", ctx.production?.facadeSettings);
  pushFacadeSettings("enamel", "МДФ в эмали", ctx.production?.enamelSettings);
  for (const extra of ctx.production?.extraFacadeTypes || []) {
    if (extra?.displayName) {
      pushFacadeSettings(extra.id || extra.displayName, extra.displayName, extra.settings);
    }
  }
  if (facadeTypes.length === 0) {
    facadeTypes.push(
      { id: "ldsp", name: "ЛДСП (листовые фасады)", categories: [], millings: [] },
      { id: "film", name: "МДФ в пленке ПВХ", categories: ["Категория 1"], millings: ["Фрезеровка мыло"] },
      { id: "enamel", name: "МДФ в эмали", categories: ["Категория 1"], millings: ["Фрезеровка мыло"] },
    );
  } else {
    facadeTypes.unshift({ id: "ldsp", name: "ЛДСП / Пластик листовой", categories: [], millings: [] });
  }

  const resolvedDefaultRole: CustomerPriceRole =
    defaultProfile === "wholesale" || defaultProfile === "designer" ? defaultProfile : "retail";
  const resolvedSalonId =
    !["retail", "wholesale", "designer"].includes(defaultProfile) ? defaultProfile : undefined;

  return {
    companyName: ctx.companyName || ctx.general?.companyInfo?.name || "Мебельная компания",
    defaultCalcMethod: resolveEffectiveCalcMode(
      ctx.general,
      ctx.production,
      resolvedDefaultRole,
      resolvedSalonId,
      defaultCalcOverride === "auto" ? undefined : defaultCalcOverride,
    ),
    priceProfiles: profiles,
    carcassBrands,
    facadeTypes,
    availableCalcMethods: [
      { id: "area", name: "По площади (за м²)" },
      { id: "sheet", name: "По листам (за лист)" },
      { id: "coefficients", name: "По коэффициентам" },
    ],
  };
}

// ---------------------------------------------------------------------------
// 3. PARAMETRIC FURNITURE ESTIMATOR FOR AI MANAGER (USES THE SHARED CORE)
// ---------------------------------------------------------------------------

export interface ParametricFurnitureRequest {
  furniture_type:
    | "kitchen"
    | "wardrobe_sliding"
    | "wardrobe_swing"
    | "dresser"
    | "tv_stand"
    | "hallway"
    | "bathroom_vanity"
    | "custom";
  width_mm: number;
  height_mm?: number;
  depth_mm?: number;
  layout_shape?: "straight" | "l_shaped" | "u_shaped";
  second_wall_mm?: number;
  third_wall_mm?: number;
  upper_cabinets?: boolean;
  anthresole?: boolean;
  carcass_brand?: string;
  carcass_thickness_mm?: number;
  facade_type?: string; // e.g. "Пленка", "Эмаль", "ЛДСП", "AGT", etc.
  facade_category?: string;
  facade_milling?: string;
  facade_thickness_mm?: number;
  drawers_count?: number;
  sections_count?: number;
  has_countertop?: boolean;
  countertop_type?: "laminated" | "compact" | "stone";
  hardware_tier?: "standard" | "comfort" | "premium";
  include_assembly?: boolean;
  price_profile?: string;
  calc_method?: string;
}

export interface FurnitureEstimateBreakdownItem {
  title: string;
  spec: string;
  clientPriceRub: number;
}

export interface FurnitureEstimateResult {
  furnitureLabel: string;
  dimensionsSummary: string;
  calcMethodUsed: CalcMethodMode;
  priceProfileUsed: string;
  breakdown: FurnitureEstimateBreakdownItem[];
  totalClientPriceRub: number;
  priceRangeMinRub: number;
  priceRangeMaxRub: number;
  assumptions: string[];
}

function findRepresentativeSheetPrice(
  ctx: CompanyPricingContext,
  brandHint: string | undefined,
  thicknessMm: number,
  fallbackPrice: number,
): { price: number; matchedBrand: string; sheetW: number; sheetH: number } {
  const allPrices = { ...(ctx.production?.prices || {}), ...(ctx.prices || {}) };
  const brands = ctx.production?.ldspBrands || [];
  const lowerHint = (brandHint || "").trim().toLowerCase();

  // Resolve sheet dimensions from brand config if available
  const matchedBrandMeta =
    brands.find((b) => lowerHint && b.brand.toLowerCase().includes(lowerHint)) ||
    brands.find((b) => (b.type || "ЛДСП") === "ЛДСП") ||
    brands[0];

  const sheetW = Number(matchedBrandMeta?.width) || 2800;
  const sheetH = Number(matchedBrandMeta?.height) || 2070;
  const matchedBrand = matchedBrandMeta?.brand || brandHint || "ЛДСП";

  // 1. Direct lookup via shared resolveMaterialPrice if brandHint matches a decor key
  if (brandHint) {
    const direct = resolveMaterialPrice(brandHint, thicknessMm, allPrices);
    if (direct > 0) {
      return { price: direct, matchedBrand, sheetW, sheetH };
    }
  }

  // 2. Median of positive sheet prices for matching brand (or all positive LDSP sheet prices)
  const matchingPrices: number[] = [];
  const allPositiveSheetPrices: number[] = [];
  for (const [k, rawVal] of Object.entries(allPrices)) {
    const val = Number(rawVal);
    if (!Number.isFinite(val) || val < 900 || val > 45000) continue;
    if (k.startsWith("manual_") || k.toLowerCase().includes("распил") || k.toLowerCase().includes("обработка")) {
      continue;
    }
    const lk = k.toLowerCase();
    const isHdf = lk.includes("хдф") || lk.includes("hdf") || lk.includes("двп");
    if (isHdf) continue;
    allPositiveSheetPrices.push(val);
    if (lowerHint && lk.includes(lowerHint)) {
      matchingPrices.push(val);
    } else if (!lowerHint && matchedBrandMeta?.brand && lk.includes(matchedBrandMeta.brand.toLowerCase())) {
      matchingPrices.push(val);
    }
  }

  const pickMedian = (arr: number[]): number => {
    if (arr.length === 0) return 0;
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };

  const chosen = pickMedian(matchingPrices) || pickMedian(allPositiveSheetPrices) || fallbackPrice;
  return { price: chosen, matchedBrand, sheetW, sheetH };
}

function findFacadeGridBasePrice(
  ctx: CompanyPricingContext,
  facadeTypeInput: string | undefined,
  categoryHint: string | undefined,
  millingHint: string | undefined,
  thicknessMm: number,
): { isCustomFacade: boolean; label: string; basePricePerM2: number; minOrderVolume: number } {
  const rawType = (facadeTypeInput || "").trim().toLowerCase();
  if (!rawType || rawType === "ldsp" || rawType.includes("лдсп")) {
    return { isCustomFacade: false, label: "Фасады ЛДСП", basePricePerM2: 0, minOrderVolume: 0 };
  }

  const candidates: Array<{ name: string; settings?: SharedFacadeSettings }> = [];
  if (ctx.production?.facadeSettings) {
    candidates.push({
      name: ctx.production.facadeSettings.displayName || "МДФ в пленке ПВХ",
      settings: ctx.production.facadeSettings,
    });
  }
  if (ctx.production?.enamelSettings) {
    candidates.push({
      name: ctx.production.enamelSettings.displayName || "МДФ в эмали",
      settings: ctx.production.enamelSettings,
    });
  }
  for (const extra of ctx.production?.extraFacadeTypes || []) {
    if (extra?.settings) {
      candidates.push({ name: extra.displayName, settings: extra.settings });
    }
  }

  let selected = candidates.find((c) => c.name.toLowerCase().includes(rawType));
  if (!selected && (rawType.includes("эмал") || rawType.includes("enamel") || rawType.includes("краш"))) {
    selected = candidates.find((c) => c.name.toLowerCase().includes("эмал")) || candidates[1];
  }
  if (!selected && (rawType.includes("плен") || rawType.includes("film") || rawType.includes("пвх") || rawType.includes("мдф"))) {
    selected = candidates.find((c) => c.name.toLowerCase().includes("плен")) || candidates[0];
  }
  if (!selected) {
    selected = candidates[0];
  }

  const settings = selected?.settings;
  if (settings && settings.priceGrid && Object.keys(settings.priceGrid).length > 0) {
    const categories = settings.categories || [];
    const millings = settings.millings || [];
    const catLower = (categoryHint || "").toLowerCase();
    const millLower = (millingHint || "").toLowerCase();

    const matchedCat =
      categories.find(
        (c) =>
          catLower &&
          (c.name.toLowerCase().includes(catLower) ||
            c.id.toLowerCase() === catLower ||
            getCleanCategoryName(c.name).toLowerCase().includes(catLower)),
      ) || categories[0];

    const matchedMill =
      millings.find(
        (m) =>
          millLower &&
          (m.name.toLowerCase().includes(millLower) ||
            m.id.toLowerCase() === millLower ||
            getCleanMillingName(m.name).toLowerCase().includes(millLower)),
      ) || millings[0];

    let gridPrice = 0;
    if (matchedCat && matchedMill) {
      gridPrice = Number(settings.priceGrid[`${matchedCat.id}:${matchedMill.id}`]) || 0;
      gridPrice += Number(settings.thicknessGrid?.[`${thicknessMm}:${matchedMill.id}`]) || 0;
    }
    if (gridPrice <= 0) {
      const positiveVals = Object.values(settings.priceGrid)
        .map(Number)
        .filter((v) => Number.isFinite(v) && v > 500);
      if (positiveVals.length > 0) {
        positiveVals.sort((a, b) => a - b);
        gridPrice = positiveVals[Math.floor(positiveVals.length / 2)];
      }
    }
    if (gridPrice > 0) {
      const catDisp = matchedCat ? getCleanCategoryName(matchedCat.name) : "";
      const millDisp = matchedMill ? getCleanMillingName(matchedMill.name) : "";
      return {
        isCustomFacade: true,
        label: `${selected?.name || "Фасады МДФ"}${catDisp ? ` (${catDisp}` : ""}${millDisp ? `, ${millDisp})` : catDisp ? ")" : ""}`,
        basePricePerM2: gridPrice,
        minOrderVolume: Number(settings.minOrderVolume) || 0,
      };
    }
  }

  // Sensible Russian furniture market base fallback if company hasn't filled grid yet
  const isEnamel = rawType.includes("эмал") || rawType.includes("enamel") || rawType.includes("краш");
  const isPlastic = rawType.includes("пласт") || rawType.includes("agt") || rawType.includes("агт") || rawType.includes("fenix");
  return {
    isCustomFacade: true,
    label: isEnamel ? "Фасады МДФ эмаль" : isPlastic ? "Фасады пластик / AGT" : "Фасады МДФ в пленке ПВХ",
    basePricePerM2: isEnamel ? 11500 : isPlastic ? 8500 : 6200,
    minOrderVolume: 0,
  };
}

function makeDetail(
  id: string,
  type: string,
  name: string,
  width: number,
  height: number,
  thickness: number,
  edgeSidesCount = 2,
): SharedDetail {
  const w = Math.max(80, Math.round(width));
  const h = Math.max(80, Math.round(height));
  const area = (w * h) / 1_000_000;
  const edgeLength =
    edgeSidesCount >= 4
      ? (2 * (w + h)) / 1000
      : edgeSidesCount === 2
        ? (w + h) / 1000
        : w / 1000;
  return {
    id,
    type,
    name,
    width: w,
    height: h,
    thickness,
    qty: 1,
    color: "Стандарт",
    area,
    edgeProc: "",
    edgeLength,
  };
}

export function calculateParametricFurniture(
  ctx: CompanyPricingContext,
  req: ParametricFurnitureRequest,
  defaultProfile = "retail",
  defaultCalcOverride = "auto",
): FurnitureEstimateResult {
  const assumptions: string[] = [];

  const profileRaw = (req.price_profile || defaultProfile || "retail").trim();
  const customerRole: CustomerPriceRole =
    profileRaw === "wholesale" || profileRaw === "designer" ? profileRaw : "retail";
  const selectedSalonId =
    !["retail", "wholesale", "designer"].includes(profileRaw) ? profileRaw : undefined;

  const effectiveCalcMode = resolveEffectiveCalcMode(
    ctx.general,
    ctx.production,
    customerRole,
    selectedSalonId,
    req.calc_method && req.calc_method !== "auto"
      ? req.calc_method
      : defaultCalcOverride !== "auto"
        ? defaultCalcOverride
        : undefined,
  );
  const effectiveAreaBasis = resolveEffectiveAreaBasis(ctx.production, customerRole, selectedSalonId);

  const thickness = Number(req.carcass_thickness_mm) || 16;
  const facadeThickness = Number(req.facade_thickness_mm) || 18;
  const trimming = Number(ctx.general?.trimming ?? 15);
  const kerf = Number(ctx.general?.sawKerf ?? 4);
  const cuttingType: "nesting" | "saw" = ctx.general?.defaultCuttingType || "saw";
  const matMarkupPercent = Number(ctx.production?.materialMarkupPercent || 0);
  const matMarkupMult = 1 + Math.max(0, matMarkupPercent) / 100;

  const widthMm = Math.max(400, Math.min(12000, Math.round(Number(req.width_mm) || 2000)));
  const isKitchen = req.furniture_type === "kitchen";
  const isSlidingWardrobe = req.furniture_type === "wardrobe_sliding";
  const isSwingWardrobe = req.furniture_type === "wardrobe_swing";
  const isDresser = req.furniture_type === "dresser" || req.furniture_type === "tv_stand" || req.furniture_type === "bathroom_vanity";

  const heightMm = Math.max(
    400,
    Math.min(
      3400,
      Math.round(
        Number(req.height_mm) ||
          (isKitchen ? (req.anthresole ? 2500 : 2160) : isDresser ? 850 : 2400),
      ),
    ),
  );
  const depthMm = Math.max(
    250,
    Math.min(900, Math.round(Number(req.depth_mm) || (isKitchen ? 600 : isDresser ? 450 : 600))),
  );

  // Build realistic BOM panels based on furniture type
  const carcassDetails: SharedDetail[] = [];
  const hdfDetails: SharedDetail[] = [];
  const facadeDetails: SharedDetail[] = [];
  let totalEdgeMeters = 0;
  let hingesCount = 0;
  let drawersCount = Math.max(0, Math.round(Number(req.drawers_count ?? (isKitchen ? 3 : isDresser ? 4 : 2))));
  let linearKitchenMeters = 0;
  let doorsCount = 0;
  let idSeq = 1;

  const pushCarcass = (name: string, w: number, h: number, edges = 2) => {
    const d = makeDetail(`c_${idSeq++}`, "ЛДСП", name, w, h, thickness, edges);
    carcassDetails.push(d);
    totalEdgeMeters += d.edgeLength;
  };
  const pushHdf = (name: string, w: number, h: number) => {
    hdfDetails.push(makeDetail(`h_${idSeq++}`, "ХДФ", name, w, h, 3, 0));
  };
  const pushFacade = (name: string, w: number, h: number) => {
    const d = makeDetail(`f_${idSeq++}`, "Фасад", name, w, h, facadeThickness, 4);
    facadeDetails.push(d);
    totalEdgeMeters += d.edgeLength;
  };

  if (isKitchen) {
    const wall2 = req.layout_shape === "l_shaped" || req.layout_shape === "u_shaped"
      ? Math.max(0, Number(req.second_wall_mm) || 1400)
      : 0;
    const wall3 = req.layout_shape === "u_shaped"
      ? Math.max(0, Number(req.third_wall_mm) || 1400)
      : 0;
    const effectiveLengthMm = widthMm + Math.max(0, wall2 - 600) + Math.max(0, wall3 - 600);
    linearKitchenMeters = Number((effectiveLengthMm / 1000).toFixed(2));
    const lowerModulesCount = Math.max(2, Math.round(effectiveLengthMm / 600));
    const modWidth = Math.round(effectiveLengthMm / lowerModulesCount);
    const lowerBodyH = 720;
    const lowerDepth = Math.min(560, Math.max(480, depthMm - 40));

    for (let i = 0; i < lowerModulesCount; i++) {
      pushCarcass("Боковина нижн.", lowerDepth, lowerBodyH, 2);
      pushCarcass("Боковина нижн.", lowerDepth, lowerBodyH, 2);
      pushCarcass("Дно нижн.", modWidth - thickness * 2, lowerDepth, 1);
      pushCarcass("Царга верх.", modWidth - thickness * 2, 100, 2);
      pushCarcass("Царга верх.", modWidth - thickness * 2, 100, 2);
      pushCarcass("Полка нижн.", modWidth - thickness * 2, lowerDepth - 30, 1);
      pushHdf("Задняя стенка нижн.", modWidth - 4, lowerBodyH - 4);
      pushFacade("Фасад нижн.", modWidth - 4, lowerBodyH - 4);
      doorsCount += modWidth > 650 ? 2 : 1;
      hingesCount += (modWidth > 650 ? 2 : 1) * 2;
    }

    const hasUpper = req.upper_cabinets !== false;
    if (hasUpper) {
      const upperBodyH = req.anthresole ? 920 : 720;
      const upperDepth = 300;
      const upperModulesCount = Math.max(2, Math.round((effectiveLengthMm * 0.85) / 600));
      const upperModW = Math.round((effectiveLengthMm * 0.85) / upperModulesCount);
      for (let i = 0; i < upperModulesCount; i++) {
        pushCarcass("Боковина верх.", upperDepth, upperBodyH, 2);
        pushCarcass("Боковина верх.", upperDepth, upperBodyH, 2);
        pushCarcass("Дно верх.", upperModW - thickness * 2, upperDepth, 1);
        pushCarcass("Крыша верх.", upperModW - thickness * 2, upperDepth, 1);
        pushCarcass("Полка верх.", upperModW - thickness * 2, upperDepth - 20, 1);
        pushCarcass("Полка верх.", upperModW - thickness * 2, upperDepth - 20, 1);
        pushHdf("Задняя стенка верх.", upperModW - 4, upperBodyH - 4);
        pushFacade("Фасад верх.", upperModW - 4, upperBodyH - 4);
        doorsCount += upperModW > 650 ? 2 : 1;
        hingesCount += (upperModW > 650 ? 2 : 1) * (upperBodyH >= 900 ? 3 : 2);
      }
      if (req.anthresole) {
        const anthH = 360;
        const anthDepth = 560;
        for (let i = 0; i < upperModulesCount; i++) {
          pushCarcass("Боковина антресоль", anthDepth, anthH, 2);
          pushCarcass("Боковина антресоль", anthDepth, anthH, 2);
          pushCarcass("Дно/Крыша антресоль", upperModW - thickness * 2, anthDepth, 1);
          pushCarcass("Дно/Крыша антресоль", upperModW - thickness * 2, anthDepth, 1);
          pushHdf("Задняя стенка антресоль", upperModW - 4, anthH - 4);
          pushFacade("Фасад антресоль", upperModW - 4, anthH - 4);
          hingesCount += 2;
        }
      }
    }
    // Plinth
    pushCarcass("Цоколь", effectiveLengthMm, 100, 2);
  } else if (isDresser) {
    const innerW = widthMm - thickness * 2;
    const innerH = heightMm - 60;
    const bodyDepth = depthMm - 20;
    pushCarcass("Боковина", bodyDepth, innerH, 2);
    pushCarcass("Боковина", bodyDepth, innerH, 2);
    pushCarcass("Крышка", widthMm, depthMm, 4);
    pushCarcass("Дно", innerW, bodyDepth, 1);
    pushHdf("Задняя стенка", widthMm - 4, innerH - 4);
    const sections = Math.max(1, Math.round(Number(req.sections_count) || (widthMm >= 1200 ? 2 : 1)));
    for (let s = 1; s < sections; s++) {
      pushCarcass("Перегородка", bodyDepth - 10, innerH - thickness * 2, 1);
    }
    const facadeH = Math.round((innerH - 20) / Math.max(1, Math.ceil(drawersCount / sections)));
    for (let d = 0; d < Math.max(2, drawersCount); d++) {
      pushFacade("Фасад", Math.round(widthMm / sections) - 4, Math.min(350, facadeH));
    }
    if (drawersCount === 0) {
      doorsCount = Math.max(2, sections);
      hingesCount = doorsCount * 2;
    }
  } else {
    // Wardrobe (sliding or swing) or hallway
    const bodyDepth = isSlidingWardrobe ? Math.max(450, depthMm - 100) : Math.max(350, depthMm - 20);
    const innerH = heightMm - 80;
    const sections = Math.max(
      2,
      Math.min(6, Math.round(Number(req.sections_count) || Math.round(widthMm / 650))),
    );
    const sectionW = Math.round((widthMm - thickness * (sections + 1)) / sections);

    // Outer carcass
    pushCarcass("Боковина левая", depthMm, heightMm, 2);
    pushCarcass("Боковина правая", depthMm, heightMm, 2);
    pushCarcass("Крыша", widthMm - thickness * 2, depthMm, 1);
    pushCarcass("Дно", widthMm - thickness * 2, depthMm, 1);
    pushCarcass("Цоколь", widthMm - thickness * 2, 80, 1);
    pushHdf("Задняя стенка", widthMm - 6, innerH - 6);

    for (let s = 1; s < sections; s++) {
      pushCarcass("Перегородка", bodyDepth, innerH, 1);
    }
    // Shelves (approx 4 shelves per section)
    const shelvesPerSec = Math.max(3, Math.round(heightMm / 550));
    for (let s = 0; s < sections; s++) {
      for (let p = 0; p < shelvesPerSec; p++) {
        pushCarcass("Полка", sectionW, bodyDepth - 10, 1);
      }
    }
    if (isSlidingWardrobe) {
      doorsCount = Math.max(2, Math.min(5, Math.round(widthMm / 850)));
      const doorW = Math.round(widthMm / doorsCount);
      for (let d = 0; d < doorsCount; d++) {
        pushFacade("Полотно двери-купе", doorW, heightMm - 60);
      }
    } else {
      doorsCount = Math.max(2, Math.round(widthMm / 480));
      const doorW = Math.round(widthMm / doorsCount) - 4;
      const hingesPerDoor = heightMm >= 2100 ? 4 : heightMm >= 1500 ? 3 : 2;
      for (let d = 0; d < doorsCount; d++) {
        pushFacade("Фасад шкафа", doorW, heightMm - 85);
        hingesCount += hingesPerDoor;
      }
    }
  }

  // Drawer box panels
  for (let d = 0; d < drawersCount; d++) {
    const dw = isKitchen ? 520 : 480;
    const dd = Math.min(480, depthMm - 80);
    const dh = 150;
    pushCarcass("Боковина ящика", dd, dh, 2);
    pushCarcass("Боковина ящика", dd, dh, 2);
    pushCarcass("Стенка ящика", dw, dh, 2);
    pushCarcass("Стенка ящика", dw, dh, 2);
    pushHdf("Дно ящика", dw, dd);
  }

  // 1. Carcass sheets calculation via SHARED packDetails + resolveMaterialSheetCost
  const carcassMat = findRepresentativeSheetPrice(ctx, req.carcass_brand, thickness, 3400);
  const usableW = Math.max(500, carcassMat.sheetW - trimming * 2);
  const usableH = Math.max(500, carcassMat.sheetH - trimming * 2);
  const carcassSheets = packDetails(carcassDetails, usableW, usableH, kerf, true, cuttingType, false);
  const carcassSheetCount = Math.max(1, carcassSheets.length);
  const carcassSheetArea = (carcassMat.sheetW * carcassMat.sheetH) / 1_000_000;
  const carcassNetArea = carcassDetails.reduce((s, d) => s + d.area, 0);
  const carcassUnitPrice = Math.round(carcassMat.price * matMarkupMult);
  const carcassCoef = resolveBrandCoefficientCore({
    categoryId: "ldsp",
    brand: carcassMat.matchedBrand,
    customerRole,
    selectedSalonId,
    companyType: ctx.companyType,
    general: ctx.general,
    production: ctx.production,
  });
  const carcassCost = Math.round(
    resolveMaterialSheetCost({
      mode: effectiveCalcMode,
      areaBasis: effectiveAreaBasis,
      sheetCount: carcassSheetCount,
      sheetAreaM2: carcassSheetArea,
      detailsNetAreaM2: carcassNetArea,
      matWorkKey: `ЛДСП ${thickness} мм`,
      unitSheetPriceWithMarkup: carcassUnitPrice,
      coefficient: carcassCoef,
      customerRole,
      selectedSalonId,
      production: ctx.production,
    }),
  );

  // 2. HDF back panels
  const hdfSheets = packDetails(hdfDetails, 2440 - trimming * 2, 1830 - trimming * 2, kerf, true, cuttingType, false);
  const hdfSheetCount = hdfDetails.length > 0 ? Math.max(1, hdfSheets.length) : 0;
  const hdfBasePrice =
    resolveMaterialPrice("ХДФ", 3, ctx.prices) ||
    resolveMaterialPrice("ХДФ|Белый", 3, ctx.prices) ||
    1100;
  const hdfCoef = resolveBrandCoefficientCore({
    categoryId: "hdf",
    brand: "ХДФ",
    customerRole,
    selectedSalonId,
    companyType: ctx.companyType,
    general: ctx.general,
    production: ctx.production,
  });
  const hdfCost =
    hdfSheetCount > 0
      ? Math.round(
          resolveMaterialSheetCost({
            mode: effectiveCalcMode,
            areaBasis: effectiveAreaBasis,
            sheetCount: hdfSheetCount,
            sheetAreaM2: (2440 * 1830) / 1_000_000,
            detailsNetAreaM2: hdfDetails.reduce((s, d) => s + d.area, 0),
            matWorkKey: "ХДФ",
            unitSheetPriceWithMarkup: Math.round(hdfBasePrice * matMarkupMult),
            coefficient: hdfCoef,
            customerRole,
            selectedSalonId,
            production: ctx.production,
          }),
        )
      : 0;

  // 3. Facades calculation (custom facade grid OR sheet facades via shared packDetails)
  const facadeInfo = findFacadeGridBasePrice(
    ctx,
    req.facade_type,
    req.facade_category,
    req.facade_milling,
    facadeThickness,
  );
  const facadeTotalArea = facadeDetails.reduce((s, d) => s + d.area, 0);
  let facadeCost = 0;
  let facadeSpec = "";
  if (facadeDetails.length > 0) {
    if (facadeInfo.isCustomFacade) {
      const calcArea = Math.max(facadeTotalArea, facadeInfo.minOrderVolume || 0);
      const facadeCoef = resolveBrandCoefficientCore({
        categoryId: "facadeCustom",
        brand: req.facade_type || "",
        customerRole,
        selectedSalonId,
        companyType: ctx.companyType,
        general: ctx.general,
        production: ctx.production,
      });
      const rawPerM2 = Math.round(facadeInfo.basePricePerM2 * matMarkupMult);
      facadeCost = Math.round(calcArea * rawPerM2 * facadeCoef);
      facadeSpec = `${facadeInfo.label}, ${calcArea.toFixed(2)} м²`;
    } else {
      const facadeSheets = packDetails(facadeDetails, usableW, usableH, kerf, true, cuttingType, false);
      const facadeSheetCount = Math.max(1, facadeSheets.length);
      const facadeSheetCoef = resolveBrandCoefficientCore({
        categoryId: "facadeSheet",
        brand: carcassMat.matchedBrand,
        customerRole,
        selectedSalonId,
        companyType: ctx.companyType,
        general: ctx.general,
        production: ctx.production,
      });
      facadeCost = Math.round(
        resolveMaterialSheetCost({
          mode: effectiveCalcMode,
          areaBasis: effectiveAreaBasis,
          sheetCount: facadeSheetCount,
          sheetAreaM2: carcassSheetArea,
          detailsNetAreaM2: facadeTotalArea,
          matWorkKey: `ЛДСП ${thickness} мм`,
          unitSheetPriceWithMarkup: carcassUnitPrice,
          coefficient: facadeSheetCoef,
          customerRole,
          selectedSalonId,
          production: ctx.production,
        }),
      );
      facadeSpec = `${facadeInfo.label}, ${facadeTotalArea.toFixed(2)} м²`;
    }
  }

  // 4. Edge banding
  const edgePriceVals = Object.values(ctx.edgePrices || {})
    .map(Number)
    .filter((v) => Number.isFinite(v) && v > 5 && v < 500);
  const baseEdgePrice = edgePriceVals.length > 0 ? edgePriceVals[0] : 38;
  const edgeCoef = resolveBrandCoefficientCore({
    categoryId: "edge",
    brand: carcassMat.matchedBrand,
    customerRole,
    selectedSalonId,
    companyType: ctx.companyType,
    general: ctx.general,
    production: ctx.production,
  });
  const edgeCost = Math.round(totalEdgeMeters * 1.15 * baseEdgePrice * edgeCoef);

  // 5. Hardware & Sliding System (with tier multiplier)
  const hwTier = req.hardware_tier || "standard";
  const hwTierMult = hwTier === "premium" ? 2.4 : hwTier === "comfort" ? 1.55 : 1.0;
  const hwCoef = resolveBrandCoefficientCore({
    categoryId: "cat_Фурнитура",
    brand: "",
    customerRole,
    selectedSalonId,
    companyType: ctx.companyType,
    general: ctx.general,
    production: ctx.production,
  });
  const baseHingePrice = 160 * hwTierMult;
  const baseDrawerSlidePrice = 1150 * hwTierMult;
  const slidingSystemBase = isSlidingWardrobe ? (3800 * doorsCount + 2600) * hwTierMult : 0;
  const handlesBase = (doorsCount + drawersCount) * 260;
  const fastenersBase = Math.max(1200, (carcassSheetCount + 1) * 450);
  const hardwareCost = Math.round(
    (hingesCount * baseHingePrice +
      drawersCount * baseDrawerSlidePrice +
      slidingSystemBase +
      handlesBase +
      fastenersBase) *
      Math.min(2.2, Math.max(1.2, hwCoef)),
  );

  // 6. Countertop (for kitchens or if explicitly requested)
  const includeCountertop = req.has_countertop !== undefined ? req.has_countertop : isKitchen;
  let countertopCost = 0;
  let countertopSpec = "";
  if (includeCountertop && (isKitchen || req.furniture_type === "bathroom_vanity")) {
    const meters = isKitchen ? Math.max(1.2, linearKitchenMeters) : Math.max(0.6, widthMm / 1000);
    const ctType = req.countertop_type || "laminated";
    const basePerMeter = ctType === "stone" ? 24000 : ctType === "compact" ? 14500 : 4200;
    const ctCoef = resolveBrandCoefficientCore({
      categoryId: "cat_Столешницы и стеновые",
      brand: "",
      customerRole,
      selectedSalonId,
      companyType: ctx.companyType,
      general: ctx.general,
      production: ctx.production,
    });
    countertopCost = Math.round(meters * basePerMeter * Math.min(2.0, Math.max(1.2, ctCoef)));
    countertopSpec =
      ctType === "stone"
        ? `Искусственный камень, ~${meters.toFixed(1)} пог. м`
        : ctType === "compact"
          ? `Компакт-плита, ~${meters.toFixed(1)} пог. м`
          : `Влагостойкая пластиковая (38 мм), ~${meters.toFixed(1)} пог. м`;
  }

  const productsSubtotal = carcassCost + hdfCost + facadeCost + edgeCost + hardwareCost + countertopCost;

  // 7. Optional assembly (uses company's assemblyPercentage & minAssemblyPrice)
  const includeAssembly = req.include_assembly !== false;
  let assemblyCost = 0;
  if (includeAssembly) {
    const pct =
      Number(ctx.general?.assemblyPercentages?.[customerRole]) ||
      Number(ctx.general?.assemblyPercentage) ||
      10;
    const minAsm = Number(ctx.general?.minAssemblyPrice) || 4000;
    assemblyCost = Math.max(minAsm, Math.round((productsSubtotal * pct) / 100));
  }

  const totalClientPriceRub = Math.round(productsSubtotal + assemblyCost);

  const breakdown: FurnitureEstimateBreakdownItem[] = [
    {
      title: "Корпус и кромление",
      spec: `${carcassMat.matchedBrand} ${thickness} мм, задняя стенка ХДФ, кромка ПВХ`,
      clientPriceRub: carcassCost + hdfCost + edgeCost,
    },
  ];
  if (facadeCost > 0) {
    breakdown.push({
      title: "Фасады",
      spec: facadeSpec,
      clientPriceRub: facadeCost,
    });
  }
  if (countertopCost > 0) {
    breakdown.push({
      title: "Столешница",
      spec: countertopSpec,
      clientPriceRub: countertopCost,
    });
  }
  breakdown.push({
    title: isSlidingWardrobe ? "Фурнитура и система дверей-купе" : "Фурнитура и наполнение",
    spec:
      hwTier === "premium"
        ? "Премиум (Blum / Hettich с доводчиками)"
        : hwTier === "comfort"
          ? "Комфорт (с доводчиками)"
          : "Стандарт (надежная базовая фурнитура)",
    clientPriceRub: hardwareCost,
  });
  if (assemblyCost > 0) {
    breakdown.push({
      title: "Сборка и монтаж",
      spec: "По тарифу компании",
      clientPriceRub: assemblyCost,
    });
  }

  const typeLabels: Record<ParametricFurnitureRequest["furniture_type"], string> = {
    kitchen:
      req.layout_shape === "l_shaped"
        ? "Угловая кухня"
        : req.layout_shape === "u_shaped"
          ? "П-образная кухня"
          : "Прямая кухня",
    wardrobe_sliding: "Шкаф-купе",
    wardrobe_swing: "Распашной шкаф",
    dresser: "Комод",
    tv_stand: "ТВ-тумба",
    hallway: "Прихожая",
    bathroom_vanity: "Тумба в ванную",
    custom: "Корпусная мебель на заказ",
  };

  const dimsSummary =
    isKitchen && (req.layout_shape === "l_shaped" || req.layout_shape === "u_shaped")
      ? `${widthMm} × ${req.second_wall_mm || 1400}${req.layout_shape === "u_shaped" ? ` × ${req.third_wall_mm || 1400}` : ""} мм, высота ${heightMm} мм`
      : `Ш ${widthMm} × В ${heightMm} × Г ${depthMm} мм`;

  assumptions.push(
    `Расчет выполнен по методу «${effectiveCalcMode === "area" ? "За м²" : effectiveCalcMode === "sheet" ? "За лист" : "Коэффициенты"}» (прайс: ${profileRaw}).`,
  );
  assumptions.push("Итоговая стоимость уточняется после точного замера помещения и выбора конкретных декоров.");

  return {
    furnitureLabel: typeLabels[req.furniture_type] || "Мебель на заказ",
    dimensionsSummary: dimsSummary,
    calcMethodUsed: effectiveCalcMode,
    priceProfileUsed: profileRaw,
    breakdown,
    totalClientPriceRub,
    priceRangeMinRub: Math.round((totalClientPriceRub * 0.93) / 100) * 100,
    priceRangeMaxRub: Math.round((totalClientPriceRub * 1.07) / 100) * 100,
    assumptions,
  };
}

// ---------------------------------------------------------------------------
// 4. THREE-TIER ESTIMATOR («Базовый / Оптима / Премиум»)
// ---------------------------------------------------------------------------

export interface FurnitureTierSummary {
  tierKey: "basic" | "optimal" | "premium";
  tierName: string;
  tagline: string;
  facadeLabel: string;
  hardwareLabel: string;
  countertopLabel?: string;
  totalClientPriceRub: number;
  priceRangeMinRub: number;
  priceRangeMaxRub: number;
}

export interface FurnitureThreeTierEstimateResult extends FurnitureEstimateResult {
  tiers: FurnitureTierSummary[];
}

export function calculateFurnitureWithTiers(
  ctx: CompanyPricingContext,
  req: ParametricFurnitureRequest,
  defaultProfile = "retail",
  defaultCalcOverride = "auto",
): FurnitureThreeTierEstimateResult {
  const baseEstimate = calculateParametricFurniture(ctx, req, defaultProfile, defaultCalcOverride);
  const isKitchen = req.furniture_type === "kitchen";

  const basicReq: ParametricFurnitureRequest = {
    ...req,
    facade_type: "ЛДСП",
    hardware_tier: "standard",
    countertop_type: isKitchen ? "laminated" : req.countertop_type,
  };

  const optimalFacade =
    req.facade_type && !req.facade_type.toLowerCase().includes("лдсп") && !req.facade_type.toLowerCase().includes("эмал")
      ? req.facade_type
      : "Пленка";
  const optimalReq: ParametricFurnitureRequest = {
    ...req,
    facade_type: optimalFacade,
    hardware_tier: "comfort",
    countertop_type: isKitchen ? "laminated" : req.countertop_type,
  };

  const premiumReq: ParametricFurnitureRequest = {
    ...req,
    facade_type: "Эмаль",
    hardware_tier: "premium",
    countertop_type: isKitchen ? "compact" : req.countertop_type,
  };

  const basicEst = calculateParametricFurniture(ctx, basicReq, defaultProfile, defaultCalcOverride);
  const optimalEst = calculateParametricFurniture(ctx, optimalReq, defaultProfile, defaultCalcOverride);
  const premiumEst = calculateParametricFurniture(ctx, premiumReq, defaultProfile, defaultCalcOverride);

  // Guarantee monotonic logical progression basic <= optimal <= premium even if custom grids overlap
  const basicTotal = basicEst.totalClientPriceRub;
  const optimalTotal = Math.max(optimalEst.totalClientPriceRub, Math.round(basicTotal * 1.15));
  const premiumTotal = Math.max(premiumEst.totalClientPriceRub, Math.round(optimalTotal * 1.25));

  const tiers: FurnitureTierSummary[] = [
    {
      tierKey: "basic",
      tierName: "Базовый (Эконом)",
      tagline: "Практичное решение для ограниченного бюджета",
      facadeLabel: "ЛДСП (листовые фасады)",
      hardwareLabel: "Стандарт (надежная базовая фурнитура)",
      ...(isKitchen ? { countertopLabel: "Влагостойкая пластиковая 38 мм" } : {}),
      totalClientPriceRub: basicTotal,
      priceRangeMinRub: Math.round((basicTotal * 0.94) / 100) * 100,
      priceRangeMaxRub: Math.round((basicTotal * 1.06) / 100) * 100,
    },
    {
      tierKey: "optimal",
      tierName: "Оптима (Стандарт)",
      tagline: "Лучший баланс цены, внешнего вида и комфорта",
      facadeLabel: optimalFacade === "Пленка" ? "МДФ в пленке ПВХ" : optimalFacade,
      hardwareLabel: "Комфорт (плавное закрывание с доводчиками)",
      ...(isKitchen ? { countertopLabel: "Влагостойкая пластиковая 38 мм (премиум декор)" } : {}),
      totalClientPriceRub: optimalTotal,
      priceRangeMinRub: Math.round((optimalTotal * 0.94) / 100) * 100,
      priceRangeMaxRub: Math.round((optimalTotal * 1.06) / 100) * 100,
    },
    {
      tierKey: "premium",
      tierName: "Премиум",
      tagline: "Максимум долговечности, плавности и дизайнерского вида",
      facadeLabel: "МДФ в эмали",
      hardwareLabel: "Премиум (Blum / Hettich с доводчиками)",
      ...(isKitchen ? { countertopLabel: "Компакт-плита / искусственный камень" } : {}),
      totalClientPriceRub: premiumTotal,
      priceRangeMinRub: Math.round((premiumTotal * 0.94) / 100) * 100,
      priceRangeMaxRub: Math.round((premiumTotal * 1.06) / 100) * 100,
    },
  ];

  return {
    ...baseEstimate,
    tiers,
  };
}

// ---------------------------------------------------------------------------
// 5. DRAFT PROJECT BUILDER FOR MEBEL-PLAN (OPENS IN CALCULATOR & 3D)
// ---------------------------------------------------------------------------

export function buildDraftProjectFromEstimate(params: {
  projectId: string;
  companyId: string;
  req: ParametricFurnitureRequest;
  estimate: FurnitureThreeTierEstimateResult;
  vkGroupId: string;
  vkPeerId?: string;
  clientName?: string;
  clientPhone?: string;
  clientComment?: string;
  leadTemperature?: string;
  preferredCallTime?: string;
  bitrixDealId?: string;
  existingProject?: any;
}): Record<string, any> {
  const {
    projectId,
    companyId,
    req,
    estimate,
    vkGroupId,
    vkPeerId,
    clientName,
    clientPhone,
    clientComment,
    leadTemperature,
    preferredCallTime,
    bitrixDealId,
    existingProject,
  } = params;

  const nowIso = new Date().toISOString();
  const vkDialogUrl = vkPeerId
    ? `https://vk.com/gim${vkGroupId}?sel=${vkPeerId}`
    : `https://vk.com/club${vkGroupId}`;
  const displayName = (clientName || existingProject?.clientInfo?.name || `Клиент ВК #${vkPeerId || "чат"}`).trim();
  const projectName = `ВК (ИИ): ${displayName} — ${estimate.furnitureLabel} (${estimate.dimensionsSummary})`;

  const widthMm = Math.max(400, Math.min(12000, Math.round(Number(req.width_mm) || 2000)));
  const isKitchen = req.furniture_type === "kitchen";
  const isSliding = req.furniture_type === "wardrobe_sliding";
  const heightMm = Math.max(
    400,
    Math.min(3400, Math.round(Number(req.height_mm) || (isKitchen ? (req.anthresole ? 2500 : 2160) : 2400))),
  );
  const depthMm = Math.max(250, Math.min(900, Math.round(Number(req.depth_mm) || 600)));
  const thickness = Number(req.carcass_thickness_mm) || 16;
  const facadeThickness = Number(req.facade_thickness_mm) || 18;
  const carcassBrand = (req.carcass_brand || "ЛДСП").trim();
  const facadeLabel = (req.facade_type || "МДФ Пленка").trim();

  // Build real panel details so the Cutting / Summary tab renders immediately
  const carcassDetails: SharedDetail[] = [];
  const hdfDetails: SharedDetail[] = [];
  const facadeDetails: SharedDetail[] = [];
  let seq = 1;
  const addC = (name: string, w: number, h: number) =>
    carcassDetails.push(makeDetail(`ai_c_${seq++}`, "ЛДСП", name, w, h, thickness, 2));
  const addH = (name: string, w: number, h: number) =>
    hdfDetails.push(makeDetail(`ai_h_${seq++}`, "ХДФ", name, w, h, 3, 0));
  const addF = (name: string, w: number, h: number) =>
    facadeDetails.push(makeDetail(`ai_f_${seq++}`, "Фасад", name, w, h, facadeThickness, 4));

  const kitchenModules: any[] = [];
  if (isKitchen) {
    const wall2 =
      req.layout_shape === "l_shaped" || req.layout_shape === "u_shaped"
        ? Math.max(0, Number(req.second_wall_mm) || 1400)
        : 0;
    const totalLen = widthMm + Math.max(0, wall2 - 600);
    const modCount = Math.max(2, Math.round(totalLen / 600));
    const modW = Math.round(totalLen / modCount);
    let cursorX = 0;

    for (let i = 0; i < modCount; i++) {
      addC(`Боковина нижн. #${i + 1}`, 520, 720);
      addC(`Боковина нижн. #${i + 1}`, 520, 720);
      addC(`Дно нижн. #${i + 1}`, modW - thickness * 2, 520);
      addC(`Полка нижн. #${i + 1}`, modW - thickness * 2, 490);
      addH(`Задняя стенка нижн. #${i + 1}`, modW - 4, 716);
      addF(`Фасад нижн. #${i + 1}`, modW - 4, 716);

      kitchenModules.push({
        id: `ai_lower_${i + 1}`,
        name: i === 0 ? "Тумба под мойку" : i === 1 ? "Тумба с ящиками" : `Нижний шкаф ${modW}`,
        category: "lower",
        filling: i === 0 ? "sink" : i === 1 ? "drawers_3" : modW > 650 ? "doors_2" : "doors_1",
        width: modW,
        height: 720,
        depth: 520,
        x: cursorX,
        y: 100,
        z: 0,
        wall: "back",
        rotationY: 0,
      });

      if (req.upper_cabinets !== false) {
        const upH = req.anthresole ? 920 : 720;
        addC(`Боковина верх. #${i + 1}`, 300, upH);
        addC(`Боковина верх. #${i + 1}`, 300, upH);
        addC(`Дно/Крыша верх. #${i + 1}`, modW - thickness * 2, 300);
        addC(`Дно/Крыша верх. #${i + 1}`, modW - thickness * 2, 300);
        addH(`Задняя стенка верх. #${i + 1}`, modW - 4, upH - 4);
        addF(`Фасад верх. #${i + 1}`, modW - 4, upH - 4);

        kitchenModules.push({
          id: `ai_upper_${i + 1}`,
          name: i === 0 ? "Шкаф-сушка" : `Верхний шкаф ${modW}`,
          category: "upper",
          filling: i === 0 ? "upper_dryer" : modW > 650 ? "upper_doors_2" : "upper_doors_1",
          width: modW,
          height: upH,
          depth: 300,
          x: cursorX,
          y: 1460,
          z: 0,
          wall: "back",
          rotationY: 0,
        });
      }
      cursorX += modW;
    }
  } else {
    const sections = Math.max(2, Math.min(6, Math.round(Number(req.sections_count) || Math.round(widthMm / 650))));
    const secW = Math.round((widthMm - thickness * (sections + 1)) / sections);
    addC("Боковина левая", depthMm, heightMm);
    addC("Боковина правая", depthMm, heightMm);
    addC("Крыша", widthMm - thickness * 2, depthMm);
    addC("Дно", widthMm - thickness * 2, depthMm);
    addH("Задняя стенка", widthMm - 6, heightMm - 86);
    for (let s = 1; s < sections; s++) addC(`Перегородка #${s}`, depthMm - 30, heightMm - 80);
    for (let s = 0; s < sections; s++) {
      for (let p = 0; p < 4; p++) addC(`Полка С${s + 1}.${p + 1}`, secW, depthMm - 40);
    }
    const doors = isSliding ? Math.max(2, Math.round(widthMm / 850)) : Math.max(2, Math.round(widthMm / 480));
    const doorW = Math.round(widthMm / doors) - 4;
    for (let d = 0; d < doors; d++) addF(`Фасад #${d + 1}`, doorW, heightMm - 80);
  }

  const carcassKey = `ЛДСП|${thickness}|${carcassBrand}`;
  const hdfKey = `ХДФ|3|Белый`;
  const facadeKey = `Фасад|${facadeThickness}|${facadeLabel}`;

  const sumArea = (arr: SharedDetail[]) => Number(arr.reduce((s, d) => s + d.area, 0).toFixed(2));
  const sumEdge = (arr: SharedDetail[]) => Number(arr.reduce((s, d) => s + d.edgeLength, 0).toFixed(2));

  const results: Record<string, any> = {
    [carcassKey]: {
      type: "ЛДСП",
      name: `Корпус ${carcassBrand}`,
      color: carcassBrand,
      thickness,
      area: sumArea(carcassDetails),
      edgeLength: sumEdge(carcassDetails),
      details: carcassDetails,
    },
    [hdfKey]: {
      type: "ХДФ",
      name: "ХДФ 3 мм",
      color: "Белый",
      thickness: 3,
      area: sumArea(hdfDetails),
      edgeLength: 0,
      details: hdfDetails,
    },
    [facadeKey]: {
      type: "Фасад",
      name: `Фасад (${facadeLabel})`,
      color: facadeLabel,
      thickness: facadeThickness,
      area: sumArea(facadeDetails),
      edgeLength: sumEdge(facadeDetails),
      details: facadeDetails,
    },
  };

  const sectionsCount = Math.max(2, Math.min(6, Math.round(Number(req.sections_count) || Math.round(widthMm / 650))));
  const sectionW = Math.round((widthMm - thickness * (sectionsCount + 1)) / sectionsCount);
  const constructorScene = {
    version: 1,
    projectName,
    mode: isKitchen ? "kitchen" : "wardrobe",
    room: {
      width: Math.max(3000, widthMm + 800),
      height: Math.max(2700, heightMm + 200),
      depth: Math.max(2400, (req.second_wall_mm || 1600) + 800),
    },
    wardrobe: {
      width: widthMm,
      height: heightMm,
      depth: depthMm,
      plinthHeight: 80,
      thickness,
      hasRoof: true,
      hasBottom: true,
      hasLeftSide: true,
      hasRightSide: true,
      hasBackHDF: true,
      doorType: isSliding ? "sliding" : "swing",
      slidingDoorsCount: Math.max(2, Math.min(5, Math.round(widthMm / 850))),
      mirrorDoors: [],
      sections: Array.from({ length: sectionsCount }).map((_, idx) => ({
        id: `sec_${idx + 1}`,
        name: `Секция ${idx + 1}`,
        width: sectionW,
        shelvesCount: idx % 2 === 0 ? 5 : 2,
        drawersCount: idx === 0 ? Math.min(5, Number(req.drawers_count ?? 2)) : 0,
        drawerHeight: 180,
        hasRodTop: idx % 2 === 1,
        hasRodMid: false,
        hasPantograph: false,
        hasShoeRack: false,
      })),
    },
    kitchenModules,
    materials: {
      carcassDecor: carcassBrand,
      facadeDecor: facadeLabel,
      worktopThickness: 38,
    },
  };

  const b24DealStr = bitrixDealId ? String(bitrixDealId) : existingProject?.bitrix24DealId || "";
  const b24DealNum = b24DealStr && /^\d+$/.test(b24DealStr) ? Number(b24DealStr) : null;

  const summaryRows = estimate.breakdown.map((b, idx) => ({
    id: `ai_row_${idx + 1}`,
    type: "material",
    name: b.title,
    sub: b.spec,
    decor: "-",
    qty: "1 компл.",
    price: b.clientPriceRub,
    total: b.clientPriceRub,
    coef: 1,
  }));

  const mergedClientInfo = {
    name: displayName,
    phone: clientPhone || existingProject?.clientInfo?.phone || "",
    comment: clientComment || existingProject?.clientInfo?.comment || "",
    leadTemperature: leadTemperature || existingProject?.clientInfo?.leadTemperature || "",
    preferredCallTime: preferredCallTime || existingProject?.clientInfo?.preferredCallTime || "",
    vkDialogUrl,
  };

  return {
    ...(existingProject || {}),
    id: projectId,
    name: projectName,
    createdAt: existingProject?.createdAt || nowIso,
    updatedAt: nowIso,
    createdBy: "vk_ai_bot",
    createdByName: "ИИ-менеджер ВКонтакте",
    status: existingProject?.status || "draft",
    source: "ВК (ИИ-менеджер)",
    type: isKitchen ? "Кухня" : isSliding ? "Шкаф-купе" : "Шкаф",
    companyId,
    totalPrice: estimate.totalClientPriceRub,
    vkDialogUrl,
    bitrix24DealId: b24DealStr || undefined,
    b24DealId: b24DealNum,
    clientInfo: mergedClientInfo,
    constructorScene,
    summary: {
      totalPrice: estimate.totalClientPriceRub,
      furnitureLabel: estimate.furnitureLabel,
      dimensionsSummary: estimate.dimensionsSummary,
      tiers: estimate.tiers,
      vkDialogUrl,
    },
    data: {
      ...(existingProject?.data || {}),
      companyId,
      projectName,
      clientName: mergedClientInfo.name,
      clientPhone: mergedClientInfo.phone,
      comment: mergedClientInfo.comment,
      vkDialogUrl,
      bitrix24DealId: b24DealStr || undefined,
      b24DealId: b24DealNum,
      furnitureType: isKitchen ? "Кухня" : isSliding ? "Шкаф-купе" : "Шкаф",
      calcMode: estimate.calcMethodUsed,
      results,
      summaryRows,
      constructorScene,
      aiEstimate: estimate,
      aiRequestParams: req,
      selectedDecor: {
        [carcassKey]: carcassBrand,
        [hdfKey]: "ХДФ|Белый",
        [facadeKey]: facadeLabel,
      },
      facadeType: {
        [facadeKey]: facadeLabel.toLowerCase().includes("лдсп") ? "sheet" : "custom",
      },
      sheetConfigs: {
        [carcassKey]: { width: 2800, height: 2070, name: carcassBrand },
        [hdfKey]: { width: 2440, height: 1830, name: "ХДФ" },
        [facadeKey]: { width: 2800, height: 2070, name: facadeLabel },
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 6. VK MESSAGE SANITIZER & RUSSIAN PHONE PARSER
// ---------------------------------------------------------------------------

export function stripMarkdownForVk(input: string): string {
  if (!input) return "";
  let text = String(input);
  // Remove fenced code blocks markers while preserving inner text
  text = text.replace(/```[a-zA-Z0-9_-]*\n?/g, "").replace(/```/g, "");
  // Convert markdown links [label](url) -> label (url)
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)");
  // Remove ATX headings (#, ##, ###, etc.) at line start
  text = text.replace(/^\s*#{1,6}\s+/gm, "");
  // Convert leading bullet asterisks "* item" to clean bullet "• item"
  text = text.replace(/^\s*\*\s+/gm, "• ");
  // Remove bold/italic/code symbols (** __ * ` #)
  text = text.replace(/\*\*/g, "");
  text = text.replace(/__/g, "");
  text = text.replace(/`+/g, "");
  text = text.replace(/\*/g, "");
  text = text.replace(/#{2,}/g, "");
  // Collapse excessive blank lines
  text = text.replace(/\n{3,}/g, "\n\n").trim();
  return text;
}

export function extractRussianPhone(text: string): string | null {
  if (!text) return null;
  const match = text.match(/(?:\+7|8|7)[\s\-().]*\d{3}[\s\-().]*\d{3}[\s\-().]*\d{2}[\s\-().]*\d{2}/);
  if (!match) return null;
  const digits = match[0].replace(/\D+/g, "");
  if (digits.length !== 11) return null;
  const normalized10 = digits.startsWith("8") || digits.startsWith("7") ? digits.slice(1) : digits;
  if (normalized10.length !== 10) return null;
  return `+7 (${normalized10.slice(0, 3)}) ${normalized10.slice(3, 6)}-${normalized10.slice(6, 8)}-${normalized10.slice(8, 10)}`;
}

