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

export interface BotTierTemplateConfig {
  ldspDecor?: string;
  facadeType?: string;
  facadeCategory?: string;
  facadeMilling?: string;
  hingeProductId?: string;
  drawerSlideProductId?: string;
  handleProductId?: string;
  countertopProductId?: string;
  dryerProductId?: string;
  liftProductId?: string;
  supportProductId?: string;
  plinthProductId?: string;
  plinthCornerProductId?: string;
}

export interface VkBotCalcTemplateConfig {
  basicLdspDecor?: string;
  premiumLdspDecor?: string;
  edgeThicknessCarcass?: string;
  edgeThicknessFacade?: string;
  defaultDrawerDepthMm?: number;
  tiers?: {
    basic?: BotTierTemplateConfig;
    optimal?: BotTierTemplateConfig;
    premium?: BotTierTemplateConfig;
  };
  hingeProductId?: string;
  drawerSlideProductId?: string;
  handleProductId?: string;
  countertopProductId?: string;
  dryerProductId?: string;
  liftProductId?: string;
  supportProductId?: string;
  plinthProductId?: string;
  plinthCornerProductId?: string;
  askQuestionsBeforeCalc?: boolean;
  qualifyingChecklist?: {
    dishwasher?: boolean;
    washer?: boolean;
    fridgeType?: boolean;
    microwave?: boolean;
    countertopMaterial?: boolean;
    sinkType?: boolean;
    appliancesDimensions?: boolean;
  };
  customQuestionsNote?: string;
  estimateDelayMinutes?: number;
  delayAckMessage?: string;
  sendPdfKp?: boolean;
}

