import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  Layers,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  BrandDirectoryEntry,
  DetailedCuttingMaterialGroup,
  DetailedCuttingPartRow,
  DetailedMaterialType,
  ParsedExcelMaterialCluster,
  buildBrandDirectory,
  downloadDetailedCuttingTemplate,
  getAllDecorOptions,
  parseDetailedCuttingExcelFile,
} from "./detailedCuttingExcel";

export interface DetailedCuttingStats {
  totalParts: number;
  totalAreaM2: number;
  totalEdgeMeters: number;
  estimatedSheets: number;
}

interface DetailedCuttingWorkspaceProps {
  companyName?: string;
  catalogMaterials?: Record<string, string[]>;
  ldspBrands?: Array<{ brand: string; format?: string; type?: string }>;
  groups: DetailedCuttingMaterialGroup[];
  setGroups: React.Dispatch<React.SetStateAction<DetailedCuttingMaterialGroup[]>>;
  parts: DetailedCuttingPartRow[];
  setParts: React.Dispatch<React.SetStateAction<DetailedCuttingPartRow[]>>;
  trimming?: number;
  kerf?: number;
  cuttingType?: "saw" | "nesting";
  isWidgetMode?: boolean;
  onApplyToCalculator?: (
    groups: DetailedCuttingMaterialGroup[],
    parts: DetailedCuttingPartRow[],
  ) => void;
  onOpenEmbedModal?: () => void;
  onStatsChange?: (stats: DetailedCuttingStats) => void;
}

const MATERIAL_TYPES: DetailedMaterialType[] = ["ЛДСП", "МДФ", "ХДФ", "ДВП", "Фасад"];
const EDGE_THICKNESS_OPTIONS = ["0.4", "0.8", "1.0", "2.0"];

function estimateSheetCountForGroup(
  group: DetailedCuttingMaterialGroup,
  groupParts: DetailedCuttingPartRow[],
  trimming: number,
  kerf: number,
): number {
  const usableW = Math.max(200, (group.sheetWidth || 2800) - trimming * 2);
  const usableH = Math.max(200, (group.sheetHeight || 2070) - trimming * 2);

  interface Box {
    w: number;
    h: number;
    canRotate: boolean;
  }
  const boxes: Box[] = [];
  groupParts.forEach((p) => {
    const qty = Math.max(1, Number(p.qty) || 1);
    let w = Number(p.width) || 0;
    let h = Number(p.length) || 0;
    if (w <= 0 || h <= 0) return;
    // If texture is not aligned, orient longer side along sheet width when possible
    if (usableW >= usableH && h > w && (p.canRotate || group.allowRotation || !group.textureAligned)) {
      const tmp = w;
      w = h;
      h = tmp;
    }
    for (let i = 0; i < qty; i++) {
      boxes.push({ w, h, canRotate: Boolean(p.canRotate || group.allowRotation || !group.textureAligned) });
    }
  });

  if (boxes.length === 0) return 0;
  boxes.sort((a, b) => b.w * b.h - a.w * a.h);

  interface Shelf {
    y: number;
    height: number;
    usedX: number;
  }
  const sheetsShelves: Shelf[][] = [];

  for (const box of boxes) {
    let placed = false;
    for (const shelves of sheetsShelves) {
      for (const shelf of shelves) {
        if (box.w <= usableW - shelf.usedX && box.h <= shelf.height) {
          shelf.usedX += box.w + kerf;
          placed = true;
          break;
        }
        if (box.canRotate && box.h <= usableW - shelf.usedX && box.w <= shelf.height) {
          shelf.usedX += box.h + kerf;
          placed = true;
          break;
        }
      }
      if (placed) break;
      const usedY = shelves.reduce((acc, s) => Math.max(acc, s.y + s.height + kerf), 0);
      if (box.w <= usableW && box.h <= usableH - usedY) {
        shelves.push({ y: usedY, height: box.h, usedX: box.w + kerf });
        placed = true;
        break;
      }
      if (box.canRotate && box.h <= usableW && box.w <= usableH - usedY) {
        shelves.push({ y: usedY, height: box.w, usedX: box.h + kerf });
        placed = true;
        break;
      }
    }
    if (!placed) {
      const canFitNormal = box.w <= usableW && box.h <= usableH;
      const canFitRot = box.canRotate && box.h <= usableW && box.w <= usableH;
      const hToUse = !canFitNormal && canFitRot ? box.w : box.h;
      const wToUse = !canFitNormal && canFitRot ? box.h : box.w;
      sheetsShelves.push([{ y: 0, height: hToUse, usedX: wToUse + kerf }]);
    }
  }

  return sheetsShelves.length;
}