export interface ContractSumIncludesConfig {
  materials?: boolean;
  hardware?: boolean;
  services?: boolean;
  delivery?: boolean;
  assembly?: boolean;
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
  botTemplate?: VkBotCalcTemplateConfig;
  contractSumIncludes?: ContractSumIncludesConfig;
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

export type KitchenLayoutType = "straight" | "l_left" | "l_right" | "u_shape";

export interface KitchenModuleInput {
  wall: "center" | "left" | "right";
  category: "lower" | "upper" | "tall" | "anthresole";
  template_code: string;
  width_mm?: number;
}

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
  layout_type?: KitchenLayoutType;
  wall_center_length?: number;
  wall_left_length?: number;
  wall_right_length?: number;
  modules?: KitchenModuleInput[];
  obstacles?: KitchenObstacleInput[];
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

export interface KitchenObstacleInput {
  type: "vent_shaft" | "column" | "partition_wall" | "window" | "door";
  wall: "center" | "left" | "right";
  position_x_mm: number;
  width_mm: number;
  depth_mm?: number;
  height_mm?: number;
  elevation_y_mm?: number;
  name?: string;
}

interface KitchenTemplateSpec {
  code: string;
  name: string;
  category: "lower" | "upper" | "tall" | "anthresole";
  fillingType: string;
  defaultWidth: number;
  height: number;
  depth: number;
  elevationY: number;
  shelvesCount: number;
  drawersCount: number;
  hingeSide?: "left" | "right";
  isCorner?: boolean;
  cornerReturnWidth?: number;
  cornerBlindWidth?: number;
  cornerFillerWidth?: number;
  hasSink?: boolean;
  hasFaucet?: boolean;
  hasOven?: boolean;
  hasCooktop?: boolean;
  hasMicrowave?: boolean;
  hasHood?: boolean;
  hasDishDryer?: boolean;
  hasDishwasher?: boolean;
  hasFridge?: boolean;
  hasInnerDrawer?: boolean;
  hasThermalStrips?: boolean;
}

export const KITCHEN_TEMPLATE_SPECS: Record<string, KitchenTemplateSpec> = {
  // Lower modules
  "L-600-2D": { code: "L-600-2D", name: "Нижняя тумба 2 двери", category: "lower", fillingType: "doors_2", defaultWidth: 600, height: 720, depth: 512, elevationY: 0, shelvesCount: 1, drawersCount: 0 },
  "L-450-1D": { code: "L-450-1D", name: "Нижняя тумба 1 дверь", category: "lower", fillingType: "doors_1", defaultWidth: 450, height: 720, depth: 512, elevationY: 0, shelvesCount: 1, drawersCount: 0, hingeSide: "left" },
  "L-600-3DR": { code: "L-600-3DR", name: "Тумба с 3 ящиками", category: "lower", fillingType: "drawers_3", defaultWidth: 600, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 3 },
  "L-800-2DR": { code: "L-800-2DR", name: "Тумба с 2 глубокими ящиками", category: "lower", fillingType: "drawers_2", defaultWidth: 800, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 2 },
  "L-600-2DR-IN": { code: "L-600-2DR-IN", name: "Тумба 2 ящика + 1 скрытый", category: "lower", fillingType: "drawers_2_inner", defaultWidth: 600, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 2, hasInnerDrawer: true },
  "L-400-4DR": { code: "L-400-4DR", name: "Тумба с 4 ящиками", category: "lower", fillingType: "drawers_4", defaultWidth: 400, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 4 },
  "L-600-SINK": { code: "L-600-SINK", name: "Тумба под мойку", category: "lower", fillingType: "sink", defaultWidth: 600, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 0, hasSink: true, hasFaucet: true },
  "L-600-OVEN": { code: "L-600-OVEN", name: "Тумба под духовку и варочную", category: "lower", fillingType: "oven_cooktop", defaultWidth: 600, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 1, hasOven: true, hasCooktop: true },
  "L-200-BOTTLE": { code: "L-200-BOTTLE", name: "Бутылочница выдвижная", category: "lower", fillingType: "bottle_rack", defaultWidth: 200, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 1 },
  "L-600-DW": { code: "L-600-DW", name: "Встраиваемая ПММ 600", category: "lower", fillingType: "dishwasher", defaultWidth: 600, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 0, hasDishwasher: true },
  "L-450-DW": { code: "L-450-DW", name: "Встраиваемая ПММ 450", category: "lower", fillingType: "dishwasher", defaultWidth: 450, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 0, hasDishwasher: true },
  "L-600-DW-FREE": { code: "L-600-DW-FREE", name: "Отдельностоящая ПММ 600", category: "lower", fillingType: "freestanding_dw", defaultWidth: 600, height: 850, depth: 560, elevationY: 0, shelvesCount: 0, drawersCount: 0, hasDishwasher: true },
  "L-450-DW-FREE": { code: "L-450-DW-FREE", name: "Отдельностоящая ПММ 450", category: "lower", fillingType: "freestanding_dw", defaultWidth: 450, height: 850, depth: 560, elevationY: 0, shelvesCount: 0, drawersCount: 0, hasDishwasher: true },
  "L-650-WASHER-FREE": { code: "L-650-WASHER-FREE", name: "Отдельностоящая стиральная машина", category: "lower", fillingType: "freestanding_washer", defaultWidth: 650, height: 850, depth: 560, elevationY: 0, shelvesCount: 0, drawersCount: 0 },
  "L-600-WASHER-BUILTIN": { code: "L-600-WASHER-BUILTIN", name: "Встраиваемая стиральная машина", category: "lower", fillingType: "built_in_washer", defaultWidth: 600, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 0, hingeSide: "left" },
  "L-1000-CORNER": { code: "L-1000-CORNER", name: "Угловая прямая тумба 90°", category: "lower", fillingType: "corner_lower", defaultWidth: 1000, height: 720, depth: 512, elevationY: 0, shelvesCount: 1, drawersCount: 0, isCorner: true, cornerReturnWidth: 600, cornerBlindWidth: 560, cornerFillerWidth: 50 },
  "L-900-CORNER-SINK": { code: "L-900-CORNER-SINK", name: "Угловая тумба под мойку 90°", category: "lower", fillingType: "corner_lower", defaultWidth: 1000, height: 720, depth: 512, elevationY: 0, shelvesCount: 0, drawersCount: 0, isCorner: true, cornerReturnWidth: 600, cornerBlindWidth: 560, cornerFillerWidth: 50, hasSink: true, hasFaucet: true },
  // Upper modules
  "U-600-2D": { code: "U-600-2D", name: "Верхний шкаф 2 двери", category: "upper", fillingType: "upper_doors_2", defaultWidth: 600, height: 720, depth: 350, elevationY: 1460, shelvesCount: 2, drawersCount: 0 },
  "U-450-1D": { code: "U-450-1D", name: "Верхний шкаф 1 дверь", category: "upper", fillingType: "upper_doors_1", defaultWidth: 450, height: 720, depth: 350, elevationY: 1460, shelvesCount: 2, drawersCount: 0, hingeSide: "left" },
  "U-600-DRYER": { code: "U-600-DRYER", name: "Верхний шкаф-сушка", category: "upper", fillingType: "upper_dryer", defaultWidth: 600, height: 720, depth: 350, elevationY: 1460, shelvesCount: 0, drawersCount: 0, hasDishDryer: true },
  "U-600-HOOD": { code: "U-600-HOOD", name: "Шкаф под встроенную вытяжку", category: "upper", fillingType: "upper_hood", defaultWidth: 600, height: 560, depth: 350, elevationY: 1620, shelvesCount: 1, drawersCount: 0, hasHood: true },
  "U-800-LIFT": { code: "U-800-LIFT", name: "Шкаф с 2 подъемными фасадами", category: "upper", fillingType: "upper_lift_2", defaultWidth: 800, height: 720, depth: 350, elevationY: 1460, shelvesCount: 1, drawersCount: 0 },
  "U-600-CORNER": { code: "U-600-CORNER", name: "Верхний угловой шкаф 90°", category: "upper", fillingType: "upper_corner", defaultWidth: 750, height: 720, depth: 350, elevationY: 1460, shelvesCount: 2, drawersCount: 0, isCorner: true, cornerReturnWidth: 400, cornerBlindWidth: 350, cornerFillerWidth: 50 },
  "U-600-OPEN": { code: "U-600-OPEN", name: "Открытая полка / ниша", category: "upper", fillingType: "upper_open", defaultWidth: 600, height: 340, depth: 350, elevationY: 1460, shelvesCount: 0, drawersCount: 0 },
  // Tall modules
  "T-600-OVEN-MW-1D": { code: "T-600-OVEN-MW-1D", name: "Пенал под духовку и СВЧ (1 ящик)", category: "tall", fillingType: "tall_oven_micro_1drawer", defaultWidth: 600, height: 2080, depth: 560, elevationY: 0, shelvesCount: 1, drawersCount: 1, hasOven: true, hasMicrowave: true, hasThermalStrips: true },
  "T-600-OVEN-MW-2D": { code: "T-600-OVEN-MW-2D", name: "Пенал под духовку и СВЧ (2 ящика)", category: "tall", fillingType: "tall_oven_micro_2drawers", defaultWidth: 600, height: 2080, depth: 560, elevationY: 0, shelvesCount: 1, drawersCount: 2, hasOven: true, hasMicrowave: true, hasThermalStrips: true },
  "T-600-OVEN-MW": { code: "T-600-OVEN-MW", name: "Пенал под духовку и СВЧ", category: "tall", fillingType: "tall_oven_micro", defaultWidth: 600, height: 2080, depth: 560, elevationY: 0, shelvesCount: 2, drawersCount: 2, hasOven: true, hasMicrowave: true, hasThermalStrips: true },
  "T-600-FRIDGE": { code: "T-600-FRIDGE", name: "Пенал под встроенный холодильник", category: "tall", fillingType: "tall_fridge", defaultWidth: 600, height: 2080, depth: 560, elevationY: 0, shelvesCount: 1, drawersCount: 0, hasFridge: true },
  "T-600-FRIDGE-FREE": { code: "T-600-FRIDGE-FREE", name: "Отдельностоящий холодильник", category: "tall", fillingType: "tall_fridge", defaultWidth: 600, height: 1850, depth: 600, elevationY: 0, shelvesCount: 0, drawersCount: 0, hasFridge: true },
  "T-450-PANTRY": { code: "T-450-PANTRY", name: "Пенал-колонка с полками", category: "tall", fillingType: "tall_pantry", defaultWidth: 450, height: 2080, depth: 560, elevationY: 0, shelvesCount: 5, drawersCount: 0 },
  // Anthresole modules
  "A-600-LIFT": { code: "A-600-LIFT", name: "Антресоль глубокая 560мм", category: "anthresole", fillingType: "anthresole_1", defaultWidth: 600, height: 360, depth: 560, elevationY: 2180, shelvesCount: 0, drawersCount: 0 },
  "A-600-UPPER": { code: "A-600-UPPER", name: "Антресоль верхняя 350мм", category: "anthresole", fillingType: "anthresole_1", defaultWidth: 600, height: 360, depth: 350, elevationY: 2180, shelvesCount: 0, drawersCount: 0 },
};

export function resolveKitchenTemplateSpec(
  templateCode?: string,
  category?: "lower" | "upper" | "tall" | "anthresole",
  widthMm?: number,
): KitchenTemplateSpec {
  const codeUp = String(templateCode || "").trim().toUpperCase();
  if (codeUp && KITCHEN_TEMPLATE_SPECS[codeUp]) {
    return KITCHEN_TEMPLATE_SPECS[codeUp];
  }
  const cat = category || (codeUp.startsWith("U-") ? "upper" : codeUp.startsWith("T-") ? "tall" : codeUp.startsWith("A-") ? "anthresole" : "lower");
  const w = Number(widthMm) || 600;

  if (cat === "tall") {
    if (codeUp.includes("FRIDGE")) return KITCHEN_TEMPLATE_SPECS["T-600-FRIDGE"];
    if (codeUp.includes("1D")) return KITCHEN_TEMPLATE_SPECS["T-600-OVEN-MW-1D"];
    if (codeUp.includes("OVEN") || codeUp.includes("MW")) return KITCHEN_TEMPLATE_SPECS["T-600-OVEN-MW-2D"];
    return KITCHEN_TEMPLATE_SPECS["T-450-PANTRY"];
  }
  if (cat === "anthresole") {
    if (codeUp.includes("UPPER")) return KITCHEN_TEMPLATE_SPECS["A-600-UPPER"];
    return KITCHEN_TEMPLATE_SPECS["A-600-LIFT"];
  }
  if (cat === "upper") {
    if (codeUp.includes("CORNER")) return KITCHEN_TEMPLATE_SPECS["U-600-CORNER"];
    if (codeUp.includes("OPEN") || codeUp.includes("SHELF")) return KITCHEN_TEMPLATE_SPECS["U-600-OPEN"];
    if (codeUp.includes("DRYER")) return KITCHEN_TEMPLATE_SPECS["U-600-DRYER"];
    if (codeUp.includes("HOOD")) return KITCHEN_TEMPLATE_SPECS["U-600-HOOD"];
    if (codeUp.includes("LIFT")) return KITCHEN_TEMPLATE_SPECS["U-800-LIFT"];
    return w < 550 ? KITCHEN_TEMPLATE_SPECS["U-450-1D"] : KITCHEN_TEMPLATE_SPECS["U-600-2D"];
  }
  // lower
  if (codeUp.includes("CORNER") && codeUp.includes("SINK")) return KITCHEN_TEMPLATE_SPECS["L-900-CORNER-SINK"];
  if (codeUp.includes("CORNER")) return KITCHEN_TEMPLATE_SPECS["L-1000-CORNER"];
  if (codeUp.includes("SINK")) return KITCHEN_TEMPLATE_SPECS["L-600-SINK"];
  if (codeUp.includes("OVEN")) return KITCHEN_TEMPLATE_SPECS["L-600-OVEN"];
  if (codeUp.includes("BOTTLE")) return KITCHEN_TEMPLATE_SPECS["L-200-BOTTLE"];
  if (codeUp.includes("WASHER") && codeUp.includes("FREE")) return KITCHEN_TEMPLATE_SPECS["L-650-WASHER-FREE"];
  if (codeUp.includes("WASHER")) return KITCHEN_TEMPLATE_SPECS["L-600-WASHER-BUILTIN"];
  if (codeUp.includes("DW") && codeUp.includes("FREE")) return w <= 500 ? KITCHEN_TEMPLATE_SPECS["L-450-DW-FREE"] : KITCHEN_TEMPLATE_SPECS["L-600-DW-FREE"];
  if (codeUp.includes("DW")) return w <= 500 ? KITCHEN_TEMPLATE_SPECS["L-450-DW"] : KITCHEN_TEMPLATE_SPECS["L-600-DW"];
  if (codeUp.includes("4DR")) return KITCHEN_TEMPLATE_SPECS["L-400-4DR"];
  if (codeUp.includes("3DR")) return KITCHEN_TEMPLATE_SPECS["L-600-3DR"];
  if (codeUp.includes("2DR-IN")) return KITCHEN_TEMPLATE_SPECS["L-600-2DR-IN"];
  if (codeUp.includes("2DR")) return KITCHEN_TEMPLATE_SPECS["L-800-2DR"];
  return w < 550 ? KITCHEN_TEMPLATE_SPECS["L-450-1D"] : KITCHEN_TEMPLATE_SPECS["L-600-2D"];
}

export function normalizeKitchenLayoutType(raw: any): KitchenLayoutType | null {
  const s = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
  if (!s) return null;
  if (s === "straight" || s === "прямая" || s === "линейная") return "straight";
  if (s === "u_shape" || s === "u_shaped" || s === "u" || s === "п_образная" || s === "п") return "u_shape";
  if (s === "l_left" || s === "corner_left" || s === "left_l" || s === "г_левая" || s === "угловая_левая") return "l_left";
  if (s === "l_right" || s === "corner_right" || s === "right_l" || s === "г_правая" || s === "угловая_правая") return "l_right";
  if (s === "l_shaped" || s === "l_shape" || s === "l" || s === "corner" || s === "угловая" || s === "г_образная" || s === "г") {
    return "l_left";
  }
  return null;
}

export function resolveKitchenLayoutParams(req: ParametricFurnitureRequest): {
  layoutType: KitchenLayoutType;
  layoutShape: "straight" | "l_shaped" | "u_shaped";
  wallCenterMm: number;
  wallLeftMm: number;
  wallRightMm: number;
} {
  const mods = Array.isArray(req.modules) ? req.modules : [];
  const hasLeftMods = mods.some((m) => String(m?.wall || "").toLowerCase() === "left");
  const hasRightMods = mods.some((m) => String(m?.wall || "").toLowerCase() === "right");
  const hasCornerMod = mods.some((m) => String(m?.template_code || "").toUpperCase().includes("CORNER"));
  const rawLeftLen = Number(req.wall_left_length) || 0;
  const rawRightLen = Number(req.wall_right_length) || 0;
  const rawSecondLen = Number(req.second_wall_mm) || 0;
  const rawThirdLen = Number(req.third_wall_mm) || 0;

  const normalizedExplicit = normalizeKitchenLayoutType(req.layout_type);
  const rawLayoutTypeStr = String(req.layout_type || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const isGenericCorner = ["l_shaped", "l_shape", "l", "corner", "угловая", "г_образная", "г"].includes(rawLayoutTypeStr);

  let layoutType: KitchenLayoutType = "straight";
  if (normalizedExplicit && normalizedExplicit !== "straight") {
    if (isGenericCorner) {
      layoutType =
        (hasRightMods && !hasLeftMods) || (rawRightLen > 0 && rawLeftLen <= 0)
          ? "l_right"
          : hasLeftMods && hasRightMods
            ? "u_shape"
            : "l_left";
    } else {
      layoutType = normalizedExplicit;
    }
  } else if (hasLeftMods && hasRightMods) {
    layoutType = "u_shape";
  } else if (hasLeftMods) {
    layoutType = "l_left";
  } else if (hasRightMods) {
    layoutType = "l_right";
  } else if (rawLeftLen > 0 && rawRightLen > 0) {
    layoutType = "u_shape";
  } else if (rawLeftLen > 0) {
    layoutType = "l_left";
  } else if (rawRightLen > 0) {
    layoutType = "l_right";
  } else if (req.layout_shape === "u_shaped" || rawThirdLen > 0) {
    layoutType = "u_shape";
  } else if (req.layout_shape === "l_shaped" || rawSecondLen > 0 || hasCornerMod) {
    layoutType = rawRightLen > 0 && rawLeftLen <= 0 ? "l_right" : "l_left";
  } else if (normalizedExplicit === "straight") {
    layoutType = "straight";
  }

  // Even if explicit layout_type was l_left/l_right, upgrade to u_shape if BOTH wings have modules or lengths
  if ((layoutType === "l_left" || layoutType === "l_right") && ((hasLeftMods && hasRightMods) || (rawLeftLen > 0 && rawRightLen > 0))) {
    layoutType = "u_shape";
  }

  const layoutShape: "straight" | "l_shaped" | "u_shaped" =
    layoutType === "u_shape" ? "u_shaped" : layoutType === "l_left" || layoutType === "l_right" ? "l_shaped" : "straight";

  const wallCenterMm = Math.max(
    1000,
    Math.min(12000, Math.round(Number(req.wall_center_length) || Number(req.width_mm) || 2400)),
  );
  const hasLeftWing = layoutType === "l_left" || layoutType === "u_shape";
  const hasRightWing = layoutType === "l_right" || layoutType === "u_shape";

  const wallLeftMm = hasLeftWing
    ? Math.max(1000, Math.min(8000, Math.round(rawLeftLen || rawSecondLen || 1600)))
    : 0;
  const wallRightMm = hasRightWing
    ? Math.max(
        1000,
        Math.min(
          8000,
          Math.round(
            rawRightLen ||
              (layoutType === "u_shape" ? rawThirdLen || rawSecondLen : rawSecondLen) ||
              1600,
          ),
        ),
      )
    : 0;

  return { layoutType, layoutShape, wallCenterMm, wallLeftMm, wallRightMm };
}

function getKitchenModuleDoorsAndHinges(mod: {
  templateCode?: string;
  code?: string;
  fillingType?: string;
  category?: string;
  width?: number;
  height?: number;
  drawersCount?: number;
  isCorner?: boolean;
  cornerBlindWidth?: number;
}): { swingDoors: number; facadePanels: number; hinges: number; isLift: boolean; skipCarcassAndFacade: boolean } {
  const code = String(mod.templateCode || mod.code || "").toUpperCase();
  const ft = String(mod.fillingType || "").toLowerCase();
  const w = Math.max(150, Number(mod.width) || 600);
  const h = Math.max(200, Number(mod.height) || 720);
  const drawers = Math.max(0, Number(mod.drawersCount) || 0);

  if (ft === "freestanding_dw" || ft === "freestanding_washer" || code === "T-600-FRIDGE-FREE") {
    return { swingDoors: 0, facadePanels: 0, hinges: 0, isLift: false, skipCarcassAndFacade: true };
  }
  if (ft === "upper_open") {
    return { swingDoors: 0, facadePanels: 0, hinges: 0, isLift: false, skipCarcassAndFacade: false };
  }
  if (ft === "oven_cooktop" || ft === "bottle_rack") {
    return { swingDoors: 0, facadePanels: drawers > 0 ? drawers : 1, hinges: 0, isLift: false, skipCarcassAndFacade: false };
  }
  if (ft === "dishwasher") {
    // Integrated dishwasher takes a facade panel attached to the DW door (no cabinet hinges needed)
    return { swingDoors: 0, facadePanels: 1, hinges: 0, isLift: false, skipCarcassAndFacade: false };
  }
  if (ft === "built_in_washer") {
    return { swingDoors: 1, facadePanels: 1, hinges: 2, isLift: false, skipCarcassAndFacade: false };
  }
  if (ft.startsWith("drawers_")) {
    return { swingDoors: 0, facadePanels: drawers, hinges: 0, isLift: false, skipCarcassAndFacade: false };
  }
  if (ft === "corner_lower" || ft === "upper_corner" || mod.isCorner) {
    // Straight blind-corner module always has 1 active hinged door
    return { swingDoors: 1, facadePanels: 1, hinges: h >= 900 ? 3 : 2, isLift: false, skipCarcassAndFacade: false };
  }
  if (ft === "upper_lift_2") {
    return { swingDoors: 0, facadePanels: 2, hinges: 0, isLift: true, skipCarcassAndFacade: false };
  }
  if (ft === "anthresole_1" || mod.category === "anthresole") {
    // Anthresole uses lift hardware by default (or 2 hinges if not lift — treat as lift mechanism)
    return { swingDoors: 0, facadePanels: 1, hinges: 0, isLift: true, skipCarcassAndFacade: false };
  }
  if (ft === "tall_fridge") {
    // Built-in fridge column: 2 doors (lower freezer + upper cooling) -> 2 hinges each = 4 hinges
    return { swingDoors: 2, facadePanels: 2, hinges: 4, isLift: false, skipCarcassAndFacade: false };
  }
  if (ft.startsWith("tall_oven_micro")) {
    // Upper compartment above microwave (1 door) + lower compartment (drawers or 1 door)
    const swingDoors = drawers > 0 ? 1 : 2;
    return { swingDoors, facadePanels: swingDoors + drawers, hinges: swingDoors * 2, isLift: false, skipCarcassAndFacade: false };
  }
  if (ft === "tall_pantry") {
    const swingDoors = w > 650 ? 2 : 1;
    const hingesPerDoor = h >= 1800 ? 4 : h >= 900 ? 3 : 2;
    return { swingDoors, facadePanels: swingDoors, hinges: swingDoors * hingesPerDoor, isLift: false, skipCarcassAndFacade: false };
  }
  if (ft === "doors_1" || ft === "upper_doors_1") {
    return { swingDoors: 1, facadePanels: 1, hinges: h >= 900 ? 3 : 2, isLift: false, skipCarcassAndFacade: false };
  }
  // doors_2, upper_doors_2, upper_dryer, upper_hood, sink
  const swingDoors = w >= 550 ? 2 : 1;
  return {
    swingDoors,
    facadePanels: swingDoors,
    hinges: swingDoors * (h >= 900 ? 3 : 2),
    isLift: false,
    skipCarcassAndFacade: false,
  };
}

interface BuiltKitchenSceneResult {
  layoutType: KitchenLayoutType;
  wallCenterLength: number;
  wallLeftLength: number;
  wallRightLength: number;
  modules: any[];
  obstacles: any[];
  hasAnthresole: boolean;
  totalDrawers: number;
  totalDoors: number;
  totalHinges: number;
  totalLinearMeters: number;
}

function buildKitchenSceneModules(req: ParametricFurnitureRequest): BuiltKitchenSceneResult {
  const { layoutType, wallCenterMm, wallLeftMm, wallRightMm } = resolveKitchenLayoutParams(req);
  const hasLeftWing = layoutType === "l_left" || layoutType === "u_shape";
  const hasRightWing = layoutType === "l_right" || layoutType === "u_shape";

  const rawModules = Array.isArray(req.modules) ? req.modules.filter((m) => m && typeof m === "object") : [];

  type ResolvedInputMod = {
    wall: "center" | "left" | "right";
    spec: KitchenTemplateSpec;
    width: number;
    hingeOverride?: "left" | "right";
  };

  const mapWallForLayout = (rawWall: any): "center" | "left" | "right" => {
    const w = String(rawWall || "center").toLowerCase();
    if (layoutType === "straight") return "center";
    if (w === "left") return hasLeftWing ? "left" : "right";
    if (w === "right") return hasRightWing ? "right" : "left";
    return "center";
  };

  const byWall: Record<"center" | "left" | "right", { floor: ResolvedInputMod[]; upper: ResolvedInputMod[]; anthresole: ResolvedInputMod[] }> = {
    center: { floor: [], upper: [], anthresole: [] },
    left: { floor: [], upper: [], anthresole: [] },
    right: { floor: [], upper: [], anthresole: [] },
  };

  if (rawModules.length > 0) {
    for (const item of rawModules) {
      const spec = resolveKitchenTemplateSpec(item.template_code, item.category, item.width_mm);
      const wall = mapWallForLayout(item.wall);
      const width = Math.max(
        150,
        Math.min(1400, Math.round(Number(item.width_mm) || spec.defaultWidth)),
      );
      const entry: ResolvedInputMod = { wall, spec, width };
      if (spec.category === "upper") {
        byWall[wall].upper.push(entry);
      } else if (spec.category === "anthresole") {
        byWall[wall].anthresole.push(entry);
      } else {
        byWall[wall].floor.push(entry);
      }
    }

    // Enforce collision-free 90° corner junctions on 'center' wall
    const extractCornerFromWing = (wing: "left" | "right", band: "floor" | "upper"): ResolvedInputMod | null => {
      const idx = byWall[wing][band].findIndex((m) => m.spec.isCorner);
      if (idx >= 0) {
        const [removed] = byWall[wing][band].splice(idx, 1);
        return { ...removed, wall: "center" };
      }
      return null;
    };

    if (hasLeftWing) {
      const leftCornerIdx = byWall.center.floor.findIndex((m) => m.spec.isCorner);
      if (leftCornerIdx >= 0) {
        const [cMod] = byWall.center.floor.splice(leftCornerIdx, 1);
        cMod.hingeOverride = "left";
        byWall.center.floor.unshift(cMod);
      } else {
        const stolen = extractCornerFromWing("left", "floor");
        if (stolen) {
          stolen.hingeOverride = "left";
          byWall.center.floor.unshift(stolen);
        } else if (byWall.left.floor.length > 0) {
          const spec = KITCHEN_TEMPLATE_SPECS["L-1000-CORNER"];
          byWall.center.floor.unshift({ wall: "center", spec, width: spec.defaultWidth, hingeOverride: "left" });
        }
      }
      // Strip any stray extra corner modules left on left wing floor
      byWall.left.floor = byWall.left.floor.filter((m) => !m.spec.isCorner);

      // Upper corner on left junction
      const centerStartsWithTall = byWall.center.floor[0]?.spec.category === "tall";
      if (!centerStartsWithTall && byWall.left.upper.length > 0 && byWall.center.upper.length > 0) {
        const uIdx = byWall.center.upper.findIndex((m) => m.spec.isCorner);
        if (uIdx >= 0) {
          const [uMod] = byWall.center.upper.splice(uIdx, 1);
          uMod.hingeOverride = "left";
          byWall.center.upper.unshift(uMod);
        } else {
          const stolenU = extractCornerFromWing("left", "upper");
          if (stolenU) {
            stolenU.hingeOverride = "left";
            byWall.center.upper.unshift(stolenU);
          } else {
            const uSpec = KITCHEN_TEMPLATE_SPECS["U-600-CORNER"];
            byWall.center.upper.unshift({ wall: "center", spec: uSpec, width: uSpec.defaultWidth, hingeOverride: "left" });
          }
        }
      }
      byWall.left.upper = byWall.left.upper.filter((m) => !m.spec.isCorner);
    }

    if (hasRightWing) {
      // Find a right corner module (avoid stealing the left corner at index 0 when u_shape)
      const searchStart = hasLeftWing ? 1 : 0;
      const relIdx = byWall.center.floor.slice(searchStart).findIndex((m) => m.spec.isCorner);
      if (relIdx >= 0) {
        const [cMod] = byWall.center.floor.splice(searchStart + relIdx, 1);
        cMod.hingeOverride = "right";
        byWall.center.floor.push(cMod);
      } else {
        const stolen = extractCornerFromWing("right", "floor");
        if (stolen) {
          stolen.hingeOverride = "right";
          byWall.center.floor.push(stolen);
        } else if (byWall.right.floor.length > 0) {
          const spec = KITCHEN_TEMPLATE_SPECS["L-1000-CORNER"];
          byWall.center.floor.push({ wall: "center", spec, width: spec.defaultWidth, hingeOverride: "right" });
        }
      }
      byWall.right.floor = byWall.right.floor.filter((m) => !m.spec.isCorner);

      // Upper corner on right junction
      const centerEndsWithTall = byWall.center.floor[byWall.center.floor.length - 1]?.spec.category === "tall";
      if (!centerEndsWithTall && byWall.right.upper.length > 0 && byWall.center.upper.length > 0) {
        const uStart = hasLeftWing ? 1 : 0;
        const uRelIdx = byWall.center.upper.slice(uStart).findIndex((m) => m.spec.isCorner);
        if (uRelIdx >= 0) {
          const [uMod] = byWall.center.upper.splice(uStart + uRelIdx, 1);
          uMod.hingeOverride = "right";
          byWall.center.upper.push(uMod);
        } else {
          const stolenU = extractCornerFromWing("right", "upper");
          if (stolenU) {
            stolenU.hingeOverride = "right";
            byWall.center.upper.push(stolenU);
          } else {
            const uSpec = KITCHEN_TEMPLATE_SPECS["U-600-CORNER"];
            byWall.center.upper.push({ wall: "center", spec: uSpec, width: uSpec.defaultWidth, hingeOverride: "right" });
          }
        }
      }
      byWall.right.upper = byWall.right.upper.filter((m) => !m.spec.isCorner);
    }
  } else {
    // Fallback parametric auto-generation honoring layout_type (straight / l_left / l_right / u_shape)
    const hasUpper = req.upper_cabinets !== false;
    const hasAnth = Boolean(req.anthresole);

    const fillSpanWithLower = (
      wall: "center" | "left" | "right",
      spanMm: number,
      opts: { includeSink?: boolean; includeOven?: boolean; includeDw?: boolean },
    ) => {
      let rem = Math.max(0, spanMm);
      const pick = (code: string, maxW?: number) => {
        const spec = KITCHEN_TEMPLATE_SPECS[code];
        const w = maxW ? Math.min(spec.defaultWidth, maxW) : spec.defaultWidth;
        if (rem >= w - 50 && w >= 200) {
          const actualW = Math.min(w, rem);
          byWall[wall].floor.push({ wall, spec, width: actualW });
          rem -= actualW;
          return true;
        }
        return false;
      };

      if (opts.includeSink) pick("L-600-SINK");
      if (opts.includeDw && rem >= 600) pick("L-600-DW");
      if (opts.includeOven && rem >= 600) pick("L-600-OVEN");
      if (rem >= 600) pick("L-600-3DR");

      while (rem >= 300) {
        if (rem >= 950) {
          const spec = KITCHEN_TEMPLATE_SPECS["L-600-2D"];
          byWall[wall].floor.push({ wall, spec, width: 600 });
          rem -= 600;
        } else if (rem >= 550 && rem <= 850) {
          const spec = KITCHEN_TEMPLATE_SPECS["L-600-2D"];
          byWall[wall].floor.push({ wall, spec, width: rem });
          rem = 0;
        } else {
          const spec = KITCHEN_TEMPLATE_SPECS["L-450-1D"];
          byWall[wall].floor.push({ wall, spec, width: rem });
          rem = 0;
        }
      }
    };

    const fillSpanWithUpper = (
      wall: "center" | "left" | "right",
      spanMm: number,
      opts: { includeDryer?: boolean; includeHood?: boolean },
    ) => {
      let rem = Math.max(0, spanMm);
      if (opts.includeDryer && rem >= 550) {
        const w = Math.min(600, rem);
        byWall[wall].upper.push({ wall, spec: KITCHEN_TEMPLATE_SPECS["U-600-DRYER"], width: w });
        rem -= w;
      }
      if (opts.includeHood && rem >= 550) {
        const w = Math.min(600, rem);
        byWall[wall].upper.push({ wall, spec: KITCHEN_TEMPLATE_SPECS["U-600-HOOD"], width: w });
        rem -= w;
      }
      while (rem >= 300) {
        if (rem >= 950) {
          byWall[wall].upper.push({ wall, spec: KITCHEN_TEMPLATE_SPECS["U-600-2D"], width: 600 });
          rem -= 600;
        } else if (rem >= 550) {
          byWall[wall].upper.push({ wall, spec: KITCHEN_TEMPLATE_SPECS["U-600-2D"], width: rem });
          rem = 0;
        } else {
          byWall[wall].upper.push({ wall, spec: KITCHEN_TEMPLATE_SPECS["U-450-1D"], width: rem });
          rem = 0;
        }
      }
    };

    const fillSpanWithAnthresole = (wall: "center" | "left" | "right", spanMm: number) => {
      let rem = Math.max(0, spanMm);
      while (rem >= 300) {
        const w = rem >= 950 ? 600 : rem;
        byWall[wall].anthresole.push({ wall, spec: KITCHEN_TEMPLATE_SPECS["A-600-LIFT"], width: w });
        rem -= w;
      }
    };

    // Center wall
    let centerFloorAvail = wallCenterMm;
    if (hasLeftWing) {
      const spec = KITCHEN_TEMPLATE_SPECS["L-900-CORNER-SINK"];
      byWall.center.floor.push({ wall: "center", spec, width: spec.defaultWidth, hingeOverride: "left" });
      centerFloorAvail -= spec.defaultWidth;
    }
    if (hasRightWing) {
      centerFloorAvail -= 1000;
    }
    fillSpanWithLower("center", Math.max(600, centerFloorAvail), {
      includeSink: !hasLeftWing,
      includeOven: true,
      includeDw: centerFloorAvail >= 1200,
    });
    if (hasRightWing) {
      const spec = KITCHEN_TEMPLATE_SPECS["L-1000-CORNER"];
      byWall.center.floor.push({ wall: "center", spec, width: spec.defaultWidth, hingeOverride: "right" });
    }

    if (hasUpper) {
      let centerUpperAvail = wallCenterMm;
      if (hasLeftWing) {
        const uSpec = KITCHEN_TEMPLATE_SPECS["U-600-CORNER"];
        byWall.center.upper.push({ wall: "center", spec: uSpec, width: uSpec.defaultWidth, hingeOverride: "left" });
        centerUpperAvail -= uSpec.defaultWidth;
      }
      if (hasRightWing) {
        centerUpperAvail -= 750;
      }
      fillSpanWithUpper("center", Math.max(600, centerUpperAvail), {
        includeDryer: true,
        includeHood: true,
      });
      if (hasRightWing) {
        const uSpec = KITCHEN_TEMPLATE_SPECS["U-600-CORNER"];
        byWall.center.upper.push({ wall: "center", spec: uSpec, width: uSpec.defaultWidth, hingeOverride: "right" });
      }
    }
    if (hasAnth) {
      fillSpanWithAnthresole("center", wallCenterMm);
    }

    if (hasLeftWing) {
      fillSpanWithLower("left", Math.max(600, wallLeftMm - 600), {});
      if (hasUpper) fillSpanWithUpper("left", Math.max(600, wallLeftMm - 400), {});
      if (hasAnth) fillSpanWithAnthresole("left", Math.max(600, wallLeftMm - 600));
    }
    if (hasRightWing) {
      fillSpanWithLower("right", Math.max(600, wallRightMm - 600), {});
      if (hasUpper) fillSpanWithUpper("right", Math.max(600, wallRightMm - 400), {});
      if (hasAnth) fillSpanWithAnthresole("right", Math.max(600, wallRightMm - 600));
    }
  }

  // Fit flexible module widths cleanly to target wall spans so there are no awkward gaps or protruding blinds
  const isFixedWidthMod = (m: ResolvedInputMod): boolean => {
    const ft = m.spec.fillingType;
    if (
      ft === "dishwasher" ||
      ft === "freestanding_dw" ||
      ft === "freestanding_washer" ||
      ft === "built_in_washer" ||
      ft === "oven_cooktop" ||
      ft === "bottle_rack" ||
      ft === "tall_fridge" ||
      ft === "tall_oven_micro" ||
      ft === "tall_oven_micro_1drawer" ||
      ft === "tall_oven_micro_2drawers"
    ) {
      return true;
    }
    return false;
  };

  const fitBandToSpan = (items: ResolvedInputMod[], targetSpanMm: number, minSpanOnly = false) => {
    if (items.length === 0 || targetSpanMm <= 0) return;
    const totalW = items.reduce((s, it) => s + it.width, 0);
    let diff = Math.round((targetSpanMm - totalW) / 10) * 10;
    if (Math.abs(diff) < 20) return;
    // Don't wildly deform a single tiny cabinet if user gave a huge wall with sparse modules
    if (minSpanOnly && diff > 0) return;
    if (diff > 550) return;

    const flexIndices: number[] = [];
    items.forEach((it, idx) => {
      if (!isFixedWidthMod(it) && !it.spec.isCorner) flexIndices.push(idx);
    });
    // Fallback to corner modules if no regular flex modules exist (keep corners safe 850..1100 / 650..900)
    const fallbackIndices: number[] =
      flexIndices.length > 0
        ? flexIndices
        : items
            .map((it, idx) => (it.spec.isCorner ? idx : -1))
            .filter((idx) => idx >= 0);

    if (fallbackIndices.length === 0) return;

    const boundsFor = (it: ResolvedInputMod): [number, number] => {
      if (it.spec.isCorner) {
        return it.spec.category === "upper" ? [650, 900] : [850, 1100];
      }
      if (it.spec.fillingType === "doors_2" || it.spec.fillingType === "upper_doors_2" || it.spec.fillingType === "upper_dryer" || it.spec.fillingType === "upper_hood" || it.spec.fillingType === "upper_lift_2") {
        return [500, 1000];
      }
      if (it.spec.fillingType === "drawers_2" || it.spec.fillingType === "drawers_3" || it.spec.fillingType === "drawers_2_inner") {
        return [400, 1000];
      }
      return [300, 900];
    };

    let safety = 0;
    while (Math.abs(diff) >= 10 && safety < 120) {
      safety++;
      let moved = false;
      const step = diff > 0 ? 10 : -10;
      for (const idx of fallbackIndices) {
        if (Math.abs(diff) < 10) break;
        const it = items[idx];
        const [minW, maxW] = boundsFor(it);
        const nextW = it.width + step;
        if (nextW >= minW && nextW <= maxW) {
          it.width = nextW;
          diff -= step;
          moved = true;
        }
      }
      if (!moved) break;
    }
  };

  fitBandToSpan(byWall.center.floor, wallCenterMm);
  fitBandToSpan(byWall.center.upper, wallCenterMm, true);
  fitBandToSpan(byWall.center.anthresole, wallCenterMm, true);
  if (hasLeftWing) {
    fitBandToSpan(byWall.left.floor, Math.max(400, wallLeftMm - 600));
    fitBandToSpan(byWall.left.upper, Math.max(400, wallLeftMm - 400), true);
  }
  if (hasRightWing) {
    fitBandToSpan(byWall.right.floor, Math.max(400, wallRightMm - 600));
    fitBandToSpan(byWall.right.upper, Math.max(400, wallRightMm - 400), true);
  }

  // Place all modules onto exact coordinates along center / left / right walls without collisions
  const placedModules: any[] = [];
  const wallMaxExtent: Record<"center" | "left" | "right", number> = { center: 0, left: 0, right: 0 };
  let modSeq = 1;
  let totalDrawers = 0;
  let totalDoors = 0;
  let totalHinges = 0;

  const centerFloorSum = byWall.center.floor.reduce((acc, it) => acc + it.width, 0);
  const centerUpperSum = byWall.center.upper.reduce((acc, it) => acc + it.width, 0);
  const centerAnchorTarget = Math.max(wallCenterMm, centerFloorSum, centerUpperSum, 1800);

  const normalizedObstacles: any[] = Array.isArray(req.obstacles)
    ? req.obstacles
        .filter((o) => o && typeof o === "object" && Number(o.width_mm) > 0)
        .map((o, idx) => {
          const wall = mapWallForLayout(o.wall);
          const obsType =
            o.type === "column" || o.type === "partition_wall" || o.type === "window" || o.type === "door"
              ? o.type
              : "vent_shaft";
          const defaultDepth = obsType === "vent_shaft" ? 300 : obsType === "column" ? 350 : 120;
          const defaultHeight = obsType === "window" ? 1400 : obsType === "door" ? 2050 : 2600;
          const defaultElev = obsType === "window" ? 850 : 0;
          const defaultName =
            obsType === "vent_shaft"
              ? "Вентиляционный короб (шахта)"
              : obsType === "column"
                ? "Колонна / выступ стены"
                : obsType === "partition_wall"
                  ? "Простенок"
                  : obsType === "window"
                    ? "Окно"
                    : "Дверной проём";
          return {
            id: `ai_obs_${wall}_${idx + 1}`,
            type: obsType,
            name: o.name ? String(o.name).trim() : defaultName,
            wall,
            positionX: Math.max(0, Math.round(Number(o.position_x_mm) || 0)),
            elevationY: Math.max(0, Math.round(o.elevation_y_mm !== undefined ? Number(o.elevation_y_mm) : defaultElev)),
            width: Math.max(100, Math.min(2000, Math.round(Number(o.width_mm) || 400))),
            height: Math.max(200, Math.min(3500, Math.round(Number(o.height_mm) || defaultHeight))),
            depth: Math.max(50, Math.min(900, Math.round(Number(o.depth_mm) || defaultDepth))),
          };
        })
    : [];

  const placeWall = (wall: "center" | "left" | "right") => {
    const isWing = wall !== "center";
    const tallIntervals: Array<{ start: number; end: number }> = [];
    const upperObstacleIntervals: Array<{ start: number; end: number }> = normalizedObstacles
      .filter((o) => {
        if (o.wall !== wall) return false;
        const topY = o.elevationY + o.height;
        return o.elevationY <= 2150 && topY >= 1400 && o.depth >= 120;
      })
      .map((o) => ({ start: o.positionX, end: o.positionX + o.width }));

    // 1. Floor band (lower + tall)
    let floorCursor = isWing ? 600 : 0;
    const floorItems = byWall[wall].floor;
    const centerFloorGap = Math.max(0, centerAnchorTarget - centerFloorSum);
    for (let idx = 0; idx < floorItems.length; idx++) {
      const item = floorItems[idx];
      const spec = item.spec;
      const isRightCornerOnCenter =
        wall === "center" &&
        hasRightWing &&
        spec.isCorner &&
        idx === floorItems.length - 1 &&
        item.hingeOverride !== "left" &&
        centerFloorGap <= 150;
      const posX = isRightCornerOnCenter
        ? Math.max(floorCursor, centerAnchorTarget - item.width)
        : floorCursor;
      if (spec.category === "tall") {
        tallIntervals.push({ start: posX, end: posX + item.width });
      }
      const m: any = {
        id: `ai_${wall}_${spec.category}_${modSeq++}`,
        templateCode: spec.code,
        name: spec.name,
        category: spec.category,
        fillingType: spec.fillingType,
        wall,
        positionX: posX,
        elevationY: spec.elevationY,
        width: item.width,
        height: spec.height,
        depth: spec.depth,
        shelvesCount: spec.shelvesCount,
        drawersCount: spec.drawersCount,
      };
      if (item.hingeOverride || spec.hingeSide) m.hingeSide = item.hingeOverride || spec.hingeSide;
      if (spec.isCorner) {
        m.isCorner = true;
        m.cornerReturnWidth = spec.cornerReturnWidth ?? 600;
        m.cornerBlindWidth = spec.cornerBlindWidth ?? 560;
        m.cornerFillerWidth = spec.cornerFillerWidth ?? 50;
      }
      if (spec.hasSink) m.hasSink = true;
      if (spec.hasFaucet) m.hasFaucet = true;
      if (spec.hasOven) m.hasOven = true;
      if (spec.hasCooktop) m.hasCooktop = true;
      if (spec.hasMicrowave) m.hasMicrowave = true;
      if (spec.hasDishwasher) m.hasDishwasher = true;
      if (spec.hasFridge) m.hasFridge = true;
      if (spec.hasInnerDrawer) m.hasInnerDrawer = true;
      if (spec.hasThermalStrips) m.hasThermalStrips = true;

      placedModules.push(m);
      totalDrawers += spec.drawersCount + (spec.hasInnerDrawer ? 1 : 0);
      const hwCount = getKitchenModuleDoorsAndHinges(m);
      totalDoors += hwCount.swingDoors;
      totalHinges += hwCount.hinges;
      floorCursor = posX + item.width;
    }
    wallMaxExtent[wall] = Math.max(wallMaxExtent[wall], floorCursor);

    // 2. Upper band (skips tall column AND wall obstacle intervals on the same wall so they never overlap)
    let upperCursor = isWing ? 400 : 0;
    const blockedUpperIntervals = [...tallIntervals, ...upperObstacleIntervals];
    const skipTalls = (start: number, w: number): number => {
      let cur = start;
      let changed = true;
      while (changed) {
        changed = false;
        for (const t of blockedUpperIntervals) {
          if (cur < t.end && cur + w > t.start) {
            cur = t.end;
            changed = true;
          }
        }
      }
      return cur;
    };

    const upperItems = byWall[wall].upper;
    for (let idx = 0; idx < upperItems.length; idx++) {
      const item = upperItems[idx];
      const spec = item.spec;
      const isRightCornerUpperOnCenter =
        wall === "center" &&
        hasRightWing &&
        spec.isCorner &&
        idx === upperItems.length - 1 &&
        item.hingeOverride !== "left" &&
        Math.max(0, centerAnchorTarget - centerUpperSum) <= 150;
      const basePosX = skipTalls(upperCursor, item.width);
      const posX = isRightCornerUpperOnCenter
        ? Math.max(basePosX, centerAnchorTarget - item.width)
        : basePosX;
      const m: any = {
        id: `ai_${wall}_upper_${modSeq++}`,
        templateCode: spec.code,
        name: spec.name,
        category: "upper",
        fillingType: spec.fillingType,
        wall,
        positionX: posX,
        elevationY: spec.elevationY,
        width: item.width,
        height: spec.height,
        depth: spec.depth,
        shelvesCount: spec.shelvesCount,
        drawersCount: 0,
      };
      if (item.hingeOverride || spec.hingeSide) m.hingeSide = item.hingeOverride || spec.hingeSide;
      if (spec.isCorner) {
        m.isCorner = true;
        m.cornerReturnWidth = spec.cornerReturnWidth ?? 400;
        m.cornerBlindWidth = spec.cornerBlindWidth ?? 350;
        m.cornerFillerWidth = spec.cornerFillerWidth ?? 50;
      }
      if (spec.hasDishDryer) m.hasDishDryer = true;
      if (spec.hasHood) m.hasHood = true;

      placedModules.push(m);
      const hwCount = getKitchenModuleDoorsAndHinges(m);
      totalDoors += hwCount.swingDoors;
      totalHinges += hwCount.hinges;
      upperCursor = posX + item.width;
    }
    wallMaxExtent[wall] = Math.max(wallMaxExtent[wall], upperCursor);

    // 3. Anthresole band (elevationY = 2180, sits above uppers and talls, skips vent shafts/columns)
    const firstAnthDepth = byWall[wall].anthresole[0]?.spec.depth ?? 560;
    let anthCursor = isWing ? (firstAnthDepth >= 500 ? 600 : 400) : 0;
    const skipAnthBlocked = (start: number, w: number): number => {
      let cur = start;
      let changed = true;
      while (changed) {
        changed = false;
        for (const t of upperObstacleIntervals) {
          if (cur < t.end && cur + w > t.start) {
            cur = t.end;
            changed = true;
          }
        }
      }
      return cur;
    };
    for (const item of byWall[wall].anthresole) {
      const spec = item.spec;
      const posX = skipAnthBlocked(anthCursor, item.width);
      const m: any = {
        id: `ai_${wall}_anthresole_${modSeq++}`,
        templateCode: spec.code,
        name: spec.name,
        category: "anthresole",
        fillingType: spec.fillingType,
        wall,
        positionX: posX,
        elevationY: spec.elevationY,
        width: item.width,
        height: spec.height,
        depth: spec.depth,
        shelvesCount: 0,
        drawersCount: 0,
      };
      placedModules.push(m);
      const hwCount = getKitchenModuleDoorsAndHinges(m);
      totalDoors += hwCount.swingDoors;
      totalHinges += hwCount.hinges;
      anthCursor = posX + item.width;
    }
    wallMaxExtent[wall] = Math.max(wallMaxExtent[wall], anthCursor);
  };

  placeWall("center");
  if (hasLeftWing) placeWall("left");
  if (hasRightWing) placeWall("right");

  const finalCenterLen = Math.max(wallCenterMm, wallMaxExtent.center, 1800);
  const finalLeftLen = hasLeftWing ? Math.max(wallLeftMm, wallMaxExtent.left, 1400) : Math.max(2000, wallLeftMm || 2000);
  const finalRightLen = hasRightWing ? Math.max(wallRightMm, wallMaxExtent.right, 1400) : Math.max(2000, wallRightMm || 2000);

  const hasAnthresole = placedModules.some((m) => m.category === "anthresole") || Boolean(req.anthresole);
  const effectiveLenMm =
    finalCenterLen +
    (hasLeftWing ? Math.max(0, finalLeftLen - 600) : 0) +
    (hasRightWing ? Math.max(0, finalRightLen - 600) : 0);

  return {
    layoutType,
    wallCenterLength: finalCenterLen,
    wallLeftLength: finalLeftLen,
    wallRightLength: finalRightLen,
    modules: placedModules,
    obstacles: normalizedObstacles,
    hasAnthresole,
    totalDrawers,
    totalDoors: Math.max(2, totalDoors),
    totalHinges: Math.max(4, totalHinges),
    totalLinearMeters: Number((effectiveLenMm / 1000).toFixed(2)),
  };
}

export interface FurnitureEstimateBreakdownItem {
  title: string;
  spec: string;
  clientPriceRub: number;
}

export interface FurnitureEstimateLayoutSummary {
  layoutType: KitchenLayoutType;
  wallCenterLength: number;
  wallLeftLength: number;
  wallRightLength: number;
  totalLinearMeters: number;
  countertopSlabsCount: number;
  modulesCount: number;
  walls: {
    center: string[];
    left: string[];
    right: string[];
  };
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
  separateAssemblyCostRub?: number;
  separateDeliveryCostRub?: number;
  contractSumIncludes?: ContractSumIncludesConfig;
  layoutSummary?: FurnitureEstimateLayoutSummary;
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
  const hintFirstToken = lowerHint.split(/[\s|]+/)[0] || "";

  // Resolve sheet dimensions from brand config if available
  const matchedBrandMeta =
    brands.find((b) => lowerHint && (b.brand.toLowerCase().includes(lowerHint) || lowerHint.includes(b.brand.toLowerCase()))) ||
    brands.find((b) => hintFirstToken && b.brand.toLowerCase().includes(hintFirstToken)) ||
    brands.find((b) => (b.type || "ЛДСП") === "ЛДСП") ||
    brands[0];

  const sheetW = Number(matchedBrandMeta?.width) || 2800;
  const sheetH = Number(matchedBrandMeta?.height) || 2070;
  const matchedBrand = matchedBrandMeta?.brand || (brandHint ? String(brandHint).split(/[\s|]+/)[0] : "") || "ЛДСП";

  // 1. Direct lookup via shared resolveMaterialPrice if brandHint matches a specific decor key
  if (brandHint) {
    const direct = resolveMaterialPrice(brandHint, thicknessMm, allPrices);
    if (direct > 0) {
      return { price: direct, matchedBrand, sheetW, sheetH };
    }
    const hintSpaceNorm = lowerHint.replace(/\|+/g, " ").replace(/\s+/g, " ").trim();
    for (const [k, rawVal] of Object.entries(allPrices)) {
      const val = Number(rawVal);
      if (!Number.isFinite(val) || val <= 0) continue;
      const kSpaceNorm = k.toLowerCase().replace(/\|+/g, " ").replace(/\s+/g, " ").trim();
      if (kSpaceNorm === hintSpaceNorm || kSpaceNorm === `${hintSpaceNorm} ${thicknessMm}`) {
        return { price: val, matchedBrand, sheetW, sheetH };
      }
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
    if (hintFirstToken && lk.includes(hintFirstToken)) {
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
        : edgeSidesCount === 1
          ? w / 1000
          : 0;
  const edgeSides =
    edgeSidesCount >= 4
      ? { top: true, bottom: true, left: true, right: true }
      : edgeSidesCount === 2
        ? { top: true, bottom: false, left: true, right: false }
        : edgeSidesCount === 1
          ? { top: true, bottom: false, left: false, right: false }
          : { top: false, bottom: false, left: false, right: false };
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
    edgeSides,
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
  const botTpl = ctx.botTemplate;
  const defaultDrawerDepthMm = Math.max(250, Math.min(550, Number(botTpl?.defaultDrawerDepthMm) || 500));

  const isKitchen = req.furniture_type === "kitchen";
  const isSlidingWardrobe = req.furniture_type === "wardrobe_sliding";
  const isSwingWardrobe = req.furniture_type === "wardrobe_swing";
  const isDresser = req.furniture_type === "dresser" || req.furniture_type === "tv_stand" || req.furniture_type === "bathroom_vanity";

  const kitchenLayout = isKitchen ? resolveKitchenLayoutParams(req) : null;
  const builtKitchenForCalc = isKitchen && Array.isArray(req.modules) && req.modules.length > 0
    ? buildKitchenSceneModules(req)
    : null;

  const widthMm = isKitchen && kitchenLayout
    ? builtKitchenForCalc
      ? builtKitchenForCalc.wallCenterLength
      : kitchenLayout.wallCenterMm
    : Math.max(400, Math.min(12000, Math.round(Number(req.width_mm) || 2000)));

  const effectiveHasAnthresole = builtKitchenForCalc ? builtKitchenForCalc.hasAnthresole : Boolean(req.anthresole);
  const heightMm = Math.max(
    400,
    Math.min(
      3400,
      Math.round(
        Number(req.height_mm) ||
          (isKitchen ? (effectiveHasAnthresole ? 2540 : 2180) : isDresser ? 850 : 2400),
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
  let drawersCount = Math.max(
    0,
    Math.round(
      req.drawers_count !== undefined
        ? Number(req.drawers_count)
        : builtKitchenForCalc
          ? builtKitchenForCalc.totalDrawers
          : isKitchen
            ? 3
            : isDresser
              ? 4
              : 2,
    ),
  );
  let linearKitchenMeters = 0;
  let doorsCount = 0;
  let lowerAndTallModCount = 0;
  let cornerCount = 0;
  let liftsCount = 0;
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
    if (builtKitchenForCalc && builtKitchenForCalc.modules.length > 0) {
      // Exact module-based BOM for pricing consistency with the 3D scene
      linearKitchenMeters = builtKitchenForCalc.totalLinearMeters;
      for (const mod of builtKitchenForCalc.modules) {
        const hwInfo = getKitchenModuleDoorsAndHinges(mod);
        if (hwInfo.skipCarcassAndFacade) continue;

        const mw = Math.max(200, Number(mod.width) || 600);
        const mh = Math.max(250, Number(mod.height) || 720);
        const md = Math.max(280, Number(mod.depth) || 512);
        const innerW = Math.max(100, mw - thickness * 2);

        if (mod.category === "lower" || mod.category === "tall") {
          lowerAndTallModCount += 1;
        }
        if (mod.category === "lower" && mod.isCorner) {
          cornerCount += 1;
        }
        if (hwInfo.isLift) {
          liftsCount += 1;
        }

        pushCarcass(`${mod.name}: Боковина`, md, mh, 2);
        pushCarcass(`${mod.name}: Боковина`, md, mh, 2);
        pushCarcass(`${mod.name}: Дно`, innerW, md, 1);
        if (mod.category === "lower") {
          pushCarcass(`${mod.name}: Царга`, innerW, 100, 2);
          pushCarcass(`${mod.name}: Царга`, innerW, 100, 2);
        } else {
          pushCarcass(`${mod.name}: Крыша`, innerW, md, 1);
        }
        const shelves = Math.max(0, Number(mod.shelvesCount) || 0);
        for (let s = 0; s < shelves; s++) {
          pushCarcass(`${mod.name}: Полка`, innerW, Math.max(200, md - 25), 1);
        }
        pushHdf(`${mod.name}: Задняя стенка`, mw - 4, mh - 4);

        if (hwInfo.facadePanels > 0) {
          const modFacadeW = mod.isCorner ? Math.max(300, mw - (mod.cornerBlindWidth || 512)) : mw - 4;
          const panelW = Math.max(120, Math.round(modFacadeW / hwInfo.facadePanels));
          const panelH =
            hwInfo.facadePanels > 1 && (mod.fillingType?.startsWith("drawers") || mod.fillingType === "tall_fridge")
              ? Math.max(120, Math.round((mh - 8) / hwInfo.facadePanels))
              : mh - 4;
          for (let fp = 0; fp < hwInfo.facadePanels; fp++) {
            pushFacade(`${mod.name}: Фасад`, panelW, panelH);
          }
        }
        doorsCount += hwInfo.swingDoors;
        hingesCount += hwInfo.hinges;
      }
      pushCarcass("Цоколь", Math.max(1200, Math.round(linearKitchenMeters * 1000)), 100, 2);
    } else {
      const wall2 =
        kitchenLayout && (kitchenLayout.layoutType === "l_left" || kitchenLayout.layoutType === "u_shape")
          ? kitchenLayout.wallLeftMm
          : kitchenLayout && kitchenLayout.layoutType === "l_right"
            ? kitchenLayout.wallRightMm
            : 0;
      const wall3 = kitchenLayout && kitchenLayout.layoutType === "u_shape" ? kitchenLayout.wallRightMm : 0;
      const effectiveLengthMm = widthMm + Math.max(0, wall2 - 600) + Math.max(0, wall3 - 600);
      linearKitchenMeters = Number((effectiveLengthMm / 1000).toFixed(2));
      const lowerModulesCount = Math.max(2, Math.round(effectiveLengthMm / 600));
      lowerAndTallModCount = lowerModulesCount;
      cornerCount = kitchenLayout?.layoutType === "u_shape" ? 2 : kitchenLayout?.layoutType !== "straight" ? 1 : 0;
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
        const modD = modWidth > 650 ? 2 : 1;
        doorsCount += modD;
        hingesCount += modD * 2;
      }

      const hasUpper = req.upper_cabinets !== false;
      if (hasUpper) {
        const upperBodyH = 720;
        const upperDepth = 350;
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
          const modD = upperModW > 650 ? 2 : 1;
          doorsCount += modD;
          hingesCount += modD * 2;
        }
        if (effectiveHasAnthresole) {
          const anthH = 360;
          const anthDepth = 560;
          for (let i = 0; i < upperModulesCount; i++) {
            pushCarcass("Боковина антресоль", anthDepth, anthH, 2);
            pushCarcass("Боковина антресоль", anthDepth, anthH, 2);
            pushCarcass("Дно/Крыша антресоль", upperModW - thickness * 2, anthDepth, 1);
            pushCarcass("Дно/Крыша антресоль", upperModW - thickness * 2, anthDepth, 1);
            pushHdf("Задняя стенка антресоль", upperModW - 4, anthH - 4);
            pushFacade("Фасад антресоль", upperModW - 4, anthH - 4);
            liftsCount += 1;
          }
        }
      }
      // Plinth
      pushCarcass("Цоколь", effectiveLengthMm, 100, 2);
    }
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
    const dd = Math.min(defaultDrawerDepthMm, depthMm - 60);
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

  // 4. Edge banding (honors botTemplate carcass & facade thickness settings)
  const resolvedEdgeInfo = pickRealEdgeDecorAndPrice(
    ctx,
    Array.isArray(ctx.catalogProducts) ? ctx.catalogProducts : [],
    req.carcass_brand || carcassMat.matchedBrand,
    botTpl?.edgeThicknessCarcass,
    botTpl?.edgeThicknessFacade,
  );
  const baseEdgePrice = resolvedEdgeInfo.price > 0 ? resolvedEdgeInfo.price : 45;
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

  // 5. Hardware & Sliding System (uses pinned catalog items / real catalog matches + tier multiplier)
  const hwTier = req.hardware_tier || "standard";
  const hwTierKey: "basic" | "optimal" | "premium" =
    hwTier === "premium" ? "premium" : hwTier === "comfort" ? "optimal" : "basic";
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
  const clampedHwCoef = Math.min(2.2, Math.max(1.2, hwCoef));
  const catalogList = Array.isArray(ctx.catalogProducts) ? ctx.catalogProducts : [];
  const tierTpl = botTpl?.tiers?.[hwTierKey];
  const resolvePinnedOrAutoPrice = (
    pinnedId: string | undefined,
    keywords: string[],
    exclude: string[],
    cats: string[],
    fallbackBase: number,
  ): { unitClientPrice: number; matched: any | null } => {
    const prod =
      catalogList.length > 0
        ? findCatalogProductByIdOrPick(catalogList, pinnedId, hwTierKey, keywords, exclude, cats)
        : null;
    if (prod) {
      const pBuy = getCatalogItemPurchasePrice(prod);
      const pSell = getCatalogItemNumericPrice(prod);
      const u = pBuy > 0 ? Math.round(pBuy * clampedHwCoef) : Math.round(pSell);
      if (u > 0) return { unitClientPrice: u, matched: prod };
    }
    return { unitClientPrice: Math.round(fallbackBase * clampedHwCoef), matched: null };
  };

  const hingeResolved = isSlidingWardrobe
    ? { unitClientPrice: 0, matched: null }
    : resolvePinnedOrAutoPrice(
        tierTpl?.hingeProductId || botTpl?.hingeProductId,
        ["петля", "петли", "накладн"],
        ["вешал", "ручк", "заглуш", "огранич", "демпфер", "ответн"],
        ["Петли"],
        160 * hwTierMult,
      );
  const drawerResolved =
    drawersCount > 0
      ? resolvePinnedOrAutoPrice(
          tierTpl?.drawerSlideProductId || botTpl?.drawerSlideProductId,
          ["направляющ", "тандем", "tandem", "legrabox", "метабокс", "ящик", "шариков", "скрытого", "телескоп"],
          ["вешал", "купе", "верхняя направляющая", "заглушк", "держатель"],
          ["Системы выдвижения", "Выдвижные механизмы"],
          1150 * hwTierMult,
        )
      : { unitClientPrice: 0, matched: null };
  const handleResolved = resolvePinnedOrAutoPrice(
    tierTpl?.handleProductId || botTpl?.handleProductId,
    ["ручка", "ручки", "профиль gola", "gola", "скоб", "кнопк"],
    ["крючок", "вешал", "заглуш", "соединит", "push", "толкат", "магнит", "адаптер", "поводок", "демпфер", "ответн"],
    ["Ручки и крючки", "Ручки", "Лицевая фурнитура"],
    260 * (hwTier === "premium" ? 1.5 : 1),
  );
  const handleNameNorm = normalizeSearchStr(handleResolved.matched?.name);
  const isProfileHandle =
    handleNameNorm.includes("4 м") ||
    handleNameNorm.includes("4000") ||
    handleNameNorm.includes("3 м") ||
    handleNameNorm.includes("3000") ||
    handleNameNorm.includes("гола") ||
    handleNameNorm.includes("gola") ||
    handleNameNorm.includes("профиль-руч") ||
    handleNameNorm.includes("хлыст");
  const handlesQtyCalc = isProfileHandle
    ? Math.max(1, Math.ceil((Math.max(1.2, linearKitchenMeters || widthMm / 1000) * 1.6) / (handleNameNorm.includes("3 м") || handleNameNorm.includes("3000") ? 3.0 : 4.0)))
    : Math.max(2, doorsCount + drawersCount);

  const slidingSystemCost = isSlidingWardrobe ? Math.round((3800 * doorsCount + 2600) * hwTierMult * clampedHwCoef) : 0;
  const fastenersCost = Math.round(Math.max(1200, (carcassSheetCount + 1) * 450) * clampedHwCoef);
  let kitchenExtraHardwareCost = 0;
  if (isKitchen) {
    const legRes = resolvePinnedOrAutoPrice(
      tierTpl?.supportProductId || botTpl?.supportProductId,
      ["опора", "ножк"],
      ["цокол", "клипса", "заглуш", "угол", "барн", "столешниц", "v-образ", "подстоль"],
      ["Опоры", "Крепежные элементы и цоколь", "Комплектующие"],
      95,
    );
    const legsQty = Math.max(4, Math.max(2, lowerAndTallModCount) * 4);
    const plinthRes = resolvePinnedOrAutoPrice(
      tierTpl?.plinthProductId || botTpl?.plinthProductId,
      ["цоколь", "цокольный"],
      ["угол", "углов", "соединен", "стык", "заглуш", "клипса", "уплотн", "опора", "ножк"],
      ["Цоколь", "Крепежные элементы и цоколь", "Комплектующие"],
      950,
    );
    const plinthBarLenM = normalizeSearchStr(plinthRes.matched?.name).includes("3000") || normalizeSearchStr(plinthRes.matched?.name).includes("3 м") ? 3 : 4;
    const plinthQty = Math.max(1, Math.ceil(Math.max(1.2, linearKitchenMeters) / plinthBarLenM));
    const cornerConnectorsQty = cornerCount > 0 ? cornerCount * 2 : 0;
    const cornerConnRes =
      cornerConnectorsQty > 0
        ? resolvePinnedOrAutoPrice(
            tierTpl?.plinthCornerProductId || botTpl?.plinthCornerProductId,
            ["угловое соединение", "соединитель цокол", "угол цокол", "углов", "цокол"],
            ["опора", "ножк", "столешниц"],
            ["Цоколь", "Крепежные элементы и цоколь", "Комплектующие"],
            140,
          )
        : { unitClientPrice: 0 };
    const dryerRes = resolvePinnedOrAutoPrice(
      tierTpl?.dryerProductId || botTpl?.dryerProductId,
      ["сушил", "посудосуш", "сушк"],
      ["поддон для", "поддон отдельно", "держатель", "вставка"],
      ["Оснащение шкафов", "Сушилки", "Посудосушители", "Кухонное наполнение"],
      1850 * (hwTier === "premium" ? 1.8 : 1),
    );
    const liftRes =
      liftsCount > 0
        ? resolvePinnedOrAutoPrice(
            tierTpl?.liftProductId || botTpl?.liftProductId,
            ["подъем", "подъём", "газлифт", "aventos", "авентос", "лифт"],
            ["выдвиж", "бутылоч"],
            ["Подъёмные механизмы", "Подъемные механизмы"],
            hwTier === "premium" ? 2800 : 650,
          )
        : { unitClientPrice: 0 };

    kitchenExtraHardwareCost =
      legsQty * legRes.unitClientPrice +
      plinthQty * plinthRes.unitClientPrice +
      cornerConnectorsQty * cornerConnRes.unitClientPrice +
      dryerRes.unitClientPrice +
      liftsCount * liftRes.unitClientPrice;
  }

  const hardwareCost = Math.round(
    hingesCount * hingeResolved.unitClientPrice +
      drawersCount * drawerResolved.unitClientPrice +
      slidingSystemCost +
      handlesQtyCalc * handleResolved.unitClientPrice +
      kitchenExtraHardwareCost +
      fastenersCost,
  );

  // 6. Countertop (slab-based using pinned template product or matched company catalog product)
  const includeCountertop = req.has_countertop !== undefined ? req.has_countertop : isKitchen;
  let countertopCost = 0;
  let countertopSpec = "";
  let countertopSlabsCount = 0;
  let countertopSlabLenMm = 3000;
  if (includeCountertop && (isKitchen || req.furniture_type === "bathroom_vanity")) {
    const meters = isKitchen ? Math.max(1.2, linearKitchenMeters) : Math.max(0.6, widthMm / 1000);
    const ctType = req.countertop_type || "laminated";
    const ctCoef = resolveBrandCoefficientCore({
      categoryId: "cat_Столешницы и стеновые",
      brand: "",
      customerRole,
      selectedSalonId,
      companyType: ctx.companyType,
      general: ctx.general,
      production: ctx.production,
    });
    const clampedCtCoef = Math.min(1.8, Math.max(1.0, ctCoef));

    const pinnedCtId = tierTpl?.countertopProductId || botTpl?.countertopProductId;
    const ctKeywords =
      ctType === "stone" || ctType === "compact"
        ? ["компакт", "камень", "кварц", "акрил", "столешниц"]
        : ["столешниц", "пластик", "постформинг", "слотекс", "кедр", "egger", "скиф"];
    const matchedCt =
      catalogList.length > 0
        ? findCatalogProductByIdOrPick(
            catalogList,
            pinnedCtId,
            hwTierKey,
            ctKeywords,
            ["стеновая", "стеновой", "фартук", "вырез", "стык", "планк", "плинтус", "кромк", "заглуш", "угол"],
            ["Столешницы и стеновые", "Столешницы"],
          )
        : null;

    if (matchedCt) {
      const ctNameNorm = normalizeSearchStr(matchedCt.name);
      if (ctNameNorm.includes("4200") || ctNameNorm.includes("4,2") || ctNameNorm.includes("4.2")) {
        countertopSlabLenMm = 4200;
      } else if (ctNameNorm.includes("3050")) {
        countertopSlabLenMm = 3050;
      } else if (ctNameNorm.includes("4100")) {
        countertopSlabLenMm = 4100;
      }
    }

    const slabsCount = Math.max(1, Math.ceil((meters * 1000 - 1) / countertopSlabLenMm));
    countertopSlabsCount = slabsCount;

    if (matchedCt && (ctType !== "stone" || pinnedCtId)) {
      const purchaseP = getCatalogItemPurchasePrice(matchedCt);
      const retailP = getCatalogItemNumericPrice(matchedCt);
      const slabClientPrice =
        purchaseP > 0 ? Math.round(purchaseP * clampedCtCoef) : Math.round(retailP);
      if (slabClientPrice > 0) {
        countertopCost = slabClientPrice * slabsCount;
        const slabsLabel =
          slabsCount === 1
            ? `1 полотно ${countertopSlabLenMm} мм`
            : `${slabsCount} полотна по ${countertopSlabLenMm} мм`;
        countertopSpec = `${String(matchedCt.name || "Столешница").trim()} — ${slabsLabel} (на ~${meters.toFixed(1)} пог. м)`;
      }
    }

    if (countertopCost <= 0) {
      if (ctType === "stone") {
        countertopCost = Math.round(meters * 18000 * Math.min(1.6, Math.max(1.0, ctCoef)));
        countertopSpec = `Искусственный камень, ~${meters.toFixed(1)} пог. м`;
      } else if (ctType === "compact") {
        countertopCost = Math.round(slabsCount * 24000 * Math.min(1.5, Math.max(1.0, ctCoef)));
        const slabsLabel = slabsCount === 1 ? `1 полотно ${countertopSlabLenMm} мм` : `${slabsCount} полотна по ${countertopSlabLenMm} мм`;
        countertopSpec = `Компакт-плита, ${slabsLabel} (на ~${meters.toFixed(1)} пог. м)`;
      } else {
        countertopCost = Math.round(slabsCount * 8500 * Math.min(1.5, Math.max(1.0, ctCoef)));
        const slabsLabel = slabsCount === 1 ? `1 полотно ${countertopSlabLenMm} мм` : `${slabsCount} полотна по ${countertopSlabLenMm} мм`;
        countertopSpec = `Влагостойкая пластиковая (38 мм), ${slabsLabel} (на ~${meters.toFixed(1)} пог. м)`;
      }
    }
  }

  const productsSubtotal = carcassCost + hdfCost + facadeCost + edgeCost + hardwareCost + countertopCost;

  // 7. Assembly & Delivery honoring specificationConfig.contractSumIncludes
  const csi = ctx.contractSumIncludes || {};
  const assemblyIncludedByPolicy = csi.assembly !== false;
  const deliveryIncludedByPolicy = csi.delivery === true;
  const furnitureTypeRu = isKitchen ? "Кухня" : isSlidingWardrobe ? "Шкаф-купе" : isSwingWardrobe ? "Шкаф" : "Корпусная мебель";
  const pct =
    Number(ctx.general?.assemblyPercentages?.[furnitureTypeRu]) ||
    Number(ctx.general?.assemblyPercentages?.[customerRole]) ||
    Number(ctx.general?.assemblyPercentage) ||
    10;
  const minAsm = Number(ctx.general?.minAssemblyPrice) || 4000;
  const rawAssemblyCost = Math.max(minAsm, Math.round((productsSubtotal * pct) / 100));

  const dt = (ctx.general as any)?.deliveryTariffs || {};
  const rawDeliveryCost =
    Number(dt.basePrice) > 0
      ? Math.round(Number(dt.basePrice) + (Number(dt.loadingBase) || 0))
      : 3500;

  const includeAssembly = req.include_assembly !== false && assemblyIncludedByPolicy;
  const assemblyCost = includeAssembly ? rawAssemblyCost : 0;
  const separateAssemblyCostRub = includeAssembly ? 0 : rawAssemblyCost;

  const deliveryCost = deliveryIncludedByPolicy ? rawDeliveryCost : 0;
  const separateDeliveryCostRub = deliveryIncludedByPolicy ? 0 : rawDeliveryCost;

  const totalClientPriceRub = Math.round(productsSubtotal + assemblyCost + deliveryCost);

  const breakdown: FurnitureEstimateBreakdownItem[] = [
    {
      title: "Корпус и кромление",
      spec: `${carcassMat.matchedBrand} ${thickness} мм, задняя стенка ХДФ, кромка ${resolvedEdgeInfo.carcassThickness}/${resolvedEdgeInfo.facadeThickness} мм`,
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
  if (deliveryCost > 0) {
    breakdown.push({
      title: "Доставка и подъем",
      spec: "По тарифу компании",
      clientPriceRub: deliveryCost,
    });
  }

  const resolvedKitchenShape = kitchenLayout?.layoutShape || req.layout_shape || "straight";
  const typeLabels: Record<ParametricFurnitureRequest["furniture_type"], string> = {
    kitchen:
      resolvedKitchenShape === "l_shaped"
        ? "Угловая кухня"
        : resolvedKitchenShape === "u_shaped"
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
    isKitchen && kitchenLayout && kitchenLayout.layoutType === "u_shape"
      ? `${builtKitchenForCalc ? builtKitchenForCalc.wallLeftLength : kitchenLayout.wallLeftMm} × ${widthMm} × ${builtKitchenForCalc ? builtKitchenForCalc.wallRightLength : kitchenLayout.wallRightMm} мм, высота ${heightMm} мм`
      : isKitchen && kitchenLayout && kitchenLayout.layoutType === "l_left"
        ? `${widthMm} × ${builtKitchenForCalc ? builtKitchenForCalc.wallLeftLength : kitchenLayout.wallLeftMm} мм (крыло слева), высота ${heightMm} мм`
        : isKitchen && kitchenLayout && kitchenLayout.layoutType === "l_right"
          ? `${widthMm} × ${builtKitchenForCalc ? builtKitchenForCalc.wallRightLength : kitchenLayout.wallRightMm} мм (крыло справа), высота ${heightMm} мм`
          : `Ш ${widthMm} × В ${heightMm} × Г ${depthMm} мм`;

  assumptions.push(
    `Расчет выполнен по методу «${effectiveCalcMode === "area" ? "За м²" : effectiveCalcMode === "sheet" ? "За лист" : "Коэффициенты"}» (прайс: ${profileRaw}).`,
  );
  assumptions.push("Итоговая стоимость уточняется после точного замера помещения и выбора конкретных декоров.");

  const layoutSummary: FurnitureEstimateLayoutSummary | undefined =
    isKitchen && builtKitchenForCalc
      ? {
          layoutType: builtKitchenForCalc.layoutType,
          wallCenterLength: builtKitchenForCalc.wallCenterLength,
          wallLeftLength: builtKitchenForCalc.wallLeftLength,
          wallRightLength: builtKitchenForCalc.wallRightLength,
          totalLinearMeters: builtKitchenForCalc.totalLinearMeters,
          countertopSlabsCount,
          modulesCount: builtKitchenForCalc.modules.length,
          walls: {
            center: builtKitchenForCalc.modules
              .filter((m) => (m.wall || "center") === "center")
              .map((m) => `${m.category}:${m.templateCode}(${m.width}мм)`),
            left: builtKitchenForCalc.modules
              .filter((m) => m.wall === "left")
              .map((m) => `${m.category}:${m.templateCode}(${m.width}мм)`),
            right: builtKitchenForCalc.modules
              .filter((m) => m.wall === "right")
              .map((m) => `${m.category}:${m.templateCode}(${m.width}мм)`),
          },
        }
      : undefined;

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
    ...(separateAssemblyCostRub > 0 ? { separateAssemblyCostRub } : {}),
    ...(separateDeliveryCostRub > 0 ? { separateDeliveryCostRub } : {}),
    contractSumIncludes: {
      materials: csi.materials !== false,
      hardware: csi.hardware !== false,
      services: csi.services !== false,
      delivery: deliveryIncludedByPolicy,
      assembly: assemblyIncludedByPolicy,
    },
    ...(layoutSummary ? { layoutSummary } : {}),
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
  breakdown?: FurnitureEstimateBreakdownItem[];
  request?: ParametricFurnitureRequest;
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
  const tpl = ctx.botTemplate;

  const basicLdsp = tpl?.tiers?.basic?.ldspDecor || tpl?.basicLdspDecor || req.carcass_brand;
  const optimalLdsp = tpl?.tiers?.optimal?.ldspDecor || tpl?.premiumLdspDecor || tpl?.basicLdspDecor || req.carcass_brand;
  const premiumLdsp = tpl?.tiers?.premium?.ldspDecor || tpl?.premiumLdspDecor || tpl?.basicLdspDecor || req.carcass_brand;

  const basicFacade = tpl?.tiers?.basic?.facadeType || "ЛДСП";
  const optimalFacade =
    tpl?.tiers?.optimal?.facadeType ||
    (req.facade_type && !req.facade_type.toLowerCase().includes("лдсп") && !req.facade_type.toLowerCase().includes("эмал")
      ? req.facade_type
      : "Пленка");
  const premiumFacade = tpl?.tiers?.premium?.facadeType || "Эмаль";

  const basicReq: ParametricFurnitureRequest = {
    ...req,
    ...(basicLdsp ? { carcass_brand: basicLdsp } : {}),
    facade_type: basicFacade,
    ...(tpl?.tiers?.basic?.facadeCategory ? { facade_category: tpl.tiers.basic.facadeCategory } : {}),
    ...(tpl?.tiers?.basic?.facadeMilling ? { facade_milling: tpl.tiers.basic.facadeMilling } : {}),
    hardware_tier: "standard",
    countertop_type: isKitchen ? "laminated" : req.countertop_type,
  };

  const optimalReq: ParametricFurnitureRequest = {
    ...req,
    ...(optimalLdsp ? { carcass_brand: optimalLdsp } : {}),
    facade_type: optimalFacade,
    ...(tpl?.tiers?.optimal?.facadeCategory ? { facade_category: tpl.tiers.optimal.facadeCategory } : {}),
    ...(tpl?.tiers?.optimal?.facadeMilling ? { facade_milling: tpl.tiers.optimal.facadeMilling } : {}),
    hardware_tier: "comfort",
    countertop_type: isKitchen ? "laminated" : req.countertop_type,
  };

  const premiumReq: ParametricFurnitureRequest = {
    ...req,
    ...(premiumLdsp ? { carcass_brand: premiumLdsp } : {}),
    facade_type: premiumFacade,
    ...(tpl?.tiers?.premium?.facadeCategory ? { facade_category: tpl.tiers.premium.facadeCategory } : {}),
    ...(tpl?.tiers?.premium?.facadeMilling ? { facade_milling: tpl.tiers.premium.facadeMilling } : {}),
    hardware_tier: "premium",
    countertop_type: isKitchen ? "compact" : req.countertop_type,
  };

  const basicEst = calculateParametricFurniture(ctx, basicReq, defaultProfile, defaultCalcOverride);
  const optimalEst = calculateParametricFurniture(ctx, optimalReq, defaultProfile, defaultCalcOverride);
  const premiumEst = calculateParametricFurniture(ctx, premiumReq, defaultProfile, defaultCalcOverride);

  // Preserve template pricing, guarding only against inverted tier totals
  const basicTotal = basicEst.totalClientPriceRub;
  const optimalTotal =
    optimalEst.totalClientPriceRub >= basicTotal
      ? optimalEst.totalClientPriceRub
      : Math.round(basicTotal * 1.12);
  const premiumTotal =
    premiumEst.totalClientPriceRub >= optimalTotal
      ? premiumEst.totalClientPriceRub
      : Math.round(optimalTotal * 1.18);

  const formatFacadeTierLabel = (fType: string, fCat?: string, fMill?: string) => {
    const low = fType.toLowerCase();
    const base =
      low === "ldsp" || low.includes("лдсп")
        ? "ЛДСП (листовые фасады)"
        : low === "film" || low === "пленка"
          ? "МДФ в пленке ПВХ"
          : low === "enamel" || low === "эмаль"
            ? "МДФ в эмали"
            : fType;
    const extra = [fCat, fMill].filter(Boolean).join(", ");
    return extra ? `${base} (${extra})` : base;
  };

  const tiers: FurnitureTierSummary[] = [
    {
      tierKey: "basic",
      tierName: "Базовый (Эконом)",
      tagline: "Практичное решение для ограниченного бюджета",
      facadeLabel: formatFacadeTierLabel(basicFacade, tpl?.tiers?.basic?.facadeCategory, tpl?.tiers?.basic?.facadeMilling),
      hardwareLabel: "Стандарт (надежная базовая фурнитура)",
      ...(isKitchen ? { countertopLabel: "Влагостойкая пластиковая 38 мм" } : {}),
      totalClientPriceRub: basicTotal,
      priceRangeMinRub: Math.round((basicTotal * 0.94) / 100) * 100,
      priceRangeMaxRub: Math.round((basicTotal * 1.06) / 100) * 100,
      breakdown: basicEst.breakdown,
      request: basicReq,
    },
    {
      tierKey: "optimal",
      tierName: "Оптима (Стандарт)",
      tagline: "Лучший баланс цены, внешнего вида и комфорта",
      facadeLabel: formatFacadeTierLabel(optimalFacade, tpl?.tiers?.optimal?.facadeCategory, tpl?.tiers?.optimal?.facadeMilling),
      hardwareLabel: "Комфорт (плавное закрывание с доводчиками)",
      ...(isKitchen ? { countertopLabel: "Влагостойкая пластиковая 38 мм (премиум декор)" } : {}),
      totalClientPriceRub: optimalTotal,
      priceRangeMinRub: Math.round((optimalTotal * 0.94) / 100) * 100,
      priceRangeMaxRub: Math.round((optimalTotal * 1.06) / 100) * 100,
      breakdown: optimalEst.breakdown,
      request: optimalReq,
    },
    {
      tierKey: "premium",
      tierName: "Премиум",
      tagline: "Максимум долговечности, плавности и дизайнерского вида",
      facadeLabel: formatFacadeTierLabel(premiumFacade, tpl?.tiers?.premium?.facadeCategory, tpl?.tiers?.premium?.facadeMilling),
      hardwareLabel: "Премиум (Blum / Hettich с доводчиками)",
      ...(isKitchen ? { countertopLabel: "Компакт-плита / искусственный камень" } : {}),
      totalClientPriceRub: premiumTotal,
      priceRangeMinRub: Math.round((premiumTotal * 0.94) / 100) * 100,
      priceRangeMaxRub: Math.round((premiumTotal * 1.06) / 100) * 100,
      breakdown: premiumEst.breakdown,
      request: premiumReq,
    },
  ];

  return {
    ...baseEstimate,
    separateAssemblyCostRub: optimalEst.separateAssemblyCostRub ?? baseEstimate.separateAssemblyCostRub,
    separateDeliveryCostRub: optimalEst.separateDeliveryCostRub ?? baseEstimate.separateDeliveryCostRub,
    contractSumIncludes: optimalEst.contractSumIncludes ?? baseEstimate.contractSumIncludes,
    tiers,
  };
}

// ---------------------------------------------------------------------------
// 5. DRAFT PROJECT & NATIVE VARIANTS BUILDER FOR MEBEL-PLAN (CATALOG + BOM)
// ---------------------------------------------------------------------------

function normalizeSearchStr(val: any): string {
  return String(val || "").toLowerCase().replace(/ё/g, "е").trim();
}

function getCatalogItemNumericPrice(item: any): number {
  const candidates = [
    item?.price,
    item?.sellingPrice,
    item?.retailPrice,
    item?.purchasePrice,
    item?.cost,
  ];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  if (Array.isArray(item?.variations)) {
    for (const v of item.variations) {
      const vp = Number(v?.price) || Number(v?.purchasePrice) || Number(v?.sellingPrice) || 0;
      if (Number.isFinite(vp) && vp > 0) return vp;
    }
  }
  return 0;
}

function getCatalogItemPurchasePrice(item: any): number {
  const direct = Number(item?.purchasePrice);
  if (Number.isFinite(direct) && direct > 0) return direct;
  if (Array.isArray(item?.variations)) {
    for (const v of item.variations) {
      const vp = Number(v?.purchasePrice);
      if (Number.isFinite(vp) && vp > 0) return vp;
    }
  }
  return 0;
}

function pickCatalogProductForTier(
  catalogProducts: any[],
  tierKey: "basic" | "optimal" | "premium",
  keywords: string[],
  excludeKeywords: string[] = [],
  preferCategories: string[] = [],
  preferTierKeywords: Record<"basic" | "optimal" | "premium", string[]> = {
    basic: ["эконом", "стандарт", "без довод", "boyard", "gtv", "роликов", "шариков"],
    optimal: ["доводчик", "комфорт", "средн", "firmax", "gtv", "boyard", "скрытого"],
    premium: ["blum", "hettich", "блюм", "хеттих", "премиум", "legrabox", "tandembox", "компакт", "камень", "кварц"],
  },
  extraFilterOrPreferKeywords: string[] = [],
): any | null {
  if (!Array.isArray(catalogProducts) || catalogProducts.length === 0) return null;

  const normCats = preferCategories.map(normalizeSearchStr).filter(Boolean);

  // Only select real catalog items with strictly positive price (> 0)
  const pricedCatalog = catalogProducts.filter(
    (item) => item && !item.isDeleted && !item.archived && getCatalogItemNumericPrice(item) > 0,
  );
  if (pricedCatalog.length === 0) return null;

  const isExcluded = (hay: string) => excludeKeywords.some((ex) => hay.includes(ex));

  // 1. Prefer exact category matches first (with optional keyword refinement)
  let matches: any[] = [];
  if (normCats.length > 0) {
    const byCat = pricedCatalog.filter((item) => {
      const catNorm = normalizeSearchStr(item.category);
      if (!catNorm) return false;
      if (!normCats.some((c) => catNorm === c || catNorm.includes(c))) return false;
      const hay = normalizeSearchStr(
        `${item.name || ""} ${item.subcategory || ""} ${item.brand || ""} ${item.description || ""}`,
      );
      return !isExcluded(hay);
    });
    if (byCat.length > 0) {
      const refined = byCat.filter((item) => {
        const hay = normalizeSearchStr(
          `${item.name || ""} ${item.category || ""} ${item.subcategory || ""} ${item.brand || ""} ${item.description || ""}`,
        );
        return keywords.some((kw) => hay.includes(kw));
      });
      matches = refined.length > 0 ? refined : byCat;
    }
  }

  // 2. Fallback to keyword scan across entire catalog
  if (matches.length === 0) {
    matches = pricedCatalog.filter((item) => {
      const hay = normalizeSearchStr(
        `${item.name || ""} ${item.category || ""} ${item.subcategory || ""} ${item.brand || ""} ${item.description || ""}`,
      );
      if (!hay) return false;
      if (isExcluded(hay)) return false;
      return keywords.some((kw) => hay.includes(kw));
    });
  }

  if (matches.length === 0) return null;

  // Prefer extra keywords (e.g. drawer depth "450"/"500") if provided
  let pool = matches;
  if (extraFilterOrPreferKeywords.length > 0) {
    const extraMatched = pool.filter((item) => {
      const hay = normalizeSearchStr(`${item.name || ""} ${item.description || ""}`);
      return extraFilterOrPreferKeywords.some((ek) => hay.includes(ek));
    });
    if (extraMatched.length > 0) pool = extraMatched;
  }

  // Prefer products matching tier segment or tier-specific brand/feature keywords
  const tierHints = preferTierKeywords[tierKey] || [];
  const segTarget = tierKey === "premium" ? "премиум" : tierKey === "basic" ? "эконом" : "средн";
  const hinted = pool.filter((item) => {
    const hay = normalizeSearchStr(
      `${item.name || ""} ${item.brand || ""} ${item.segment || ""} ${item.priceSegment || ""} ${item.description || ""}`,
    );
    return hay.includes(segTarget) || tierHints.some((h) => hay.includes(h));
  });

  const finalPool = hinted.length > 0 ? hinted : pool;
  const sorted = [...finalPool].sort((a, b) => getCatalogItemNumericPrice(a) - getCatalogItemNumericPrice(b));

  if (tierKey === "basic") return sorted[0];
  if (tierKey === "premium") return sorted[sorted.length - 1];
  return sorted[Math.floor(sorted.length / 2)];
}

function findCatalogProductByIdOrPick(
  catalogProducts: any[],
  pinnedId: string | undefined,
  tierKey: "basic" | "optimal" | "premium",
  keywords: string[],
  excludeKeywords: string[] = [],
  preferCategories: string[] = [],
  preferExtraKeywords: string[] = [],
): any | null {
  const cleanId = String(pinnedId || "").trim();
  if (cleanId && cleanId !== "auto") {
    const exact = (catalogProducts || []).find(
      (item) => item && !item.isDeleted && !item.archived && (String(item.id) === cleanId || String(item.key) === cleanId),
    );
    if (exact && getCatalogItemNumericPrice(exact) > 0) {
      return exact;
    }
  }
  return pickCatalogProductForTier(
    catalogProducts,
    tierKey,
    keywords,
    excludeKeywords,
    preferCategories,
    undefined,
    preferExtraKeywords,
  );
}

function makeAddedProductEntry(
  matched: any | null,
  fallbackId: string,
  fallbackName: string,
  fallbackCategory: string,
  fallbackUnitPrice: number,
  unit: string,
  qty: number,
): Record<string, any> {
  const safeQty = Math.max(1, Math.round(qty));
  const safeFallbackPrice = Math.max(1, Math.round(Number(fallbackUnitPrice) || 100));
  if (matched) {
    let resolvedPrice = getCatalogItemNumericPrice(matched);
    let resolvedPurchase = getCatalogItemPurchasePrice(matched);
    let resolvedName = String(matched.name || fallbackName);

    // Unwrap priced variation if base product stores price inside variations[]
    if (
      (!Number(matched.price) || Number(matched.price) <= 0) &&
      (!Number(matched.purchasePrice) || Number(matched.purchasePrice) <= 0) &&
      Array.isArray(matched.variations)
    ) {
      const bestVar = matched.variations.find(
        (v: any) => (Number(v?.price) || 0) > 0 || (Number(v?.purchasePrice) || 0) > 0,
      );
      if (bestVar) {
        resolvedPrice = Number(bestVar.price) || Number(bestVar.purchasePrice) || resolvedPrice;
        resolvedPurchase = Number(bestVar.purchasePrice) || resolvedPurchase;
        if (bestVar.name && !resolvedName.includes(String(bestVar.name))) {
          resolvedName = `${resolvedName} (${bestVar.name})`;
        }
      }
    }

    const finalPrice = resolvedPrice > 0 ? resolvedPrice : safeFallbackPrice;
    const itemId = String(matched.id || matched.key || fallbackId);
    return {
      ...matched,
      id: itemId,
      key: itemId,
      name: resolvedName,
      category: String(matched.category || fallbackCategory),
      price: finalPrice,
      ...(resolvedPurchase > 0 ? { purchasePrice: resolvedPurchase } : {}),
      unit: matched.unit || unit,
      qty: safeQty,
      quantity: safeQty,
      aiAutoMatched: true,
    };
  }
  return {
    id: fallbackId,
    key: fallbackId,
    name: fallbackName,
    category: fallbackCategory,
    price: safeFallbackPrice,
    unit,
    qty: safeQty,
    quantity: safeQty,
    aiAutoMatched: true,
  };
}

function buildCatalogProductsAndServicesForTier(params: {
  req: ParametricFurnitureRequest;
  tierKey: "basic" | "optimal" | "premium";
  tierName: string;
  catalogProducts: any[];
  moduleCount: number;
  doorsCount: number;
  hingesCount?: number;
  drawersCount: number;
  liftsCount?: number;
  cornerCount?: number;
  totalLinearMeters: number;
  breakdown: FurnitureEstimateBreakdownItem[];
  botTemplate?: VkBotCalcTemplateConfig;
  contractSumIncludes?: ContractSumIncludesConfig;
}): { addedProducts: any[]; addedServices: any[] } {
  const {
    req,
    tierKey,
    catalogProducts,
    moduleCount,
    doorsCount,
    hingesCount: explicitHingesCount,
    drawersCount,
    liftsCount = 0,
    cornerCount = 0,
    totalLinearMeters,
    breakdown,
    botTemplate,
    contractSumIncludes,
  } = params;
  const isKitchen = req.furniture_type === "kitchen";
  const isSliding = req.furniture_type === "wardrobe_sliding";
  const addedProducts: any[] = [];
  const addedServices: any[] = [];
  const tierTpl = botTemplate?.tiers?.[tierKey];
  const pinnedIdFor = (field: keyof BotTierTemplateConfig): string | undefined =>
    (tierTpl?.[field] as string | undefined) || ((botTemplate as any)?.[field] as string | undefined);
  const drawerDepthMm = Math.max(250, Math.min(550, Number(botTemplate?.defaultDrawerDepthMm) || 500));

  // 1. Hinges or Sliding System
  if (isSliding) {
    const slidingMatch = pickCatalogProductForTier(
      catalogProducts,
      tierKey,
      ["система купе", "шкаф-купе", "профиль купе", "направляющая верхняя", "ролик купе", "двери купе"],
      [],
      ["Системы купе", "Раздвижные системы"],
    );
    const fallbackUnit = tierKey === "premium" ? 14500 : tierKey === "optimal" ? 9500 : 6200;
    addedProducts.push(
      makeAddedProductEntry(
        slidingMatch,
        `ai_cat_sliding_${tierKey}`,
        tierKey === "premium"
          ? "Раздвижная система купе Премиум (с доводчиками)"
          : tierKey === "optimal"
            ? "Раздвижная система купе Комфорт (алюминий)"
            : "Раздвижная система купе Стандарт",
        "Системы купе",
        fallbackUnit,
        "компл.",
        1,
      ),
    );
  } else {
    const resolvedHingesCount =
      explicitHingesCount !== undefined ? Math.max(2, explicitHingesCount) : Math.max(4, doorsCount * 2);
    const hingeMatch = findCatalogProductByIdOrPick(
      catalogProducts,
      pinnedIdFor("hingeProductId"),
      tierKey,
      ["петля", "петли", "накладн"],
      ["вешал", "ручк", "заглуш", "огранич", "демпфер", "ответн"],
      ["Петли"],
    );
    const fallbackUnit = tierKey === "premium" ? 580 : tierKey === "optimal" ? 260 : 120;
    addedProducts.push(
      makeAddedProductEntry(
        hingeMatch,
        `ai_cat_hinges_${tierKey}`,
        tierKey === "premium"
          ? "Петля мебельная Blum / Hettich с доводчиком"
          : tierKey === "optimal"
            ? "Петля мебельная с доводчиком (Комфорт)"
            : "Петля мебельная стандартная 110°",
        "Петли",
        fallbackUnit,
        "шт.",
        resolvedHingesCount,
      ),
    );
  }

  // 2. Drawer Slides / Boxes (respecting defaultDrawerDepthMm and pinned catalog ID)
  if (drawersCount > 0) {
    const depthTag = String(drawerDepthMm);
    const drawerMatch = findCatalogProductByIdOrPick(
      catalogProducts,
      pinnedIdFor("drawerSlideProductId"),
      tierKey,
      ["направляющ", "тандем", "tandem", "legrabox", "метабокс", "ящик", "шариков", "скрытого", "телескоп"],
      ["вешал", "купе", "верхняя направляющая", "заглушк", "держатель", "релин"],
      ["Системы выдвижения", "Выдвижные механизмы"],
      [depthTag, `${depthTag}мм`, `${depthTag} мм`],
    );
    const fallbackUnit = tierKey === "premium" ? 4900 : tierKey === "optimal" ? 1950 : 750;
    addedProducts.push(
      makeAddedProductEntry(
        drawerMatch,
        `ai_cat_drawers_${tierKey}`,
        tierKey === "premium"
          ? `Выдвижной ящик Blum / Hettich ${depthTag}мм (с доводчиком)`
          : tierKey === "optimal"
            ? `Направляющие скрытого монтажа с доводчиком ${depthTag}мм`
            : `Направляющие шариковые полного выдвижения ${depthTag}мм`,
        "Системы выдвижения",
        fallbackUnit,
        "компл.",
        drawersCount,
      ),
    );
  }

  // 3. Handles (excludes Push-to-Open / magnets / dampeners; computes Gola 4m bar qty instead of per-door)
  const handleMatch = findCatalogProductByIdOrPick(
    catalogProducts,
    pinnedIdFor("handleProductId"),
    tierKey,
    ["ручка", "ручки", "профиль gola", "gola", "скоб", "кнопк"],
    ["крючок", "вешал", "заглуш", "соединит", "push", "толкат", "магнит", "адаптер", "поводок", "демпфер", "ответн"],
    ["Ручки и крючки", "Ручки", "Лицевая фурнитура"],
  );
  const handleNameNorm = normalizeSearchStr(handleMatch?.name);
  const isProfileBar =
    handleNameNorm.includes("4 м") ||
    handleNameNorm.includes("4000") ||
    handleNameNorm.includes("3 м") ||
    handleNameNorm.includes("3000") ||
    handleNameNorm.includes("гола") ||
    handleNameNorm.includes("gola") ||
    handleNameNorm.includes("профиль-руч") ||
    handleNameNorm.includes("хлыст");
  const handlesQty = isProfileBar
    ? Math.max(
        1,
        Math.ceil(
          (Math.max(1.2, totalLinearMeters) * 1.6) /
            (handleNameNorm.includes("3 м") || handleNameNorm.includes("3000") ? 3.0 : 4.0),
        ),
      )
    : Math.max(2, doorsCount + drawersCount);
  addedProducts.push(
    makeAddedProductEntry(
      handleMatch,
      `ai_cat_handles_${tierKey}`,
      tierKey === "premium"
        ? "Ручка-профиль / Gola Премиум"
        : tierKey === "optimal"
          ? "Ручка мебельная торцевая / скоба"
          : "Ручка мебельная стандарт",
      "Ручки и крючки",
      tierKey === "premium" ? 950 : tierKey === "optimal" ? 390 : 180,
      isProfileBar ? "шт." : "шт.",
      handlesQty,
    ),
  );

  // 4. Kitchen-specific: Countertop, Dish Dryer, Legs, Plinth, Plinth Corners, Lift mechanisms
  if (isKitchen) {
    if (req.has_countertop !== false) {
      const countertopKeywords =
        tierKey === "premium"
          ? ["компакт", "камень", "кварц", "акрил", "столешниц"]
          : ["столешниц", "пластик", "постформинг", "слотекс", "кедр", "egger", "скиф"];
      const ctMatch = findCatalogProductByIdOrPick(
        catalogProducts,
        pinnedIdFor("countertopProductId"),
        tierKey,
        countertopKeywords,
        ["стеновая", "стеновой", "фартук", "вырез", "стык", "планк", "плинтус", "кромк", "заглуш", "угол"],
        ["Столешницы и стеновые", "Столешницы"],
      );
      const ctNameNorm = normalizeSearchStr(ctMatch?.name);
      const slabLenMm =
        ctNameNorm.includes("4200") || ctNameNorm.includes("4,2") || ctNameNorm.includes("4.2")
          ? 4200
          : ctNameNorm.includes("4100")
            ? 4100
            : ctNameNorm.includes("3050")
              ? 3050
              : 3000;
      const ctQty = Math.max(1, Math.ceil((totalLinearMeters * 1000 - 1) / slabLenMm));
      const ctBreakdown = breakdown.find((b) => normalizeSearchStr(b.title).includes("столешниц"));
      const ctUnitPrice =
        ctBreakdown && ctBreakdown.clientPriceRub > 0
          ? Math.round(ctBreakdown.clientPriceRub / ctQty)
          : tierKey === "premium"
            ? 28000
            : 11500;
      addedProducts.push(
        makeAddedProductEntry(
          ctMatch,
          `ai_cat_countertop_${tierKey}`,
          tierKey === "premium"
            ? "Столешница компакт-плита / искусственный камень"
            : "Столешница влагостойкая 38 мм",
          "Столешницы и стеновые",
          ctUnitPrice,
          "шт.",
          ctQty,
        ),
      );
    }

    const dryerMatch = findCatalogProductByIdOrPick(
      catalogProducts,
      pinnedIdFor("dryerProductId"),
      tierKey,
      ["сушил", "посудосуш", "сушк"],
      ["поддон для", "поддон отдельно", "держатель", "вставка"],
      ["Оснащение шкафов", "Сушилки", "Посудосушители", "Кухонное наполнение"],
    );
    addedProducts.push(
      makeAddedProductEntry(
        dryerMatch,
        `ai_cat_dryer_${tierKey}`,
        tierKey === "premium"
          ? "Посудосушитель из нержавеющей стали (премиум)"
          : "Посудосушитель двухуровневый в базу 600 мм",
        "Оснащение шкафов",
        tierKey === "premium" ? 5400 : tierKey === "optimal" ? 2900 : 1650,
        "шт.",
        1,
      ),
    );

    // Adjustable kitchen legs/supports (4 per lower/tall cabinet)
    const legsMatch = findCatalogProductByIdOrPick(
      catalogProducts,
      pinnedIdFor("supportProductId"),
      tierKey,
      ["опора", "ножк"],
      ["цокол", "клипса", "заглуш", "угол", "барн", "столешниц", "v-образ", "подстоль"],
      ["Опоры", "Крепежные элементы и цоколь", "Комплектующие"],
    );
    addedProducts.push(
      makeAddedProductEntry(
        legsMatch,
        `ai_cat_legs_${tierKey}`,
        "Опора кухонная регулируемая H=100мм",
        "Опоры",
        95,
        "шт.",
        Math.max(4, moduleCount * 4),
      ),
    );

    // Kitchen Plinth bars (by linear meters / 3m or 4m bar)
    const plinthMatch = findCatalogProductByIdOrPick(
      catalogProducts,
      pinnedIdFor("plinthProductId"),
      tierKey,
      ["цоколь", "цокольный"],
      ["угол", "углов", "соединен", "стык", "заглуш", "клипса", "уплотн", "опора", "ножк"],
      ["Цоколь", "Крепежные элементы и цоколь", "Комплектующие"],
    );
    const plinthNameNorm = normalizeSearchStr(plinthMatch?.name);
    const plinthBarLenM = plinthNameNorm.includes("3000") || plinthNameNorm.includes("3 м") ? 3.0 : 4.0;
    const plinthBarsQty = Math.max(1, Math.ceil(totalLinearMeters / plinthBarLenM));
    addedProducts.push(
      makeAddedProductEntry(
        plinthMatch,
        `ai_cat_plinth_${tierKey}`,
        `Цоколь кухонный ПВХ 100мм (${plinthBarLenM === 3 ? "3000" : "4000"}мм)`,
        "Крепежные элементы и цоколь",
        950,
        "шт.",
        plinthBarsQty,
      ),
    );

    // Kitchen Plinth Corner Connectors (2 for L-shape, 4 for U-shape, 0 for straight)
    const resolvedCorners =
      cornerCount > 0
        ? cornerCount
        : req.layout_type === "u_shape" || req.layout_shape === "u_shaped"
          ? 2
          : req.layout_type === "l_left" || req.layout_type === "l_right" || req.layout_shape === "l_shaped"
            ? 1
            : 0;
    if (resolvedCorners > 0) {
      const cornerConnectorsQty = resolvedCorners * 2;
      const pinnedCorner = pinnedIdFor("plinthCornerProductId");
      let cornerMatch = pinnedCorner
        ? (catalogProducts || []).find(
            (p) => p && !p.isDeleted && !p.archived && (String(p.id) === pinnedCorner || String(p.key) === pinnedCorner),
          ) || null
        : null;
      if (!cornerMatch) {
        const cornerCandidates = (catalogProducts || []).filter((p) => {
          if (!p || p.isDeleted || p.archived || getCatalogItemNumericPrice(p) <= 0) return false;
          const hay = normalizeSearchStr(`${p.name || ""} ${p.category || ""}`);
          return hay.includes("цокол") && (hay.includes("угол") || hay.includes("соедин"));
        });
        cornerMatch = cornerCandidates[0] || null;
      }
      addedProducts.push(
        makeAddedProductEntry(
          cornerMatch,
          `ai_cat_plinth_corner_${tierKey}`,
          "Угловое соединение для цоколя",
          "Крепежные элементы и цоколь",
          140,
          "шт.",
          cornerConnectorsQty,
        ),
      );
    }

    if (liftsCount > 0) {
      const liftMatch = findCatalogProductByIdOrPick(
        catalogProducts,
        pinnedIdFor("liftProductId"),
        tierKey,
        ["подъем", "подъём", "газлифт", "aventos", "авентос", "лифт"],
        ["выдвиж", "бутылоч"],
        ["Подъёмные механизмы", "Подъемные механизмы"],
      );
      addedProducts.push(
        makeAddedProductEntry(
          liftMatch,
          `ai_cat_lifts_${tierKey}`,
          tierKey === "premium"
            ? "Подъёмный механизм Blum Aventos"
            : "Подъёмный механизм / газлифт мебельный",
          "Подъёмные механизмы",
          tierKey === "premium" ? 4500 : tierKey === "optimal" ? 950 : 350,
          "компл.",
          liftsCount,
        ),
      );
    }
  } else {
    // Wardrobe rod
    const rodMatch = pickCatalogProductForTier(
      catalogProducts,
      tierKey,
      ["штанга", "пантограф", "вешал"],
      [],
      ["Оснащение шкафов", "Наполнение шкафов"],
    );
    addedProducts.push(
      makeAddedProductEntry(
        rodMatch,
        `ai_cat_rod_${tierKey}`,
        tierKey === "premium" ? "Штанга овальная / пантограф Премиум" : "Штанга мебельная хром + фланцы",
        "Оснащение шкафов",
        tierKey === "premium" ? 3200 : 650,
        "компл.",
        Math.max(1, Math.floor(moduleCount / 2)),
      ),
    );
  }

  // 5. Assembly / Delivery services ONLY when enabled in specificationConfig.contractSumIncludes
  const assemblyAllowed = req.include_assembly !== false && contractSumIncludes?.assembly !== false;
  if (assemblyAllowed) {
    const assemblyRow = breakdown.find((b) => normalizeSearchStr(b.title).includes("сборк"));
    const assemblyPrice =
      assemblyRow && assemblyRow.clientPriceRub > 0
        ? assemblyRow.clientPriceRub
        : Math.max(4000, Math.round(totalLinearMeters * 4500));
    addedServices.push({
      id: `ai_srv_assembly_${tierKey}`,
      name: "Сборка и монтаж изделия",
      category: "Работы и услуги",
      price: assemblyPrice,
      qty: 1,
      quantity: 1,
      unit: "усл.",
    });
  }
  if (contractSumIncludes?.delivery === true) {
    const deliveryRow = breakdown.find((b) => normalizeSearchStr(b.title).includes("доставк"));
    if (deliveryRow && deliveryRow.clientPriceRub > 0) {
      addedServices.push({
        id: `ai_srv_delivery_${tierKey}`,
        name: "Доставка и подъем",
        category: "Работы и услуги",
        price: deliveryRow.clientPriceRub,
        qty: 1,
        quantity: 1,
        unit: "усл.",
      });
    }
  }

  return { addedProducts, addedServices };
}

function formatCleanDecorDisplay(rawKey: string): string {
  return String(rawKey || "")
    .replace(/\|+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickRealCarcassDecorAndPrice(
  ctx: CompanyPricingContext | undefined,
  brandHint: string | undefined,
  thicknessMm: number,
  tierKey: "basic" | "optimal" | "premium",
): { decorKey: string; brandName: string; price: number; sheetW: number; sheetH: number } {
  const allPrices = { ...(ctx?.production?.prices || {}), ...(ctx?.prices || {}) };
  const brands = ctx?.production?.ldspBrands || [];
  const lowerHint = normalizeSearchStr(brandHint);
  const spaceHint = formatCleanDecorDisplay(brandHint || "").toLowerCase();
  const hintFirstWord = spaceHint.split(" ")[0] || "";
  const thickStr = String(thicknessMm || 16);

  const matchedBrandMeta =
    brands.find((b) => lowerHint && (normalizeSearchStr(b.brand).includes(lowerHint) || spaceHint.includes(normalizeSearchStr(b.brand)))) ||
    brands.find((b) => hintFirstWord && normalizeSearchStr(b.brand).includes(hintFirstWord)) ||
    brands.find((b) => (b.type || "ЛДСП") === "ЛДСП") ||
    brands[0];

  const sheetW = Number(matchedBrandMeta?.width) || 2800;
  const sheetH = Number(matchedBrandMeta?.height) || 2070;

  type PriceCand = { rawKey: string; baseDecor: string; displayDecor: string; brand: string; price: number; thickMatches: boolean; brandMatches: boolean; exactDecorMatch: boolean };
  const candidates: PriceCand[] = [];

  for (const [k, rawVal] of Object.entries(allPrices)) {
    const val = Number(rawVal);
    if (!Number.isFinite(val) || val < 700 || val > 60000) continue;
    const lk = normalizeSearchStr(k);
    if (
      lk.startsWith("manual_") ||
      lk.startsWith("edgeprice_") ||
      lk.includes("хдф") ||
      lk.includes("hdf") ||
      lk.includes("двп") ||
      lk.includes("распил") ||
      lk.includes("обработка") ||
      lk.includes("радиус") ||
      lk.includes("кромк") ||
      lk.includes("столешниц")
    ) {
      continue;
    }

    const parts = k.split("|");
    const lastPart = parts[parts.length - 1]?.trim() || "";
    const hasNumericThickSuffix = /^\d{1,2}$/.test(lastPart) && parts.length >= 2;
    const baseDecor = hasNumericThickSuffix ? parts.slice(0, -1).join("|") : k;
    const keyThick = hasNumericThickSuffix ? lastPart : "16";
    const displayDecor = formatCleanDecorDisplay(baseDecor);
    const displayLower = displayDecor.toLowerCase();
    const brand = parts[0]?.trim() || displayDecor.split(" ")[0] || matchedBrandMeta?.brand || "ЛДСП";
    const thickMatches = keyThick === thickStr;
    const exactDecorMatch = Boolean(spaceHint && (displayLower === spaceHint || lk === lowerHint));
    const brandMatches = Boolean(
      (hintFirstWord && displayLower.includes(hintFirstWord)) ||
        (!lowerHint && matchedBrandMeta?.brand && displayLower.includes(normalizeSearchStr(matchedBrandMeta.brand))),
    );
    candidates.push({ rawKey: k, baseDecor, displayDecor, brand, price: val, thickMatches, brandMatches, exactDecorMatch });
  }

  const pickFrom = (arr: PriceCand[]): PriceCand | null => {
    if (arr.length === 0) return null;
    const sorted = [...arr].sort((a, b) => a.price - b.price);
    if (tierKey === "basic") return sorted[0];
    if (tierKey === "premium") return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))];
    return sorted[Math.floor(sorted.length / 2)];
  };

  const chosen =
    candidates.find((c) => c.exactDecorMatch && c.thickMatches) ||
    candidates.find((c) => c.exactDecorMatch) ||
    pickFrom(candidates.filter((c) => c.brandMatches && c.thickMatches)) ||
    pickFrom(candidates.filter((c) => c.thickMatches)) ||
    pickFrom(candidates.filter((c) => c.brandMatches)) ||
    pickFrom(candidates);

  if (chosen) {
    return {
      decorKey: chosen.displayDecor,
      brandName: chosen.brand,
      price: chosen.price,
      sheetW,
      sheetH,
    };
  }

  const fallbackBrand = matchedBrandMeta?.brand || hintFirstWord || (tierKey === "basic" ? "ЛДСП Стандарт" : "Egger");
  return {
    decorKey: spaceHint ? formatCleanDecorDisplay(brandHint!) : `${fallbackBrand} Белый базовый`,
    brandName: fallbackBrand,
    price: tierKey === "premium" ? 5200 : tierKey === "optimal" ? 4100 : 3200,
    sheetW,
    sheetH,
  };
}

function pickRealHdfDecorAndPrice(
  ctx: CompanyPricingContext | undefined,
): { decorKey: string; price: number } {
  const allPrices = { ...(ctx?.production?.prices || {}), ...(ctx?.prices || {}) };
  const hdfCands: Array<{ baseDecor: string; price: number; isWhite: boolean }> = [];

  for (const [k, rawVal] of Object.entries(allPrices)) {
    const val = Number(rawVal);
    if (!Number.isFinite(val) || val < 200 || val > 15000) continue;
    const lk = normalizeSearchStr(k);
    if (!lk.includes("хдф") && !lk.includes("hdf") && !lk.includes("двп")) continue;
    if (lk.startsWith("manual_") || lk.includes("распил")) continue;
    const parts = k.split("|");
    const lastPart = parts[parts.length - 1]?.trim() || "";
    const baseDecor = /^\d+$/.test(lastPart) && parts.length >= 2 ? parts.slice(0, -1).join("|") : k;
    hdfCands.push({ baseDecor: formatCleanDecorDisplay(baseDecor), price: val, isWhite: lk.includes("бел") || lk.includes("white") });
  }

  const chosen = hdfCands.find((c) => c.isWhite) || hdfCands[0];
  if (chosen) {
    return { decorKey: chosen.baseDecor, price: chosen.price };
  }
  return { decorKey: "ХДФ Белый", price: 1100 };
}

function pickRealFacadeDetailsForProject(params: {
  ctx: CompanyPricingContext | undefined;
  facadeTypeInput: string | undefined;
  categoryHint: string | undefined;
  millingHint: string | undefined;
  thicknessMm: number;
  tierKey: "basic" | "optimal" | "premium";
  carcassMat: { decorKey: string; brandName: string; price: number; sheetW: number; sheetH: number };
}): {
  isSheetFacade: boolean;
  displayLabel: string;
  decorKey: string;
  customTypeDisplayName: string;
  categoryName: string;
  millingName: string;
  basePrice: number;
  sheetW: number;
  sheetH: number;
} {
  const { ctx, facadeTypeInput, categoryHint, millingHint, thicknessMm, tierKey, carcassMat } = params;
  const rawType = normalizeSearchStr(facadeTypeInput);
  // Honor configured facade type even for basic tier (only default to LDSP sheet when unspecified or explicitly LDSP)
  const isSheet = !rawType ? tierKey === "basic" : rawType === "ldsp" || rawType.includes("лдсп");

  if (isSheet) {
    const sheetMat = pickRealCarcassDecorAndPrice(ctx, undefined, thicknessMm, tierKey);
    const chosen = sheetMat.price > 0 ? sheetMat : carcassMat;
    return {
      isSheetFacade: true,
      displayLabel: `ЛДСП (${chosen.decorKey})`,
      decorKey: chosen.decorKey,
      customTypeDisplayName: "sheet",
      categoryName: "",
      millingName: "",
      basePrice: chosen.price,
      sheetW: chosen.sheetW,
      sheetH: chosen.sheetH,
    };
  }

  // Match company's real custom facade settings (so App.tsx resolves exact settings & grid price!)
  const candidates: Array<{ displayName: string; settings?: SharedFacadeSettings }> = [];
  if (ctx?.production?.facadeSettings) {
    candidates.push({
      displayName: ctx.production.facadeSettings.displayName || "Пленка",
      settings: ctx.production.facadeSettings,
    });
  }
  if (ctx?.production?.enamelSettings) {
    candidates.push({
      displayName: ctx.production.enamelSettings.displayName || "Эмаль",
      settings: ctx.production.enamelSettings,
    });
  }
  for (const extra of ctx?.production?.extraFacadeTypes || []) {
    if (extra?.displayName) {
      candidates.push({ displayName: extra.displayName, settings: extra.settings });
    }
  }

  const isEnamelHint = rawType.includes("эмал") || rawType.includes("enamel") || rawType.includes("краш") || (!rawType && tierKey === "premium");
  let selected = candidates.find((c) => rawType && normalizeSearchStr(c.displayName).includes(rawType));
  if (!selected && isEnamelHint) {
    selected = candidates.find((c) => normalizeSearchStr(c.displayName).includes("эмал")) || candidates[1] || candidates[0];
  }
  if (!selected) {
    selected = candidates.find((c) => normalizeSearchStr(c.displayName).includes("плен")) || candidates[0];
  }

  const customTypeDisplayName = selected?.displayName || (isEnamelHint ? "Эмаль" : "Пленка");
  const settings = selected?.settings;

  let matchedCat: { id: string; name: string } | undefined;
  let matchedMill: { id: string; name: string } | undefined;
  let gridPrice = 0;

  if (settings && settings.priceGrid && Object.keys(settings.priceGrid).length > 0) {
    const categories = settings.categories || [];
    const millings = settings.millings || [];
    const catLower = normalizeSearchStr(categoryHint);
    const millLower = normalizeSearchStr(millingHint);

    // Try hinted pair first
    const hintCat = categories.find(
      (c) => catLower && (normalizeSearchStr(c.name).includes(catLower) || normalizeSearchStr(c.id) === catLower),
    );
    const hintMill = millings.find(
      (m) => millLower && (normalizeSearchStr(m.name).includes(millLower) || normalizeSearchStr(m.id) === millLower),
    );
    if (hintCat && hintMill) {
      const p =
        (Number(settings.priceGrid[`${hintCat.id}:${hintMill.id}`]) || 0) +
        (Number(settings.thicknessGrid?.[`${thicknessMm}:${hintMill.id}`]) || 0);
      if (p > 0) {
        matchedCat = hintCat;
        matchedMill = hintMill;
        gridPrice = p;
      }
    }

    // Otherwise scan for ANY valid (cat, mill) pair with gridPrice > 0!
    if (gridPrice <= 0) {
      const pricedPairs: Array<{ cat: { id: string; name: string }; mill: { id: string; name: string }; price: number }> = [];
      for (const c of categories) {
        for (const m of millings) {
          const base = Number(settings.priceGrid[`${c.id}:${m.id}`]) || 0;
          if (base > 0) {
            const surcharge = Number(settings.thicknessGrid?.[`${thicknessMm}:${m.id}`]) || 0;
            pricedPairs.push({ cat: c, mill: m, price: base + surcharge });
          }
        }
      }
      if (pricedPairs.length > 0) {
        pricedPairs.sort((a, b) => a.price - b.price);
        const picked =
          tierKey === "premium"
            ? pricedPairs[Math.min(pricedPairs.length - 1, Math.floor(pricedPairs.length * 0.65))]
            : pricedPairs[0];
        matchedCat = picked.cat;
        matchedMill = picked.mill;
        gridPrice = picked.price;
      }
    }
  }

  const fallbackPrice = isEnamelHint ? 11500 : rawType.includes("пласт") || rawType.includes("agt") ? 8500 : 6200;
  const finalBasePrice = gridPrice > 0 ? gridPrice : fallbackPrice;

  return {
    isSheetFacade: false,
    displayLabel: customTypeDisplayName,
    decorKey: `${customTypeDisplayName} Матовый`,
    customTypeDisplayName,
    categoryName: matchedCat?.name || categoryHint || "",
    millingName: matchedMill?.name || millingHint || "",
    basePrice: finalBasePrice,
    sheetW: 2800,
    sheetH: 2070,
  };
}

function normalizeEdgeTh(val: string | undefined, fallback = "0.4"): string {
  const s = String(val || "").replace(" мм", "").trim();
  if (!s) return fallback;
  if (s === "1" || s === "1.0") return "1.0";
  if (s === "2" || s === "2.0") return "2.0";
  if (s === "0.8") return "0.8";
  if (s === "0.4") return "0.4";
  return s;
}

function pickRealEdgeDecorAndPrice(
  ctx: CompanyPricingContext | undefined,
  catalogProducts: any[],
  carcassDecorOrBrand: string,
  preferredCarcassEdgeTh?: string,
  preferredFacadeEdgeTh?: string,
): { edgeDecor: string; carcassThickness: string; facadeThickness: string; price: number } {
  const normCarcass = normalizeSearchStr(formatCleanDecorDisplay(carcassDecorOrBrand));
  const tokens = normCarcass.split(/\s+/).filter((t) => t.length >= 2);
  const codeTokens = tokens.filter((t) => /^[a-zа-я]*\d{3,5}[a-zа-я0-9]*$/i.test(t));
  const colorTokens = tokens.filter((t) =>
    ["бел", "сер", "кашемир", "графит", "черн", "дуб", "ясен", "орех", "беж", "крем", "слон", "антрац", "альп", "платин", "базов"].some((cw) =>
      t.includes(cw),
    ),
  );
  const prefCarcassTh = normalizeEdgeTh(preferredCarcassEdgeTh, "");
  const prefFacadeTh = normalizeEdgeTh(preferredFacadeEdgeTh, "1.0");

  const scoreMatch = (text: string, thStr: string): number => {
    const low = normalizeSearchStr(text);
    let score = 0;
    for (const ct of codeTokens) {
      if (low.includes(ct)) score += 100;
    }
    for (const col of colorTokens) {
      if (low.includes(col)) score += 35;
    }
    if (tokens[0] && low.includes(tokens[0])) score += 10;
    if (prefCarcassTh && thStr === prefCarcassTh) score += 20;
    return score;
  };

  // 1. Score real entries from company's ctx.edgePrices
  const edgePriceEntries: Array<{ decor: string; th: string; price: number; score: number }> = [];
  for (const [k, rawVal] of Object.entries(ctx?.edgePrices || {})) {
    const val = Number(rawVal);
    if (!Number.isFinite(val) || val <= 0 || val > 2000) continue;
    const m = k.match(/^edgePrice_(.+)_([0-9.]+)$/);
    if (m) {
      const dec = m[1];
      const th = normalizeEdgeTh(m[2], "0.4");
      edgePriceEntries.push({ decor: dec, th, price: val, score: scoreMatch(dec, th) });
    }
  }
  edgePriceEntries.sort((a, b) => b.score - a.score);
  const bestEdgeMap = edgePriceEntries[0];

  // 2. Score real edge products from company catalog (category === "Кромочные материалы", price > 0)
  const edgeProds = (catalogProducts || [])
    .filter(
      (p) =>
        p &&
        !p.isDeleted &&
        !p.archived &&
        normalizeSearchStr(p.category).includes("кромоч") &&
        getCatalogItemNumericPrice(p) > 0,
    )
    .map((p) => {
      const th = normalizeEdgeTh(p.thickness, "0.4");
      const decor = String(p.decor || p.name || "ПВХ в цвет корпуса");
      return {
        decor,
        th,
        price: getCatalogItemNumericPrice(p),
        score: scoreMatch(`${p.decor || ""} ${p.name || ""}`, th),
      };
    })
    .sort((a, b) => b.score - a.score);
  const bestCatalogEdge = edgeProds[0];

  const chosen =
    bestEdgeMap && (!bestCatalogEdge || bestEdgeMap.score >= bestCatalogEdge.score)
      ? bestEdgeMap
      : bestCatalogEdge;

  if (chosen && chosen.score > 0) {
    return {
      edgeDecor: chosen.decor,
      carcassThickness: prefCarcassTh || chosen.th || "0.4",
      facadeThickness: prefFacadeTh,
      price: chosen.price,
    };
  }

  if (chosen) {
    return {
      edgeDecor: formatCleanDecorDisplay(carcassDecorOrBrand) || chosen.decor,
      carcassThickness: prefCarcassTh || chosen.th || "0.4",
      facadeThickness: prefFacadeTh,
      price: chosen.price,
    };
  }

  // 3. Sensible non-zero fallback so App.tsx never gets 0 ₽ edge price
  const anyVal = Object.values(ctx?.edgePrices || {})
    .map(Number)
    .find((v) => Number.isFinite(v) && v > 0 && v < 2000);
  return {
    edgeDecor: `${formatCleanDecorDisplay(carcassDecorOrBrand) || "ЛДСП"} ПВХ`,
    carcassThickness: prefCarcassTh || "0.4",
    facadeThickness: prefFacadeTh,
    price: anyVal || 45,
  };
}

function buildConfigSlug(req: ParametricFurnitureRequest): string {
  const typePart = String(req.furniture_type || "custom").replace(/[^a-z0-9_]/gi, "");
  const kl = req.furniture_type === "kitchen" ? resolveKitchenLayoutParams(req) : null;
  const w = Math.round(kl ? kl.wallCenterMm : Number(req.width_mm) || 2000);
  const h = Math.round(Number(req.height_mm) || 0);
  const d = Math.round(Number(req.depth_mm) || 0);
  const wl = Math.round(kl ? kl.wallLeftMm : Number(req.second_wall_mm) || 0);
  const wr = Math.round(kl ? kl.wallRightMm : Number(req.third_wall_mm) || 0);
  const shape = kl ? kl.layoutType : String(req.layout_shape || "s").slice(0, 2);
  const modCount = Array.isArray(req.modules) && req.modules.length > 0 ? `_m${req.modules.length}` : "";
  return `${typePart}_${shape}_${w}${wl ? `x${wl}` : ""}${wr ? `x${wr}` : ""}${h ? `_h${h}` : ""}${d ? `_d${d}` : ""}${modCount}`;
}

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
  catalogProducts?: any[];
  ctx?: CompanyPricingContext;
  variantGroupId?: string;
  tier?: FurnitureTierSummary;
  lastMessageAt?: string;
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
    catalogProducts = [],
    ctx,
    variantGroupId,
    tier,
    lastMessageAt,
  } = params;

  const effectiveReq: ParametricFurnitureRequest = tier?.request ? { ...req, ...tier.request } : req;
  const effectiveTierKey: "basic" | "optimal" | "premium" = tier?.tierKey || "optimal";
  const effectiveTotal = tier ? tier.totalClientPriceRub : estimate.totalClientPriceRub;
  const effectiveBreakdown = tier?.breakdown && tier.breakdown.length > 0 ? tier.breakdown : estimate.breakdown;

  const nowIso = new Date().toISOString();
  const vkDialogUrl = vkPeerId
    ? `https://vk.com/gim${vkGroupId}?sel=${vkPeerId}`
    : `https://vk.com/club${vkGroupId}`;
  const displayName = (clientName || existingProject?.clientInfo?.name || `Клиент ВК #${vkPeerId || "чат"}`).trim();
  const groupTitle = `ВК (ИИ): ${displayName} — ${estimate.furnitureLabel}`;
  const projectName = tier
    ? `${estimate.furnitureLabel} (${estimate.dimensionsSummary}) — ${tier.tierName}`
    : `ВК (ИИ): ${displayName} — ${estimate.furnitureLabel} (${estimate.dimensionsSummary})`;

  const widthMm = Math.max(400, Math.min(12000, Math.round(Number(effectiveReq.width_mm) || 2000)));
  const isKitchen = effectiveReq.furniture_type === "kitchen";
  const isSliding = effectiveReq.furniture_type === "wardrobe_sliding";
  const heightMm = Math.max(
    400,
    Math.min(
      3400,
      Math.round(Number(effectiveReq.height_mm) || (isKitchen ? (effectiveReq.anthresole ? 2500 : 2160) : 2400)),
    ),
  );
  const depthMm = Math.max(250, Math.min(900, Math.round(Number(effectiveReq.depth_mm) || 600)));
  const thickness = Number(effectiveReq.carcass_thickness_mm) || 16;
  const facadeThickness = Number(effectiveReq.facade_thickness_mm) || (effectiveTierKey === "basic" ? 16 : 18);

  // Pick REAL company decor keys & non-zero prices so App.tsx never hits 0 ₽ / «Заполните все цены»
  const botTpl = ctx?.botTemplate;
  const defaultDrawerDepthMm = Math.max(250, Math.min(550, Number(botTpl?.defaultDrawerDepthMm) || 500));
  const realCarcass = pickRealCarcassDecorAndPrice(ctx, effectiveReq.carcass_brand, thickness, effectiveTierKey);
  const realHdf = pickRealHdfDecorAndPrice(ctx);
  const realFacade = pickRealFacadeDetailsForProject({
    ctx,
    facadeTypeInput: effectiveReq.facade_type || tier?.facadeLabel,
    categoryHint: effectiveReq.facade_category,
    millingHint: effectiveReq.facade_milling,
    thicknessMm: facadeThickness,
    tierKey: effectiveTierKey,
    carcassMat: realCarcass,
  });
  const realEdge = pickRealEdgeDecorAndPrice(
    ctx,
    catalogProducts,
    realCarcass.decorKey || realCarcass.brandName,
    botTpl?.edgeThicknessCarcass,
    botTpl?.edgeThicknessFacade,
  );

  const carcassBrand = realCarcass.brandName;
  const facadeLabel = realFacade.displayLabel;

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

  let kitchenSceneBuilt: BuiltKitchenSceneResult | null = null;
  let kitchenModules: any[] = [];
  let moduleCount = 2;
  let doorsCount = 4;
  let hingesCount = 8;
  let cornerCount = 0;
  let liftsCount = 0;
  let drawersCount = Math.max(0, Number(effectiveReq.drawers_count ?? (isKitchen ? 3 : 2)));
  let totalLinearMeters = widthMm / 1000;

  if (isKitchen) {
    kitchenSceneBuilt = buildKitchenSceneModules(effectiveReq);
    kitchenModules = kitchenSceneBuilt.modules;
    totalLinearMeters = kitchenSceneBuilt.totalLinearMeters;
    moduleCount = Math.max(2, kitchenModules.filter((m) => m.category === "lower" || m.category === "tall").length);
    doorsCount = kitchenSceneBuilt.totalDoors;
    hingesCount = kitchenSceneBuilt.totalHinges;
    cornerCount = kitchenModules.filter((m) => m.category === "lower" && m.isCorner).length;
    if (effectiveReq.drawers_count === undefined && kitchenSceneBuilt.totalDrawers > 0) {
      drawersCount = kitchenSceneBuilt.totalDrawers;
    }

    for (let idx = 0; idx < kitchenModules.length; idx++) {
      const mod = kitchenModules[idx];
      const hwInfo = getKitchenModuleDoorsAndHinges(mod);
      if (hwInfo.skipCarcassAndFacade) continue;
      if (hwInfo.isLift) liftsCount += 1;

      const mw = Math.max(200, Number(mod.width) || 600);
      const mh = Math.max(250, Number(mod.height) || 720);
      const md = Math.max(280, Number(mod.depth) || 512);
      const innerW = Math.max(100, mw - thickness * 2);

      const labelPrefix = `${mod.name} #${idx + 1}`;
      addC(`${labelPrefix}: Боковина лев.`, md, mh);
      addC(`${labelPrefix}: Боковина прав.`, md, mh);
      addC(`${labelPrefix}: Дно`, innerW, md);
      if (mod.category === "lower") {
        addC(`${labelPrefix}: Царга передняя`, innerW, 100);
        addC(`${labelPrefix}: Царга задняя`, innerW, 100);
      } else {
        addC(`${labelPrefix}: Крыша`, innerW, md);
      }
      const shelves = Math.max(0, Number(mod.shelvesCount) || 0);
      for (let s = 0; s < shelves; s++) {
        addC(`${labelPrefix}: Полка ${s + 1}`, innerW, Math.max(200, md - 25));
      }
      addH(`${labelPrefix}: Задняя стенка`, Math.max(100, mw - 4), Math.max(100, mh - 4));
      if (hwInfo.facadePanels > 0) {
        const facW = mod.isCorner ? Math.max(300, mw - (mod.cornerBlindWidth || 512)) : Math.max(100, mw - 4);
        const panelW = Math.max(120, Math.round(facW / hwInfo.facadePanels));
        const panelH =
          hwInfo.facadePanels > 1 && (mod.fillingType?.startsWith("drawers") || mod.fillingType === "tall_fridge")
            ? Math.max(120, Math.round((mh - 8) / hwInfo.facadePanels))
            : Math.max(100, mh - 4);
        for (let fp = 0; fp < hwInfo.facadePanels; fp++) {
          addF(`${labelPrefix}: Фасад${hwInfo.facadePanels > 1 ? ` ${fp + 1}` : ""}`, panelW, panelH);
        }
      }
    }
  } else {
    const sections = Math.max(2, Math.min(6, Math.round(Number(effectiveReq.sections_count) || Math.round(widthMm / 650))));
    moduleCount = sections;
    const secW = Math.max(200, Math.round((widthMm - thickness * (sections + 1)) / sections));
    addC("Боковина левая", depthMm, heightMm);
    addC("Боковина правая", depthMm, heightMm);
    addC("Крыша", Math.max(200, widthMm - thickness * 2), depthMm);
    addC("Дно", Math.max(200, widthMm - thickness * 2), depthMm);
    addC("Цоколь передний", Math.max(200, widthMm - thickness * 2), 80);
    addH("Задняя стенка", Math.max(200, widthMm - 6), Math.max(200, heightMm - 86));
    for (let s = 1; s < sections; s++) addC(`Перегородка #${s}`, Math.max(200, depthMm - 30), Math.max(200, heightMm - 80));
    for (let s = 0; s < sections; s++) {
      for (let p = 0; p < 4; p++) addC(`Полка С${s + 1}.${p + 1}`, secW, Math.max(200, depthMm - 40));
    }
    doorsCount = isSliding ? Math.max(2, Math.round(widthMm / 850)) : Math.max(2, Math.round(widthMm / 480));
    const hingesPerDoor = heightMm >= 2100 ? 4 : heightMm >= 1500 ? 3 : 2;
    hingesCount = isSliding ? 0 : doorsCount * hingesPerDoor;
    const doorW = Math.max(250, Math.round(widthMm / doorsCount) - 4);
    for (let d = 0; d < doorsCount; d++) addF(`Фасад #${d + 1}`, doorW, Math.max(300, heightMm - 80));
  }

  // Add drawer box parts to BOM honoring defaultDrawerDepthMm
  const resolvedDrawerDepth = Math.min(defaultDrawerDepthMm, Math.max(250, depthMm - 60));
  for (let dr = 0; dr < Math.min(12, drawersCount); dr++) {
    addC(`Ящик #${dr + 1}: Боковины (2 шт.)`, resolvedDrawerDepth, 140);
    addC(`Ящик #${dr + 1}: Задняя стенка`, 500, 140);
    addH(`Ящик #${dr + 1}: Дно ХДФ`, 500, Math.max(220, resolvedDrawerDepth - 10));
  }

  const carcassKey = `ЛДСП|${thickness}|${carcassBrand}`;
  const hdfKey = `ХДФ|3|Белый`;
  const facadeKey = `Фасад|${facadeThickness}|${facadeLabel}`;

  const sumArea = (arr: SharedDetail[]) => Number(arr.reduce((s, d) => s + d.area, 0).toFixed(2));
  const sumEdge = (arr: SharedDetail[]) => Number(arr.reduce((s, d) => s + d.edgeLength, 0).toFixed(2));

  const carcassBreakdown = effectiveBreakdown.find((b) => normalizeSearchStr(b.title).includes("корпус"));
  const facadeBreakdown = effectiveBreakdown.find((b) => normalizeSearchStr(b.title).includes("фасад"));

  const results: Record<string, any> = {
    [carcassKey]: {
      type: "ЛДСП",
      name: `Корпус ${carcassBrand}`,
      color: carcassBrand,
      thickness,
      area: sumArea(carcassDetails),
      edgeLength: sumEdge(carcassDetails),
      totalPrice: carcassBreakdown?.clientPriceRub || 0,
      details: carcassDetails,
    },
    [hdfKey]: {
      type: "ХДФ",
      name: "ХДФ 3 мм",
      color: "Белый",
      thickness: 3,
      area: sumArea(hdfDetails),
      edgeLength: 0,
      totalPrice: 0,
      details: hdfDetails,
    },
    [facadeKey]: {
      type: "Фасад",
      name: `Фасад (${facadeLabel})`,
      color: facadeLabel,
      thickness: facadeThickness,
      area: sumArea(facadeDetails),
      edgeLength: sumEdge(facadeDetails),
      totalPrice: facadeBreakdown?.clientPriceRub || 0,
      details: facadeDetails,
    },
  };

  const { addedProducts, addedServices } = buildCatalogProductsAndServicesForTier({
    req: effectiveReq,
    tierKey: effectiveTierKey,
    tierName: tier?.tierName || "Оптима (Стандарт)",
    catalogProducts,
    moduleCount,
    doorsCount,
    hingesCount,
    drawersCount,
    liftsCount,
    cornerCount,
    totalLinearMeters,
    breakdown: effectiveBreakdown,
    botTemplate: botTpl,
    contractSumIncludes: ctx?.contractSumIncludes || estimate.contractSumIncludes,
  });

  const matchedHingeProd = addedProducts.find((p) => normalizeSearchStr(p.category).includes("петл") || String(p.id).includes("hinges"));
  const matchedDrawerProd = addedProducts.find((p) => normalizeSearchStr(p.category).includes("выдвиж") || String(p.id).includes("drawers"));
  const matchedHandleProd = addedProducts.find((p) => normalizeSearchStr(p.category).includes("ручк") || String(p.id).includes("handles"));
  const matchedLegProd = addedProducts.find((p) => String(p.id).includes("legs") || normalizeSearchStr(p.category).includes("опор"));
  const matchedCountertopProd = addedProducts.find((p) => normalizeSearchStr(p.category).includes("столешниц") || String(p.id).includes("countertop"));

  const tierWorktopThickness = effectiveTierKey === "premium" && effectiveReq.countertop_type === "compact" ? 12 : 38;
  const tierWorktopName =
    matchedCountertopProd?.name ||
    (effectiveTierKey === "premium"
      ? "Столешница Компакт-плита / Камень Мрамор"
      : effectiveTierKey === "optimal"
        ? "Столешница Дуб Галифакс натуральный 38 мм"
        : "Столешница влагостойкая пластиковая 38 мм");
  const ctNameNorm = normalizeSearchStr(tierWorktopName);
  const resolvedWorktopStockLen =
    ctNameNorm.includes("4200") || ctNameNorm.includes("4,2") || ctNameNorm.includes("4.2")
      ? 4200
      : ctNameNorm.includes("4100")
        ? 4100
        : ctNameNorm.includes("3050")
          ? 3050
          : 3000;
  const tierWorktopColor = effectiveTierKey === "premium" ? "#E8E6E1" : effectiveTierKey === "optimal" ? "#A88256" : "#C9B99F";
  const tierLowerFacadeColor = effectiveTierKey === "premium" ? "#5A656B" : effectiveTierKey === "optimal" ? "#CFC7BE" : "#DED7CE";
  const tierUpperFacadeColor = effectiveTierKey === "premium" ? "#F7F7F5" : "#F5F6F8";

  const resolvedKitchenLayoutType: KitchenLayoutType = kitchenSceneBuilt?.layoutType || "straight";
  const resolvedWallCenter = kitchenSceneBuilt ? kitchenSceneBuilt.wallCenterLength : Math.max(2400, widthMm);
  const resolvedWallLeft = kitchenSceneBuilt ? kitchenSceneBuilt.wallLeftLength : Math.max(2000, Number(effectiveReq.wall_left_length || effectiveReq.second_wall_mm || 1600));
  const resolvedWallRight = kitchenSceneBuilt ? kitchenSceneBuilt.wallRightLength : Math.max(2000, Number(effectiveReq.wall_right_length || effectiveReq.third_wall_mm || 1600));
  const resolvedRoomHeight = Math.max(
    kitchenSceneBuilt?.hasAnthresole ? 2750 : 2650,
    heightMm + 160,
  );

  const sectionsCount = Math.max(2, Math.min(6, Math.round(Number(effectiveReq.sections_count) || Math.round(widthMm / 650))));
  const sectionW = Math.round((widthMm - thickness * (sectionsCount + 1)) / sectionsCount);
  const constructorScene = {
    version: 1,
    projectName,
    mode: isKitchen ? "kitchen" : "wardrobe",
    materials: {
      carcassMaterialName: carcassBrand,
      carcassColor: "#F5F6F8",
      carcassThickness: thickness,
      facadeLowerMaterialName: facadeLabel,
      facadeLowerColor: tierLowerFacadeColor,
      facadeUpperMaterialName: facadeLabel,
      facadeUpperColor: tierUpperFacadeColor,
      worktopMaterialName: tierWorktopName,
      worktopColor: tierWorktopColor,
      worktopThickness: tierWorktopThickness,
      backsplashMaterialName: "Стеновая панель Мрамор Каррара",
      backsplashColor: "#ECEEEF",
      hdfMaterialName: "ХДФ Белый 3 мм",
      defaultHandleType: effectiveTierKey === "premium" ? "gola" : "bar",
      defaultHandleOrientation: "auto",
      defaultHandlePlacement: "auto",
      defaultHandleColor: "#1E242B",
      defaultFacadeOverhangMm: 20,
      ...(matchedHingeProd?.id && !String(matchedHingeProd.id).startsWith("ai_cat_") ? { defaultHingeProductId: matchedHingeProd.id } : {}),
      defaultHingeProductName: matchedHingeProd?.name || "Петля накладная с доводчиком",
      ...(matchedDrawerProd?.id && !String(matchedDrawerProd.id).startsWith("ai_cat_") ? { defaultDrawerProductId: matchedDrawerProd.id } : {}),
      defaultDrawerProductName: matchedDrawerProd?.name || `Направляющие скрытого монтажа с доводчиком ${resolvedDrawerDepth}мм`,
      ...(matchedHandleProd?.id && !String(matchedHandleProd.id).startsWith("ai_cat_") ? { defaultHandleProductId: matchedHandleProd.id } : {}),
      defaultHandleProductName: matchedHandleProd?.name || "Ручка-скоба черная матовая 160мм",
      ...(matchedLegProd?.id && !String(matchedLegProd.id).startsWith("ai_cat_") ? { defaultLegProductId: matchedLegProd.id } : {}),
      defaultLegProductName: matchedLegProd?.name || "Опора кухонная регулируемая H=100мм",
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
        drawersCount: idx === 0 ? Math.min(5, drawersCount) : 0,
        drawerHeight: 180,
        hasRodTop: idx % 2 === 1,
        hasRodMid: false,
        hasPantograph: false,
        hasShoeRack: false,
      })),
    },
    kitchen: {
      layoutType: resolvedKitchenLayoutType,
      wallCenterLength: resolvedWallCenter,
      wallLeftLength: resolvedWallLeft,
      wallRightLength: resolvedWallRight,
      roomHeight: resolvedRoomHeight,
      plinthHeight: 100,
      worktopThickness: tierWorktopThickness,
      upperElevation: 1460,
      hasUnifiedWorktop: effectiveReq.has_countertop !== false,
      hasBacksplash: true,
      wallGapMm: 45,
      hdfThicknessMm: 3,
      worktopDepthMm: 600,
      worktopOverhangMm: 40,
      plinthSetbackMm: 80,
      cornerJointType: "plank",
      worktopStockLength: resolvedWorktopStockLen,
      isGolaProfile: effectiveTierKey === "premium",
      modules: kitchenModules,
      obstacles: kitchenSceneBuilt?.obstacles || [],
    },
    updatedAt: nowIso,
  };

  const b24DealStr = bitrixDealId ? String(bitrixDealId) : existingProject?.bitrix24DealId || "";
  const b24DealNum = b24DealStr && /^\d+$/.test(b24DealStr) ? Number(b24DealStr) : null;
  const resolvedVariantGroupId =
    variantGroupId ||
    existingProject?.variantGroupId ||
    (vkPeerId ? `vk_ai_${vkGroupId}_${vkPeerId}` : `vk_ai_${projectId}`);

  // Preserve 'manual' if manager already promoted this AI project into regular Projects!
  const resolvedSource = existingProject?.source === "manual" ? "manual" : "ai_vk";

  const summaryRows = effectiveBreakdown.map((b, idx) => ({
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

  const isSheetFacade = realFacade.isSheetFacade;

  // Build complete non-zero prices & edgePrices maps so App.tsx loadProject() NEVER zeros out rows!
  const projectPrices: Record<string, number> = {
    ...(ctx?.production?.prices || {}),
    ...(ctx?.prices || {}),
  };
  const setMatPrice = (decor: string, th: number, priceVal: number) => {
    const p = Math.max(1, Math.round(priceVal));
    if (String(th) === "16") {
      projectPrices[decor] = p;
      projectPrices[decor.replace(/ /g, "|")] = p;
    } else {
      projectPrices[`${decor}|${th}`] = p;
      projectPrices[`${decor.replace(/ /g, "|")}|${th}`] = p;
      if (!projectPrices[decor]) projectPrices[decor] = p;
    }
  };
  setMatPrice(realCarcass.decorKey, thickness, realCarcass.price);
  projectPrices[carcassKey] = realCarcass.price;
  projectPrices[`manual_${carcassKey}`] = realCarcass.price;

  setMatPrice(realHdf.decorKey, 3, realHdf.price);
  projectPrices[hdfKey] = realHdf.price;
  projectPrices[`manual_${hdfKey}`] = realHdf.price;

  if (isSheetFacade) {
    setMatPrice(realFacade.decorKey, facadeThickness, realFacade.basePrice);
  } else {
    projectPrices[realFacade.decorKey] = realFacade.basePrice;
    projectPrices[`${realFacade.decorKey}|${facadeThickness}`] = realFacade.basePrice;
  }
  projectPrices[facadeKey] = realFacade.basePrice;
  projectPrices[`manual_${facadeKey}`] = realFacade.basePrice;

  const projectEdgePrices: Record<string, number> = {
    ...(ctx?.edgePrices || {}),
    [carcassKey]: realEdge.price,
    [`edgePrice_${realEdge.edgeDecor}_${realEdge.carcassThickness}`]: realEdge.price,
    [`edgePrice_Не указан_${realEdge.carcassThickness}`]: realEdge.price,
    ...(isSheetFacade
      ? {
          [facadeKey]: realEdge.price,
          [`edgePrice_${realEdge.edgeDecor}_${realEdge.facadeThickness}`]: realEdge.price,
          [`edgePrice_Не указан_${realEdge.facadeThickness}`]: realEdge.price,
        }
      : {}),
  };

  return {
    ...(existingProject || {}),
    id: projectId,
    name: projectName,
    aiGroupTitle: groupTitle,
    variantGroupId: resolvedVariantGroupId,
    tierKey: effectiveTierKey,
    tierName: tier?.tierName || "Оптима (Стандарт)",
    createdAt: existingProject?.createdAt || nowIso,
    updatedAt: nowIso,
    lastMessageAt: lastMessageAt || existingProject?.lastMessageAt || nowIso,
    createdBy: "vk_ai_bot",
    createdByName: "ИИ-менеджер ВКонтакте",
    status: existingProject?.status || "draft",
    source: resolvedSource,
    vkGroupId,
    vkPeerId: vkPeerId || existingProject?.vkPeerId || undefined,
    type: isKitchen ? "Кухня" : isSliding ? "Шкаф-купе" : "Шкаф",
    companyId,
    totalPrice: effectiveTotal,
    vkDialogUrl,
    bitrix24DealId: b24DealStr || undefined,
    b24DealId: b24DealNum,
    clientInfo: mergedClientInfo,
    constructorScene,
    summary: {
      totalPrice: effectiveTotal,
      furnitureLabel: estimate.furnitureLabel,
      dimensionsSummary: estimate.dimensionsSummary,
      tierKey: effectiveTierKey,
      tierName: tier?.tierName || "Оптима (Стандарт)",
      tiers: estimate.tiers.map(({ breakdown: _b, request: _r, ...cleanTier }) => cleanTier),
      vkDialogUrl,
    },
    data: {
      ...(existingProject?.data || {}),
      companyId,
      projectName,
      aiGroupTitle: groupTitle,
      variantGroupId: resolvedVariantGroupId,
      source: resolvedSource,
      vkGroupId,
      vkPeerId: vkPeerId || existingProject?.vkPeerId || undefined,
      tierKey: effectiveTierKey,
      tierName: tier?.tierName || "Оптима (Стандарт)",
      clientName: mergedClientInfo.name,
      clientPhone: mergedClientInfo.phone,
      comment: mergedClientInfo.comment,
      vkDialogUrl,
      bitrix24DealId: b24DealStr || undefined,
      b24DealId: b24DealNum,
      furnitureType: isKitchen ? "Кухня" : isSliding ? "Шкаф-купе" : "Шкаф",
      activeSegment: effectiveTierKey === "premium" ? "Премиум" : effectiveTierKey === "basic" ? "Эконом" : "Средний",
      calcMode: estimate.calcMethodUsed,
      results,
      prices: projectPrices,
      edgePrices: projectEdgePrices,
      edgeDecor: {
        [carcassKey]: realEdge.edgeDecor,
        ...(isSheetFacade ? { [facadeKey]: realEdge.edgeDecor } : {}),
      },
      edgeThickness: {
        [carcassKey]: realEdge.carcassThickness,
        ...(isSheetFacade ? { [facadeKey]: realEdge.facadeThickness } : {}),
      },
      addedProducts,
      addedServices,
      summaryRows,
      constructorScene,
      aiEstimate: {
        ...estimate,
        tiers: estimate.tiers.map(({ breakdown: _b, request: _r, ...cleanTier }) => cleanTier),
      },
      aiRequestParams: effectiveReq,
      selectedDecor: {
        [carcassKey]: realCarcass.decorKey,
        [hdfKey]: realHdf.decorKey,
        [facadeKey]: realFacade.decorKey,
      },
      facadeType: {
        [facadeKey]: isSheetFacade ? "sheet" : "custom",
      },
      facadeCustomType: isSheetFacade
        ? {}
        : {
            [facadeKey]: realFacade.customTypeDisplayName,
          },
      facadeCategory:
        !isSheetFacade && realFacade.categoryName
          ? { [facadeKey]: realFacade.categoryName }
          : {},
      facadeMilling:
        !isSheetFacade && realFacade.millingName
          ? { [facadeKey]: realFacade.millingName }
          : {},
      sheetConfigs: {
        [carcassKey]: { width: realCarcass.sheetW, height: realCarcass.sheetH, name: realCarcass.brandName },
        [hdfKey]: { width: 2440, height: 1830, name: "ХДФ" },
        [facadeKey]: { width: realFacade.sheetW, height: realFacade.sheetH, name: realFacade.displayLabel },
      },
    },
  };
}

export function buildThreeTierVariantProjects(params: {
  companyId: string;
  req: ParametricFurnitureRequest;
  estimate: FurnitureThreeTierEstimateResult;
  vkGroupId: string;
  vkPeerId?: string;
  variantGroupId: string;
  clientName?: string;
  clientPhone?: string;
  clientComment?: string;
  leadTemperature?: string;
  preferredCallTime?: string;
  bitrixDealId?: string;
  catalogProducts?: any[];
  ctx?: CompanyPricingContext;
  existingById?: Record<string, any>;
  lastMessageAt?: string;
}): Array<{ projectId: string; doc: Record<string, any> }> {
  const {
    companyId,
    req,
    estimate,
    vkGroupId,
    vkPeerId,
    variantGroupId,
    clientName,
    clientPhone,
    clientComment,
    leadTemperature,
    preferredCallTime,
    bitrixDealId,
    catalogProducts = [],
    ctx,
    existingById = {},
    lastMessageAt,
  } = params;

  const configSlug = buildConfigSlug(req);
  const safePeer = (vkPeerId || "chat").replace(/[^a-zA-Z0-9_-]/g, "");
  const safeGroup = vkGroupId.replace(/\D+/g, "") || "vk";

  return estimate.tiers.map((tier) => {
    const projectId = `vkai_${safeGroup}_${safePeer}_${configSlug}_${tier.tierKey}`;
    const existingProject = existingById[projectId];
    const doc = buildDraftProjectFromEstimate({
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
      catalogProducts,
      ctx,
      variantGroupId,
      tier,
      lastMessageAt,
    });
    return { projectId, doc };
  });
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