export const DetailedCuttingWorkspace: React.FC<DetailedCuttingWorkspaceProps> = ({
  companyName,
  catalogMaterials,
  ldspBrands,
  groups,
  setGroups,
  parts,
  setParts,
  trimming = 10,
  kerf = 4,
  isWidgetMode = false,
  onApplyToCalculator,
  onOpenEmbedModal,
}) => {
  const brandDirectory = useMemo(
    () => buildBrandDirectory(ldspBrands),
    [ldspBrands],
  );
  const allDecors = useMemo(
    () => getAllDecorOptions(catalogMaterials),
    [catalogMaterials],
  );

  // Material Picker Modal State (for Adding or Editing a Material)
  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [draftType, setDraftType] = useState<DetailedMaterialType>("ЛДСП");
  const [draftBrand, setDraftBrand] = useState<string>("Egger");
  const [draftDecor, setDraftDecor] = useState<string>("");
  const [draftThickness, setDraftThickness] = useState<string>("16");
  const [draftSheetWidth, setDraftSheetWidth] = useState<number>(2800);
  const [draftSheetHeight, setDraftSheetHeight] = useState<number>(2070);
  const [draftEdgeThickness, setDraftEdgeThickness] = useState<string>("0.4");
  const [draftAllowRotation, setDraftAllowRotation] = useState<boolean>(false);
  const [decorSearchOpen, setDecorSearchOpen] = useState<boolean>(false);

  // Excel Upload & Material Mapping Modal State
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [excelImportError, setExcelImportError] = useState<string | null>(null);
  const [pendingExcelFileName, setPendingExcelFileName] = useState<string>("");
  const [pendingClusters, setPendingClusters] = useState<ParsedExcelMaterialCluster[] | null>(null);
  const [importReplaceExisting, setImportReplaceExisting] = useState<boolean>(true);
  const [activeClusterDecorIdx, setActiveClusterDecorIdx] = useState<number | null>(null);

  const openAddMaterialModal = () => {
    setEditingGroupId(null);
    const defaultBrand = brandDirectory.find((b) => b.type === "ЛДСП") || brandDirectory[0];
    setDraftType("ЛДСП");
    setDraftBrand(defaultBrand?.brand || "Egger");
    setDraftDecor("");
    setDraftThickness("16");
    setDraftSheetWidth(defaultBrand?.sheetWidth || 2800);
    setDraftSheetHeight(defaultBrand?.sheetHeight || 2070);
    setDraftEdgeThickness("0.4");
    setDraftAllowRotation(false);
    setDecorSearchOpen(false);
    setIsMaterialModalOpen(true);
  };

  const openEditMaterialModal = (group: DetailedCuttingMaterialGroup) => {
    setEditingGroupId(group.id);
    setDraftType(group.type);
    setDraftBrand(group.brand);
    setDraftDecor(group.decor);
    setDraftThickness(String(group.thickness));
    setDraftSheetWidth(group.sheetWidth);
    setDraftSheetHeight(group.sheetHeight);
    setDraftEdgeThickness(group.edgeThickness || "0.4");
    setDraftAllowRotation(group.allowRotation);
    setDecorSearchOpen(false);
    setIsMaterialModalOpen(true);
  };

  const handleSelectMaterialTypeInDraft = (nextType: DetailedMaterialType) => {
    setDraftType(nextType);
    const matchingBrand =
      brandDirectory.find((b) => b.type === nextType) ||
      brandDirectory[0];
    if (matchingBrand) {
      setDraftBrand(matchingBrand.brand);
      setDraftSheetWidth(matchingBrand.sheetWidth);
      setDraftSheetHeight(matchingBrand.sheetHeight);
    }
    if (nextType === "ХДФ" || nextType === "ДВП") {
      setDraftThickness("3");
      setDraftEdgeThickness("");
      setDraftAllowRotation(true);
    } else if (nextType === "Фасад") {
      setDraftThickness("18");
      setDraftEdgeThickness("1.0");
      setDraftAllowRotation(false);
    } else {
      setDraftThickness("16");
      setDraftEdgeThickness("0.4");
      setDraftAllowRotation(false);
    }
  };

  const handleSelectBrandInDraft = (brandName: string) => {
    setDraftBrand(brandName);
    const entry = brandDirectory.find(
      (b) => b.brand.toLowerCase() === brandName.toLowerCase() && b.type === draftType,
    ) || brandDirectory.find((b) => b.brand.toLowerCase() === brandName.toLowerCase());
    if (entry) {
      setDraftSheetWidth(entry.sheetWidth);
      setDraftSheetHeight(entry.sheetHeight);
    }
  };

  const handleSaveMaterialModal = () => {
    const parsedThick = parseFloat(String(draftThickness).replace(",", ".")) || 16;
    const cleanDecor = draftDecor.trim() || "Без декора";
    const isThinSheet = draftType === "ХДФ" || draftType === "ДВП";

    if (editingGroupId) {
      setGroups((prev) =>
        prev.map((g) =>
          g.id === editingGroupId
            ? {
                ...g,
                type: draftType,
                brand: draftBrand || "Стандарт",
                decor: cleanDecor,
                thickness: parsedThick,
                sheetWidth: draftSheetWidth || 2800,
                sheetHeight: draftSheetHeight || 2070,
                edgeThickness: isThinSheet ? "" : draftEdgeThickness || "0.4",
                edgeDecor: cleanDecor,
                allowRotation: draftAllowRotation,
              }
            : g,
        ),
      );
    } else {
      const newMatId = `mat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const newGroup: DetailedCuttingMaterialGroup = {
        id: newMatId,
        type: draftType,
        brand: draftBrand || "Стандарт",
        decor: cleanDecor,
        thickness: parsedThick,
        sheetWidth: draftSheetWidth || 2800,
        sheetHeight: draftSheetHeight || 2070,
        edgeThickness: isThinSheet ? "" : draftEdgeThickness || "0.4",
        edgeDecor: cleanDecor,
        allowRotation: draftAllowRotation,
      };
      setGroups((prev) => [...prev, newGroup]);
      // Automatically create first empty editable part row for instant data entry
      setParts((prev) => [
        ...prev,
        {
          id: `part_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          materialId: newMatId,
          name: "Деталь 1",
          length: 720,
          width: 560,
          qty: 1,
          edgeTop: false,
          edgeBottom: false,
          edgeLeft: false,
          edgeRight: false,
          canRotate: isThinSheet || draftAllowRotation,
        },
      ]);
    }
    setIsMaterialModalOpen(false);
  };

  const addPartToGroup = (group: DetailedCuttingMaterialGroup, copyFrom?: DetailedCuttingPartRow) => {
    const groupCount = parts.filter((p) => p.materialId === group.id).length;
    const nextRow: DetailedCuttingPartRow = copyFrom
      ? {
          ...copyFrom,
          id: `part_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          name: `${copyFrom.name} (копия)`,
        }
      : {
          id: `part_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          materialId: group.id,
          name: `Деталь ${groupCount + 1}`,
          length: 700,
          width: 500,
          qty: 1,
          edgeTop: false,
          edgeBottom: false,
          edgeLeft: false,
          edgeRight: false,
          canRotate: group.type === "ХДФ" || group.type === "ДВП" || group.allowRotation,
        };
    setParts((prev) => [...prev, nextRow]);
  };

  const updatePartField = <K extends keyof DetailedCuttingPartRow>(
    partId: string,
    field: K,
    value: DetailedCuttingPartRow[K],
  ) => {
    setParts((prev) =>
      prev.map((p) => (p.id === partId ? { ...p, [field]: value } : p)),
    );
  };

  const toggleAllEdgesForPart = (part: DetailedCuttingPartRow) => {
    const allOn = part.edgeTop && part.edgeBottom && part.edgeLeft && part.edgeRight;
    setParts((prev) =>
      prev.map((p) =>
        p.id === part.id
          ? {
              ...p,
              edgeTop: !allOn,
              edgeBottom: !allOn,
              edgeLeft: !allOn,
              edgeRight: !allOn,
            }
          : p,
      ),
    );
  };

  const deletePartRow = (partId: string) => {
    setParts((prev) => prev.filter((p) => p.id !== partId));
  };

  const deleteMaterialGroup = (groupId: string) => {
    setGroups((prev) => prev.filter((g) => g.id !== groupId));
    setParts((prev) => prev.filter((p) => p.materialId !== groupId));
  };

  const handleUploadExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setExcelImportError(null);
    try {
      const parsed = await parseDetailedCuttingExcelFile(file, {
        catalogMaterials,
        ldspBrands,
      });
      if (!parsed.clusters || parsed.clusters.length === 0) {
        setExcelImportError(
          "Не удалось найти детали с размерами в загруженном файле. Проверьте столбцы «Длина (мм)» и «Ширина (мм)» или скачайте наш шаблон Excel.",
        );
        return;
      }
      setPendingExcelFileName(file.name);
      setPendingClusters(parsed.clusters);
      setActiveClusterDecorIdx(null);
      setImportReplaceExisting(groups.length === 0 || parts.length === 0);
    } catch (err: any) {
      setExcelImportError(err?.message || "Ошибка чтения файла Excel");
    }
  };

  const updatePendingCluster = (
    idx: number,
    patch: Partial<ParsedExcelMaterialCluster>,
  ) => {
    setPendingClusters((prev) => {
      if (!prev) return prev;
      return prev.map((c, i) => (i === idx ? { ...c, ...patch } : c));
    });
  };

  const handleConfirmExcelMapping = () => {
    if (!pendingClusters) return;
    const newGroups: DetailedCuttingMaterialGroup[] = [];
    const newParts: DetailedCuttingPartRow[] = [];

    pendingClusters.forEach((cl, idx) => {
      const matId = `mat_imp_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
      const isThin = cl.matchedType === "ХДФ" || cl.matchedType === "ДВП";
      const decorName = cl.matchedDecor.trim() || cl.rawDecor || cl.rawMaterial || "Без декора";
      newGroups.push({
        id: matId,
        type: cl.matchedType,
        brand: cl.matchedBrand || "Стандарт",
        decor: decorName,
        thickness: cl.matchedThickness || (isThin ? 3 : 16),
        sheetWidth: cl.matchedSheetWidth || 2800,
        sheetHeight: cl.matchedSheetHeight || 2070,
        edgeThickness: isThin ? "" : cl.matchedEdgeThickness || "0.4",
        edgeDecor: decorName,
        allowRotation: isThin,
        rawMaterialLabel: cl.displayRawLabel,
      });

      cl.parts.forEach((p, pIdx) => {
        newParts.push({
          id: `part_imp_${Date.now()}_${idx}_${pIdx}_${Math.random().toString(36).slice(2, 5)}`,
          materialId: matId,
          name: p.name,
          length: p.length,
          width: p.width,
          qty: p.qty,
          edgeTop: p.edgeTop,
          edgeBottom: p.edgeBottom,
          edgeLeft: p.edgeLeft,
          edgeRight: p.edgeRight,
          edgeThicknessOverride: p.edgeThicknessOverride,
          canRotate: p.canRotate || isThin,
        });
      });
    });

    if (importReplaceExisting) {
      setGroups(newGroups);
      setParts(newParts);
    } else {
      setGroups((prev) => [...prev, ...newGroups]);
      setParts((prev) => [...prev, ...newParts]);
    }
    setPendingClusters(null);
    setPendingExcelFileName("");
  };

  // Compute live statistics per group & totals
  const summaryStats = useMemo(() => {
    let totalParts = 0;
    let totalAreaM2 = 0;
    let totalEdgeMeters = 0;
    let estimatedSheets = 0;

    const perGroup: Record<
      string,
      { partsCount: number; areaM2: number; edgeMeters: number; sheetsCount: number }
    > = {};

    groups.forEach((g) => {
      const gp = parts.filter((p) => p.materialId === g.id && p.length > 0 && p.width > 0);
      let gParts = 0;
      let gArea = 0;
      let gEdge = 0;
      gp.forEach((p) => {
        const q = Math.max(1, Number(p.qty) || 1);
        gParts += q;
        gArea += ((p.length * p.width) / 1000000) * q;
        if (g.type !== "ХДФ" && g.type !== "ДВП") {
          const singleEdgeMm =
            (p.edgeTop ? p.width : 0) +
            (p.edgeBottom ? p.width : 0) +
            (p.edgeLeft ? p.length : 0) +
            (p.edgeRight ? p.length : 0);
          gEdge += (singleEdgeMm / 1000) * q;
        }
      });
      const sheetsCount = estimateSheetCountForGroup(g, gp, trimming, kerf);
      perGroup[g.id] = {
        partsCount: gParts,
        areaM2: gArea,
        edgeMeters: gEdge,
        sheetsCount,
      };
      totalParts += gParts;
      totalAreaM2 += gArea;
      totalEdgeMeters += gEdge;
      estimatedSheets += sheetsCount;
    });

    return { totalParts, totalAreaM2, totalEdgeMeters, estimatedSheets, perGroup };
  }, [groups, parts, trimming, kerf]);

  // Filtered decors for Material Picker Modal
  const draftFilteredDecors = useMemo(() => {
    const q = draftDecor.trim().toLowerCase();
    const list = allDecors.filter((d) => {
      if (draftBrand && draftBrand !== "Стандарт" && !draftBrand.toLowerCase().includes("стандарт")) {
        const bNorm = draftBrand.toLowerCase();
        const dbNorm = d.brand.toLowerCase();
        if (!dbNorm.includes(bNorm) && !bNorm.includes(dbNorm)) {
          // still include if user searches explicitly by code/name
          if (!q) return false;
        }
      }
      if (!q) return true;
      return d.name.toLowerCase().includes(q) || d.brand.toLowerCase().includes(q);
    });
    return list.slice(0, 60);
  }, [allDecors, draftBrand, draftDecor]);

  const brandsForDraftType = useMemo(() => {
    const filtered = brandDirectory.filter((b) => {
      if (draftType === "ДВП" || draftType === "ХДФ") return b.type === "ХДФ" || b.type === "ДВП";
      if (draftType === "Фасад") return b.type === "МДФ" || b.type === "ЛДСП" || b.type === "Фасад";
      return b.type === draftType;
    });
    return filtered.length > 0 ? filtered : brandDirectory;
  }, [brandDirectory, draftType]);

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-extrabold text-gray-900">
                  Подетальный расчёт распила
                </h3>
                <p className="text-xs text-gray-500">
                  Добавьте материал из базы и внесите размеры деталей вручную или загрузите заполненный шаблон Excel
                </p>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openAddMaterialModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить материал</span>
            </button>

            <button
              type="button"
              onClick={() =>
                downloadDetailedCuttingTemplate({
                  companyName,
                  catalogMaterials,
                  ldspBrands,
                  fileName: "шаблон_подетального_раскроя.xlsx",
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-gray-50 text-gray-700 border border-gray-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              title="Скачать пустой шаблон Excel с примером заполнения и справочником декоров"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              <span>Скачать шаблон</span>
            </button>

            {parts.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  downloadDetailedCuttingTemplate({
                    companyName,
                    catalogMaterials,
                    ldspBrands,
                    groups,
                    parts,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
                title="Выгрузить текущую таблицу деталей в Excel"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Экспорт Excel</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Загрузить Excel</span>
            </button>
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleUploadExcelFile}
              className="hidden"
            />

            {!isWidgetMode && onOpenEmbedModal && (
              <button
                type="button"
                onClick={onOpenEmbedModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
              >
                <Code2 className="w-4 h-4" />
                <span>Встроить в сайт</span>
              </button>
            )}
          </div>
        </div>

        {excelImportError && (
          <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
              <span>{excelImportError}</span>
            </div>
            <button
              type="button"
              onClick={() => setExcelImportError(null)}
              className="p-1 hover:bg-red-100 rounded-lg cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Empty State */}
      {groups.length === 0 ? (
        <div className="bg-white border-2 border-dashed border-gray-200 rounded-2xl p-8 sm:p-10 text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <Layers className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h4 className="text-base font-extrabold text-gray-900">
              Список материалов и деталей пуст
            </h4>
            <p className="text-xs text-gray-500 leading-relaxed">
              Нажмите «Добавить материал», чтобы выбрать ЛДСП, МДФ или ХДФ из базы и ввести детали в таблицу, или распакуйте уже заполненный Excel-шаблон.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={openAddMaterialModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Добавить первый материал</span>
            </button>
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Распаковать Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                downloadDetailedCuttingTemplate({
                  companyName,
                  catalogMaterials,
                  ldspBrands,
                  fileName: "шаблон_подетального_раскроя.xlsx",
                })
              }
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-gray-50 hover:bg-gray-100 text-gray-700 border border-gray-200 rounded-xl text-xs font-bold transition-all cursor-pointer"
            >
              <Download className="w-4 h-4 text-emerald-600" />
              <span>Скачать шаблон Excel</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {groups.map((group) => {
            const groupParts = parts.filter((p) => p.materialId === group.id);
            const st = summaryStats.perGroup[group.id] || {
              partsCount: 0,
              areaM2: 0,
              edgeMeters: 0,
              sheetsCount: 0,
            };
            const isThinSheet = group.type === "ХДФ" || group.type === "ДВП";

            return (
              <div
                key={group.id}
                className="bg-white border border-gray-200 rounded-2xl overflow-hidden shadow-xs"
              >
                {/* Material Card Header */}
                <div className="px-4 py-3.5 bg-gray-50/80 border-b border-gray-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span
                      className={
                        group.type === "ХДФ" || group.type === "ДВП"
                          ? "px-2.5 py-1 rounded-lg text-[11px] font-black bg-amber-100 text-amber-900"
                          : group.type === "МДФ" || group.type === "Фасад"
                            ? "px-2.5 py-1 rounded-lg text-[11px] font-black bg-purple-100 text-purple-900"
                            : "px-2.5 py-1 rounded-lg text-[11px] font-black bg-blue-100 text-blue-900"
                      }
                    >
                      {group.type} {group.thickness} мм
                    </span>
                    <div>
                      <div className="text-sm font-extrabold text-gray-900 flex flex-wrap items-center gap-1.5">
                        <span>{group.brand}</span>
                        <span className="text-gray-300">•</span>
                        <span className="text-blue-700">{group.decor}</span>
                      </div>
                      <div className="text-[11px] text-gray-500 flex flex-wrap items-center gap-2 mt-0.5">
                        <span>
                          Лист: {group.sheetWidth}×{group.sheetHeight} мм
                        </span>
                        {!isThinSheet && (
                          <>
                            <span>•</span>
                            <span>Кромка по умолч.: {group.edgeThickness || "0.4"} мм</span>
                          </>
                        )}
                        <span>•</span>
                        <span className="font-semibold text-gray-700">
                          {st.partsCount} дет. ({st.areaM2.toFixed(2)} м²), ~{st.sheetsCount} л.
                          {!isThinSheet && st.edgeMeters > 0 ? `, кромка: ${st.edgeMeters.toFixed(1)} м` : ""}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEditMaterialModal(group)}
                      className="px-3 py-1.5 bg-white hover:bg-gray-100 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 transition-colors cursor-pointer"
                    >
                      Изменить материал
                    </button>
                    <button
                      type="button"
                      onClick={() => addPartToGroup(group)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Деталь</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMaterialGroup(group.id)}
                      className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                      title="Удалить материал и его детали"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Parts Table */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 font-bold uppercase tracking-wider text-[10px]">
                      <tr>
                        <th className="py-2.5 px-3 w-10 text-center">№</th>
                        <th className="py-2.5 px-3 min-w-[160px]">Наименование детали</th>
                        <th className="py-2.5 px-2 w-28 text-center">Длина (мм)</th>
                        <th className="py-2.5 px-2 w-28 text-center">Ширина (мм)</th>
                        <th className="py-2.5 px-2 w-24 text-center">Кол-во</th>
                        {!isThinSheet && (
                          <th className="py-2.5 px-3 min-w-[240px]">
                            Кромка (L1/L2 по длине, W1/W2 по ширине)
                          </th>
                        )}
                        <th className="py-2.5 px-2 w-24 text-center">Вращать</th>
                        <th className="py-2.5 px-3 w-20 text-right">Действия</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {groupParts.length === 0 ? (
                        <tr>
                          <td colSpan={isThinSheet ? 7 : 8} className="py-6 text-center text-gray-400">
                            Детали ещё не добавлены.{" "}
                            <button
                              type="button"
                              onClick={() => addPartToGroup(group)}
                              className="text-emerald-600 font-bold hover:underline cursor-pointer"
                            >
                              + Добавить первую деталь
                            </button>
                          </td>
                        </tr>
                      ) : (
                        groupParts.map((part, pIdx) => {
                          const allEdgesOn =
                            part.edgeTop && part.edgeBottom && part.edgeLeft && part.edgeRight;
                          return (
                            <tr key={part.id} className="hover:bg-gray-50/70">
                              <td className="py-2 px-3 text-center text-gray-400 font-bold">
                                {pIdx + 1}
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={part.name}
                                  onChange={(e) => updatePartField(part.id, "name", e.target.value)}
                                  placeholder="Например: Боковина"
                                  className="w-full px-2.5 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-semibold text-gray-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="number"
                                  min={1}
                                  value={part.length || ""}
                                  onChange={(e) =>
                                    updatePartField(
                                      part.id,
                                      "length",
                                      Math.max(0, parseFloat(e.target.value) || 0),
                                    )
                                  }
                                  className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold text-center text-gray-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="number"
                                  min={1}
                                  value={part.width || ""}
                                  onChange={(e) =>
                                    updatePartField(
                                      part.id,
                                      "width",
                                      Math.max(0, parseFloat(e.target.value) || 0),
                                    )
                                  }
                                  className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold text-center text-gray-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                                />
                              </td>
                              <td className="py-2 px-2">
                                <input
                                  type="number"
                                  min={1}
                                  value={part.qty || ""}
                                  onChange={(e) =>
                                    updatePartField(
                                      part.id,
                                      "qty",
                                      Math.max(1, parseInt(e.target.value, 10) || 1),
                                    )
                                  }
                                  className="w-full px-2 py-1.5 bg-white border border-gray-200 rounded-lg text-xs font-bold text-center text-gray-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                                />
                              </td>
                              {!isThinSheet && (
                                <td className="py-2 px-3">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    {(
                                      [
                                        { key: "edgeLeft", label: "L1", title: `L1 — длина 1 (${part.length} мм)` },
                                        { key: "edgeRight", label: "L2", title: `L2 — длина 2 (${part.length} мм)` },
                                        { key: "edgeTop", label: "W1", title: `W1 — ширина 1 (${part.width} мм)` },
                                        { key: "edgeBottom", label: "W2", title: `W2 — ширина 2 (${part.width} мм)` },
                                      ] as const
                                    ).map((side) => {
                                      const active = part[side.key];
                                      return (
                                        <button
                                          key={side.key}
                                          type="button"
                                          title={side.title}
                                          onClick={() => updatePartField(part.id, side.key, !active)}
                                          className={
                                            active
                                              ? "w-7 h-7 rounded-lg text-[11px] font-black bg-emerald-600 text-white border border-emerald-600 shadow-xs transition-all cursor-pointer"
                                              : "w-7 h-7 rounded-lg text-[11px] font-bold bg-white text-gray-500 border border-gray-200 hover:border-emerald-400 hover:text-emerald-700 transition-all cursor-pointer"
                                          }
                                        >
                                          {side.label}
                                        </button>
                                      );
                                    })}
                                    <button
                                      type="button"
                                      onClick={() => toggleAllEdgesForPart(part)}
                                      className={
                                        allEdgesOn
                                          ? "px-2 h-7 rounded-lg text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 cursor-pointer"
                                          : "px-2 h-7 rounded-lg text-[10px] font-bold bg-gray-100 text-gray-600 hover:bg-gray-200 cursor-pointer"
                                      }
                                      title={allEdgesOn ? "Снять всю кромку" : "Кромить в круг (4 стороны)"}
                                    >
                                      {allEdgesOn ? "Сброс" : "Круг"}
                                    </button>
                                    <select
                                      value={part.edgeThicknessOverride || ""}
                                      onChange={(e) =>
                                        updatePartField(
                                          part.id,
                                          "edgeThicknessOverride",
                                          e.target.value || undefined,
                                        )
                                      }
                                      className="h-7 px-1.5 rounded-lg border border-gray-200 bg-white text-[11px] font-semibold text-gray-700 outline-none"
                                      title="Толщина кромки детали"
                                    >
                                      <option value="">{group.edgeThickness || "0.4"}</option>
                                      {EDGE_THICKNESS_OPTIONS.map((t) => (
                                        <option key={t} value={t}>
                                          {t} мм
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                </td>
                              )}
                              <td className="py-2 px-2 text-center">
                                <button
                                  type="button"
                                  onClick={() =>
                                    updatePartField(part.id, "canRotate", !part.canRotate)
                                  }
                                  className={
                                    part.canRotate
                                      ? "inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold cursor-pointer"
                                      : "inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-gray-50 text-gray-400 border border-gray-200 text-[11px] font-semibold hover:text-gray-600 cursor-pointer"
                                  }
                                  title="Разрешить поворот детали на листе"
                                >
                                  <RotateCw className="w-3 h-3" />
                                  <span>{part.canRotate ? "Да" : "Нет"}</span>
                                </button>
                              </td>
                              <td className="py-2 px-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => addPartToGroup(group, part)}
                                    className="p-1.5 text-gray-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                                    title="Дублировать строку"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deletePartRow(part.id)}
                                    className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                    title="Удалить строку"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}

          {/* Summary & Apply Footer */}
          <div className="bg-gradient-to-r from-emerald-50 via-white to-blue-50 border border-emerald-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <div>
                <span className="text-gray-500 block text-[11px]">Всего деталей</span>
                <span className="text-base font-black text-gray-900">
                  {summaryStats.totalParts} шт.
                </span>
              </div>
              <div className="w-px h-8 bg-gray-200" />
              <div>
                <span className="text-gray-500 block text-[11px]">Чистая площадь</span>
                <span className="text-base font-black text-gray-900">
                  {summaryStats.totalAreaM2.toFixed(2)} м²
                </span>
              </div>
              <div className="w-px h-8 bg-gray-200" />
              <div>
                <span className="text-gray-500 block text-[11px]">Ориентир. листов</span>
                <span className="text-base font-black text-emerald-700">
                  {summaryStats.estimatedSheets} л.
                </span>
              </div>
              <div className="w-px h-8 bg-gray-200" />
              <div>
                <span className="text-gray-500 block text-[11px]">Кромка</span>
                <span className="text-base font-black text-blue-700">
                  {summaryStats.totalEdgeMeters.toFixed(1)} м.п.
                </span>
              </div>
            </div>

            {!isWidgetMode && onApplyToCalculator && (
              <button
                type="button"
                disabled={summaryStats.totalParts === 0}
                onClick={() => onApplyToCalculator(groups, parts)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Рассчитать карты раскроя и смету →</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Modal 1: Add / Edit Material */}
      {isMaterialModalOpen && (
        <div
          className="fixed inset-0 z-[150] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsMaterialModalOpen(false)}
        >
          <div
            className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-lg p-5 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div>
                <h4 className="text-base font-extrabold text-gray-900">
                  {editingGroupId ? "Настройка материала" : "Выбор материала из базы"}
                </h4>
                <p className="text-xs text-gray-500 mt-0.5">
                  Выберите тип плиты, бренд, декор и толщину
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsMaterialModalOpen(false)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Type Tabs */}
              <div>
                <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1.5">
                  Тип материала
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {MATERIAL_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleSelectMaterialTypeInDraft(t)}
                      className={
                        draftType === t
                          ? "px-3 py-1.5 rounded-xl text-xs font-bold bg-blue-600 text-white shadow-xs cursor-pointer"
                          : "px-3 py-1.5 rounded-xl text-xs font-bold bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer"
                      }
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              {/* Brand & Sheet Size */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1.5">
                    Бренд / Формат
                  </label>
                  <select
                    value={draftBrand}
                    onChange={(e) => handleSelectBrandInDraft(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {brandsForDraftType.map((b: BrandDirectoryEntry) => (
                      <option key={`${b.type}-${b.brand}`} value={b.brand}>
                        {b.brand} ({b.sheetWidth}×{b.sheetHeight})
                      </option>
                    ))}
                    <option value="Стандарт">Другой / Стандарт</option>
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1.5">
                      Лист длина
                    </label>
                    <input
                      type="number"
                      value={draftSheetWidth}
                      onChange={(e) => setDraftSheetWidth(parseInt(e.target.value, 10) || 2800)}
                      className="w-full px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1.5">
                      Лист ширина
                    </label>
                    <input
                      type="number"
                      value={draftSheetHeight}
                      onChange={(e) => setDraftSheetHeight(parseInt(e.target.value, 10) || 2070)}
                      className="w-full px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              </div>

              {/* Decor Searchable Combobox */}
              <div className="relative">
                <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1.5">
                  Декор / Цвет из базы
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={draftDecor}
                    onFocus={() => setDecorSearchOpen(true)}
                    onChange={(e) => {
                      setDraftDecor(e.target.value);
                      setDecorSearchOpen(true);
                    }}
                    placeholder="Начните вводить, например: W1100 или Белый..."
                    className="w-full pl-9 pr-9 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setDecorSearchOpen((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    <ChevronDown className="w-4 h-4" />
                  </button>
                </div>

                {decorSearchOpen && (
                  <div className="mt-1.5 max-h-48 overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-lg divide-y divide-gray-100 p-1">
                    {draftFilteredDecors.length === 0 ? (
                      <div className="p-3 text-center text-xs text-gray-400">
                        Совпадений в базе нет — будет использован введённый вами декор «{draftDecor}»
                      </div>
                    ) : (
                      draftFilteredDecors.map((d) => (
                        <button
                          key={`${d.brand}|${d.name}`}
                          type="button"
                          onClick={() => {
                            setDraftDecor(d.name);
                            handleSelectBrandInDraft(d.brand);
                            setDecorSearchOpen(false);
                          }}
                          className="w-full px-3 py-2 text-left rounded-lg hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <span className="text-xs font-semibold text-gray-800 truncate">
                            {d.name}
                          </span>
                          <span className="text-[10px] font-bold text-gray-400 shrink-0">
                            {d.brand}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Thickness & Edge */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1.5">
                    Толщина (мм)
                  </label>
                  <div className="flex flex-wrap items-center gap-1.5 mb-2">
                    {(draftType === "ХДФ" || draftType === "ДВП" ? ["3", "4"] : ["10", "16", "18", "22", "25"]).map(
                      (th) => (
                        <button
                          key={th}
                          type="button"
                          onClick={() => setDraftThickness(th)}
                          className={
                            draftThickness === th
                              ? "px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-600 text-white cursor-pointer"
                              : "px-2.5 py-1 rounded-lg text-xs font-bold bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer"
                          }
                        >
                          {th}
                        </button>
                      ),
                    )}
                  </div>
                  <input
                    type="number"
                    step={0.1}
                    value={draftThickness}
                    onChange={(e) => setDraftThickness(e.target.value)}
                    className="w-full px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {draftType !== "ХДФ" && draftType !== "ДВП" && (
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 uppercase mb-1.5">
                      Кромка по умолчанию
                    </label>
                    <select
                      value={draftEdgeThickness}
                      onChange={(e) => setDraftEdgeThickness(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {EDGE_THICKNESS_OPTIONS.map((t) => (
                        <option key={t} value={t}>
                          {t} мм
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={draftAllowRotation}
                  onChange={(e) => setDraftAllowRotation(e.target.checked)}
                  className="w-4 h-4 rounded border-gray-300 text-blue-600"
                />
                <span className="text-xs font-semibold text-gray-700">
                  Разрешить вращение деталей по умолчанию (без учета направления текстуры)
                </span>
              </label>
            </div>

            <div className="pt-3 border-t border-gray-100 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsMaterialModalOpen(false)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleSaveMaterialModal}
                className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
              >
                {editingGroupId ? "Сохранить материал" : "+ Добавить в таблицу"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Excel Unpack Material Confirmation & Mapping */}
      {pendingClusters && (
        <div
          className="fixed inset-0 z-[160] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPendingClusters(null)}
        >
          <div
            className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-gray-200 bg-gray-50/70 flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="w-5 h-5 text-blue-600" />
                  <h4 className="text-base font-extrabold text-gray-900">
                    Проверка и сопоставление материалов из файла
                  </h4>
                </div>
                <p className="text-xs text-gray-600 mt-1">
                  Файл: <strong>{pendingExcelFileName}</strong>. Клиенты в Excel могут писать материалы в свободной форме — проверьте, к каким материалам базы привязать каждую группу перед заполнением таблицы.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingClusters(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-xl cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {pendingClusters.map((cl, idx) => {
                const totalQ = cl.parts.reduce((acc, p) => acc + p.qty, 0);
                const needsAttention = cl.matchConfidence !== "exact";
                const decorMatches = allDecors
                  .filter((d) => {
                    const q = cl.matchedDecor.trim().toLowerCase();
                    if (!q) return true;
                    return d.name.toLowerCase().includes(q) || d.brand.toLowerCase().includes(q);
                  })
                  .slice(0, 40);

                return (
                  <div
                    key={cl.clusterId}
                    className={
                      needsAttention
                        ? "p-4 rounded-2xl border border-amber-300 bg-amber-50/40 space-y-3"
                        : "p-4 rounded-2xl border border-emerald-200 bg-emerald-50/30 space-y-3"
                    }
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {needsAttention ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-amber-100 text-amber-900">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Уточните материал
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-100 text-emerald-800">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Совпадение найдено
                          </span>
                        )}
                        <span className="text-xs font-bold text-gray-800">
                          В файле: «{cl.displayRawLabel}»
                        </span>
                      </div>
                      <span className="text-xs font-bold text-gray-500">
                        Позиций: {cl.parts.length} ({totalQ} дет.)
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          Тип плиты
                        </label>
                        <select
                          value={cl.matchedType}
                          onChange={(e) => {
                            const nextT = e.target.value as DetailedMaterialType;
                            const isThin = nextT === "ХДФ" || nextT === "ДВП";
                            updatePendingCluster(idx, {
                              matchedType: nextT,
                              matchedEdgeThickness: isThin ? "" : cl.matchedEdgeThickness || "0.4",
                              matchedThickness: isThin && cl.matchedThickness > 6 ? 3 : cl.matchedThickness,
                            });
                          }}
                          className="w-full px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          {MATERIAL_TYPES.map((t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-3">
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          Бренд / Лист
                        </label>
                        <select
                          value={cl.matchedBrand}
                          onChange={(e) => {
                            const bn = e.target.value;
                            const entry = brandDirectory.find(
                              (b) => b.brand.toLowerCase() === bn.toLowerCase(),
                            );
                            updatePendingCluster(idx, {
                              matchedBrand: bn,
                              matchedSheetWidth: entry?.sheetWidth || cl.matchedSheetWidth,
                              matchedSheetHeight: entry?.sheetHeight || cl.matchedSheetHeight,
                            });
                          }}
                          className="w-full px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                        >
                          {brandDirectory.map((b) => (
                            <option key={`${b.type}-${b.brand}`} value={b.brand}>
                              {b.brand} ({b.sheetWidth}×{b.sheetHeight})
                            </option>
                          ))}
                          <option value="Стандарт">Другой / Стандарт</option>
                        </select>
                      </div>

                      <div className="md:col-span-4 relative">
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          Декор из базы (или свой)
                        </label>
                        <input
                          type="text"
                          value={cl.matchedDecor}
                          onFocus={() => setActiveClusterDecorIdx(idx)}
                          onChange={(e) => {
                            updatePendingCluster(idx, { matchedDecor: e.target.value });
                            setActiveClusterDecorIdx(idx);
                          }}
                          placeholder="Поиск декора..."
                          className="w-full px-3 py-2 bg-white border border-gray-200 rounded-xl text-xs font-semibold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                        />
                        {activeClusterDecorIdx === idx && decorMatches.length > 0 && (
                          <div className="absolute left-0 right-0 top-full mt-1 z-30 max-h-40 overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-xl divide-y divide-gray-100 p-1">
                            {decorMatches.map((d) => (
                              <button
                                key={`${d.brand}|${d.name}`}
                                type="button"
                                onClick={() => {
                                  const entry = brandDirectory.find(
                                    (b) => b.brand.toLowerCase() === d.brand.toLowerCase(),
                                  );
                                  updatePendingCluster(idx, {
                                    matchedDecor: d.name,
                                    matchedBrand: d.brand,
                                    matchedSheetWidth: entry?.sheetWidth || cl.matchedSheetWidth,
                                    matchedSheetHeight: entry?.sheetHeight || cl.matchedSheetHeight,
                                  });
                                  setActiveClusterDecorIdx(null);
                                }}
                                className="w-full px-2.5 py-1.5 text-left hover:bg-blue-50 rounded-lg flex items-center justify-between gap-2 cursor-pointer"
                              >
                                <span className="text-xs font-semibold text-gray-800 truncate">
                                  {d.name}
                                </span>
                                <span className="text-[10px] text-gray-400 shrink-0">
                                  {d.brand}
                                </span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="md:col-span-1">
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          Толщ.
                        </label>
                        <input
                          type="number"
                          step={0.1}
                          value={cl.matchedThickness}
                          onChange={(e) =>
                            updatePendingCluster(idx, {
                              matchedThickness: parseFloat(e.target.value) || 16,
                            })
                          }
                          className="w-full px-2 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-center text-gray-900 outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div className="md:col-span-2">
                        <label className="block text-[10px] font-bold text-gray-500 uppercase mb-1">
                          Кромка (мм)
                        </label>
                        <select
                          disabled={cl.matchedType === "ХДФ" || cl.matchedType === "ДВП"}
                          value={cl.matchedEdgeThickness}
                          onChange={(e) =>
                            updatePendingCluster(idx, { matchedEdgeThickness: e.target.value })
                          }
                          className="w-full px-2.5 py-2 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-900 outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-gray-100"
                        >
                          <option value="">Нет</option>
                          {EDGE_THICKNESS_OPTIONS.map((t) => (
                            <option key={t} value={t}>
                              {t} мм
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}

              {groups.length > 0 && (
                <label className="flex items-center gap-2 pt-1 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={importReplaceExisting}
                    onChange={(e) => setImportReplaceExisting(e.target.checked)}
                    className="w-4 h-4 rounded border-gray-300 text-blue-600"
                  />
                  <span className="text-xs font-semibold text-gray-700">
                    Заменить текущую таблицу деталей (если снять галочку — добавится к существующим)
                  </span>
                </label>
              )}
            </div>

            <div className="px-5 py-4 border-t border-gray-200 bg-gray-50/70 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingClusters(null)}
                className="px-4 py-2 bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmExcelMapping}
                className="inline-flex items-center gap-1.5 px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-sm cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Заполнить таблицу ({pendingClusters.reduce((a, c) => a + c.parts.reduce((x, p) => x + p.qty, 0), 0)} дет.)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
