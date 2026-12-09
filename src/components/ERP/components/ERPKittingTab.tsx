import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Box,
  Plus,
  Minus,
  Trash2,
  Printer,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Check,
  Tag,
  FileText,
  Upload,
  Search,
  AlertCircle,
  CheckSquare,
  MapPin,
  Zap,
  RefreshCw,
  ArrowRightLeft,
  X,
  MoreHorizontal,
  Scissors,
  SlidersHorizontal,
  Edit3,
  PackagePlus,
  Warehouse,
  RotateCcw,
  Eye
} from 'lucide-react';
import {
  ProductionOrder,
  OrderPackage,
  ERPCompanySettings,
  ERPEmployee,
  ProductionStageId,
  OrderHardwareItem,
  OrderPackageHardwareItem
} from '../types';
import { PackageLabelPrintModal } from './PackageLabelPrintModal';
import { OrderMismatchConfirmModal } from './OrderMismatchConfirmModal';
import { parseHardwareFile } from '../utils/kittingParser';
import { processQRCommand, normalizeBarcodeScan, convertRuCharToEn } from '../utils';
import { printPackageLabelDirect } from '../utils/packageLabelPrinter';
import { checkFileMatchesOrder, FileOrderCheckResult } from '../utils/fileOrderValidator';

interface WarehouseOptionItem {
  id: string;
  sku?: string;
  name: string;
  category?: string;
  unit?: string;
  quantity: number;
  reservedQty?: number;
  availableQty?: number;
  storageCell?: string;
  notes?: string;
  source: 'warehouse' | 'catalog_settings' | 'catalog_products';
}

interface ERPKittingTabProps {
  order: ProductionOrder;
  companyId?: string;
  catalogProducts?: any[];
  settings?: ERPCompanySettings;
  currentUser?: ERPEmployee | null;
  onUpdateOrder: (updatedOrder: ProductionOrder) => void;
  onUpdateOrderStatus: (orderId: string, nextStage: ProductionStageId) => void;
  onCompleteKitting?: () => void;
}

const isLinearCuttableItem = (item: OrderHardwareItem): boolean => {
  const txt = `${item.name || ''} ${item.category || ''} ${item.unit || ''}`.toLowerCase();
  if (/(столешниц|стенов|фартук|цокол|плинтус|профил|gola|штанга|труб|шина|карниз|отбортов|уголок наруж|рейка)/i.test(txt)) {
    return true;
  }
  const u = (item.unit || '').trim().toLowerCase();
  return /^(п\.?м\.?|м|пог\.?м\.?|хлыст|шт\.?п\.?м\.?)$/.test(u);
};

export const ERPKittingTab: React.FC<ERPKittingTabProps> = ({
  order,
  companyId,
  catalogProducts,
  settings,
  currentUser,
  onUpdateOrder,
  onUpdateOrderStatus,
  onCompleteKitting
}) => {
  const existingPackages = order.packages || [];
  const kittingPackages = existingPackages.filter(p => p.type === 'kitting');
  const nextNumber = existingPackages.length + 1;

  const getInitialDocs = () => {
    const docsList = settings?.requiredKittingDocuments || [
      { id: 'doc-1', name: 'Паспорт изделия и инструкция по сборке', enabled: true },
      { id: 'doc-2', name: 'Акт приема-передачи товара', enabled: true },
      { id: 'doc-3', name: 'Чертежи и схема разметки', enabled: true }
    ];
    const initial: Record<string, boolean> = {};
    docsList.forEach(d => {
      if (d.enabled !== false) {
        initial[d.id] = true;
      }
    });
    return initial;
  };

  // Draft hardware items to put into current box OR add into edited existing place
  const [draftBoxItems, setDraftBoxItems] = useState<Record<string, number>>({});
  const [draftInputStrings, setDraftInputStrings] = useState<Record<string, string>>({});
  const [selectedDocs, setSelectedDocs] = useState<Record<string, boolean>>(() => getInitialDocs());
  const [packageName, setPackageName] = useState<string>(`Место ${nextNumber} (Фурнитура)`);
  const [customNotes, setCustomNotes] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [search, setSearch] = useState<string>('');

  // Editing an existing kitting place without changing its packageNumber
  const [editingPackageId, setEditingPackageId] = useState<string | null>(null);
  const [editingBoxItems, setEditingBoxItems] = useState<OrderPackageHardwareItem[]>([]);
  const [editingItemInputStrings, setEditingItemInputStrings] = useState<Record<string, string>>({});

  const editingPackage = useMemo(
    () => (editingPackageId ? existingPackages.find(p => p.id === editingPackageId) || null : null),
    [editingPackageId, existingPackages]
  );

  // Print modal & alerts
  const [selectedPrintPkg, setSelectedPrintPkg] = useState<OrderPackage | null>(null);
  const [showPrintModal, setShowPrintModal] = useState<boolean>(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [autoPrintDirect, setAutoPrintDirect] = useState<boolean>(settings?.packageLabelSettings?.autoPrintOnCloseBox !== false);

  // File mismatch check modal
  const [pendingMismatchUpload, setPendingMismatchUpload] = useState<{
    check: FileOrderCheckResult;
    file: File;
  } | null>(null);

  // Move Hardware Item Modal
  const [moveHardwareModal, setMoveHardwareModal] = useState<{
    isOpen: boolean;
    sourcePkgId: string;
    sourcePkgName: string;
    hardwareId: string;
    hardwareName: string;
    hardwareArticle?: string;
    hardwareUnit?: string;
    currentQty: number;
  } | null>(null);
  const [moveHardwareQty, setMoveHardwareQty] = useState<number>(1);
  const [moveHardwareTargetPkgId, setMoveHardwareTargetPkgId] = useState<string>('');

  // Reprint alert modal
  const [reprintAlert, setReprintAlert] = useState<{
    isOpen: boolean;
    packages: OrderPackage[];
    message: string;
  } | null>(null);

  // Row dropdown menu ("•••")
  const [openActionMenuId, setOpenActionMenuId] = useState<string | null>(null);
  const actionMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!openActionMenuId) return;
    const handleOutside = (e: MouseEvent) => {
      if (actionMenuRef.current && !actionMenuRef.current.contains(e.target as Node)) {
        setOpenActionMenuId(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenActionMenuId(null);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [openActionMenuId]);

  // Action 1: Replace item from warehouse modal
  const [replaceModalItem, setReplaceModalItem] = useState<OrderHardwareItem | null>(null);
  const [warehouseItems, setWarehouseItems] = useState<WarehouseOptionItem[]>([]);
  const [isLoadingWarehouse, setIsLoadingWarehouse] = useState<boolean>(false);
  const [warehouseSearch, setWarehouseSearch] = useState<string>('');
  const [selectedReplacement, setSelectedReplacement] = useState<WarehouseOptionItem | null>(null);
  const [deductReplacementFromStock, setDeductReplacementFromStock] = useState<boolean>(true);
  const [isApplyingReplace, setIsApplyingReplace] = useState<boolean>(false);

  // Action 2: Edit required quantity modal (allows 0)
  const [editQtyModalItem, setEditQtyModalItem] = useState<OrderHardwareItem | null>(null);
  const [editQtyValue, setEditQtyValue] = useState<string>('0');

  // Action 3: Split into segments modal
  const [segmentsModalItem, setSegmentsModalItem] = useState<OrderHardwareItem | null>(null);
  const [segmentsCount, setSegmentsCount] = useState<number>(2);
  const [segmentLabels, setSegmentLabels] = useState<string[]>([]);

  const hardwareData = order.hardwareData;
  const hardwareItems = hardwareData?.items || [];
  const categories = hardwareData?.categoriesSummary || [];

  // Progress metrics
  const totalHardwareUnits = hardwareItems.reduce((a, b) => a + b.quantity, 0);
  const totalPackedUnits = hardwareItems.reduce((a, b) => a + Math.min(b.quantity, b.packedQuantity || 0), 0);
  const packedPct = totalHardwareUnits > 0 ? Math.min(100, Math.round((totalPackedUnits / totalHardwareUnits) * 100)) : 0;
  const allPacked = hardwareItems.length > 0 && hardwareItems.every(it => (it.packedQuantity || 0) >= it.quantity);

  const quickPresets = [
    'Фурнитура (Blum)',
    'Фурнитура (Boyard / Hettich)',
    'Петли и ответные планки',
    'Направляющие ящиков',
    'Крепеж, конфирматы, стяжки',
    'Ручки мебельные и опоры',
    'Профиль Gola / Цоколь',
    'Столешница / Стеновая (отрезок)',
    'Подсветка и проводка',
    'Инструкция и паспорт'
  ];

  const [pendingParsedData, setPendingParsedData] = useState<any | null>(null);
  const [selectedMaterialIds, setSelectedMaterialIds] = useState<Record<string, boolean>>({});

  // Helper: rebuild customItemsNote from OrderPackageHardwareItem[] + optional extra note
  const buildPackageNoteLines = (items: OrderPackageHardwareItem[], extraNote?: string) => {
    const lines = items.map(hi => {
      if (hi.category === 'Документы' || hi.article === 'ДОК') {
        return `• [Документ] ${hi.name} — ${hi.quantity} ${hi.unit || 'компл'}`;
      }
      return `• ${hi.name}${hi.article ? ` [${hi.article}]` : ''} — ${hi.quantity} ${hi.unit || 'шт'}`;
    });
    if (extraNote && extraNote.trim()) {
      lines.push(`Примечание: ${extraNote.trim()}`);
    }
    return lines.join('\n');
  };

  // Helper: recalculate packedQuantity across ALL kitting packages cleanly
  const recalculateHardwarePacked = (items: OrderHardwareItem[], packages: OrderPackage[]): OrderHardwareItem[] => {
    const kittingPkgs = packages.filter(p => p.type === 'kitting');
    return items.map(item => {
      let packed = 0;
      kittingPkgs.forEach(pkg => {
        pkg.hardwareItems?.forEach(hi => {
          if (hi.category === 'Документы' || hi.article === 'ДОК') return;
          if (
            (hi.hardwareId && hi.hardwareId === item.id) ||
            (!hi.hardwareId &&
              (hi.name.toLowerCase() === item.name.toLowerCase() ||
                (hi.article && item.article && hi.article === item.article)))
          ) {
            packed += hi.quantity;
          }
        });
      });
      return {
        ...item,
        packedQuantity: Math.min(item.quantity, packed)
      };
    });
  };

  // Helper: build categoriesSummary & totals from items
  const buildHardwareDataWithStats = (items: OrderHardwareItem[]) => {
    const catMap = new Map<string, { count: number; totalQuantity: number }>();
    let totalQty = 0;
    items.forEach(it => {
      totalQty += it.quantity;
      const cat = it.category || 'Разное';
      const curr = catMap.get(cat) || { count: 0, totalQuantity: 0 };
      curr.count += 1;
      curr.totalQuantity += it.quantity;
      catMap.set(cat, curr);
    });
    const categoriesSummary = Array.from(catMap.entries()).map(([category, stats]) => ({
      category,
      count: stats.count,
      totalQuantity: stats.totalQuantity
    }));
    return {
      totalItemsCount: items.length,
      totalQuantity: totalQty,
      categoriesSummary
    };
  };

  const applyParsedDataToOrder = (finalItems: OrderHardwareItem[], fileName: string, uploadedAt: string) => {
    const itemsWithPacked = recalculateHardwarePacked(finalItems, existingPackages);
    const stats = buildHardwareDataWithStats(itemsWithPacked);

    onUpdateOrder({
      ...order,
      hardwareData: {
        fileName,
        uploadedAt,
        items: itemsWithPacked,
        ...stats
      }
    });

    setPendingParsedData(null);
    setFeedbackMsg(`Комплектовочная ведомость "${fileName}" загружена (${itemsWithPacked.length} поз.).`);
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleConfirmMaterialsChoice = () => {
    if (!pendingParsedData) return;
    const chosenMaterials = (pendingParsedData.detectedMaterials || []).filter(
      (m: OrderHardwareItem) => selectedMaterialIds[m.id]
    );
    const mergedItems = [...pendingParsedData.items, ...chosenMaterials];
    applyParsedDataToOrder(mergedItems, pendingParsedData.fileName, pendingParsedData.uploadedAt);
  };

  const processVerifiedKittingFile = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);
    try {
      const parsed = await parseHardwareFile(
        file,
        settings?.hardwareColumnMapping,
        settings?.hardwareExcludeKeywords,
        settings?.hardwareReviewKeywords
      );
      if (parsed.items.length === 0 && (!parsed.detectedMaterials || parsed.detectedMaterials.length === 0)) {
        setUploadError('В файле не найдено строк с фурнитурой или неподдерживаемый формат.');
        setIsUploading(false);
        return;
      }

      if (parsed.detectedMaterials && parsed.detectedMaterials.length > 0) {
        const initialSelected: Record<string, boolean> = {};
        parsed.detectedMaterials.forEach(m => {
          const isFacadeOrCustom = /фасад|столешниц|зеркало|стекло|профиль/i.test(m.name);
          initialSelected[m.id] = isFacadeOrCustom;
        });
        setSelectedMaterialIds(initialSelected);
        setPendingParsedData(parsed);
      } else {
        applyParsedDataToOrder(parsed.items, parsed.fileName, parsed.uploadedAt);
      }
    } catch (e: any) {
      console.error(e);
      setUploadError('Ошибка разбора ведомости: ' + (e?.message || 'проверьте файл'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleUploadKittingFile = async (file: File) => {
    const mismatch = await checkFileMatchesOrder(file, order);
    if (mismatch.hasMismatch) {
      setPendingMismatchUpload({ check: mismatch, file });
      return;
    }
    await processVerifiedKittingFile(file);
  };

  // Draft manipulation (supports both +/- and direct keyboard typing)
  const setDraftExactQty = (item: OrderHardwareItem, rawQty: number) => {
    const remainingToPack = Math.max(0, item.quantity - (item.packedQuantity || 0));
    const clamped = Math.max(0, Math.min(remainingToPack, Math.floor(isNaN(rawQty) ? 0 : rawQty)));

    if (clamped <= 0) {
      setDraftBoxItems(prev => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
    } else {
      setDraftBoxItems(prev => ({
        ...prev,
        [item.id]: clamped
      }));
    }

    if (!editingPackageId && packageName.startsWith(`Место ${nextNumber}`)) {
      const topCategory = item.category || 'Фурнитура';
      setPackageName(`Место ${nextNumber} (${topCategory})`);
    }
  };

  const handleAddItemToDraft = (item: OrderHardwareItem, qtyToAdd: number) => {
    const currentInDraft = draftBoxItems[item.id] || 0;
    const remainingToPack = Math.max(0, item.quantity - (item.packedQuantity || 0));
    const nextQty = Math.max(0, Math.min(remainingToPack, currentInDraft + qtyToAdd));
    setDraftInputStrings(prev => {
      const copy = { ...prev };
      delete copy[item.id];
      return copy;
    });
    setDraftExactQty(item, nextQty);
  };

  const handleDirectInputDraftChange = (item: OrderHardwareItem, rawValue: string) => {
    // Allow clearing field smoothly while typing
    const cleaned = rawValue.replace(/[^\d]/g, '');
    setDraftInputStrings(prev => ({ ...prev, [item.id]: cleaned }));

    if (cleaned === '') {
      setDraftBoxItems(prev => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
      return;
    }

    const parsed = parseInt(cleaned, 10);
    if (!isNaN(parsed)) {
      const remainingToPack = Math.max(0, item.quantity - (item.packedQuantity || 0));
      const clamped = Math.max(0, Math.min(remainingToPack, parsed));
      setDraftExactQty(item, clamped);
      if (parsed > remainingToPack) {
        setDraftInputStrings(prev => ({ ...prev, [item.id]: String(clamped) }));
      }
    }
  };

  const handleDirectInputDraftBlur = (item: OrderHardwareItem) => {
    setDraftInputStrings(prev => {
      const copy = { ...prev };
      delete copy[item.id];
      return copy;
    });
  };

  const handleSetAllRemainingToDraft = (item: OrderHardwareItem) => {
    const remainingToPack = Math.max(0, item.quantity - (item.packedQuantity || 0));
    setDraftInputStrings(prev => {
      const copy = { ...prev };
      delete copy[item.id];
      return copy;
    });
    if (remainingToPack > 0) {
      setDraftExactQty(item, remainingToPack);
    }
  };

  const handleSelectAllRemainingCategory = (categoryName?: string) => {
    const newDraft = { ...draftBoxItems };
    hardwareItems.forEach(item => {
      if (!categoryName || categoryName === 'all' || (item.category || 'Разное / Крепеж') === categoryName) {
        const rem = Math.max(0, item.quantity - (item.packedQuantity || 0));
        if (rem > 0) {
          newDraft[item.id] = rem;
        }
      }
    });
    setDraftInputStrings({});
    setDraftBoxItems(newDraft);
  };

  const handleClearDraft = () => {
    setDraftBoxItems({});
    setDraftInputStrings({});
    if (!editingPackageId) {
      setPackageName(`Место ${nextNumber} (Фурнитура)`);
      setCustomNotes('');
    }
  };

  // Start editing an existing kitting place WITHOUT changing its packageNumber
  const handleStartEditPackage = (pkg: OrderPackage) => {
    setEditingPackageId(pkg.id);
    setPackageName(pkg.name || `Место ${pkg.packageNumber}`);
    setDraftBoxItems({});
    setDraftInputStrings({});
    setEditingItemInputStrings({});

    const pkgItems = pkg.hardwareItems || [];
    const nonDocItems = pkgItems.filter(hi => hi.category !== 'Документы' && hi.article !== 'ДОК');
    const docItems = pkgItems.filter(hi => hi.category === 'Документы' || hi.article === 'ДОК');

    setEditingBoxItems(nonDocItems.map(i => ({ ...i })));

    const docsMap: Record<string, boolean> = {};
    const mandatoryDocsList = settings?.requiredKittingDocuments || [
      { id: 'doc-1', name: 'Паспорт изделия и инструкция по сборке', enabled: true },
      { id: 'doc-2', name: 'Акт приема-передачи товара', enabled: true },
      { id: 'doc-3', name: 'Чертежи и схема разметки', enabled: true }
    ];
    mandatoryDocsList.forEach(doc => {
      if (docItems.some(di => di.hardwareId === doc.id || di.name === doc.name)) {
        docsMap[doc.id] = true;
      }
    });
    setSelectedDocs(docsMap);

    // Extract custom user note if present
    let extractedNote = '';
    if (pkg.customItemsNote) {
      const noteMatch = pkg.customItemsNote.match(/(?:^|\n)Примечание:\s*([\s\S]+)$/);
      if (noteMatch) {
        extractedNote = noteMatch[1].trim();
      } else if (pkgItems.length === 0) {
        extractedNote = pkg.customItemsNote;
      }
    }
    setCustomNotes(extractedNote);
    setFeedbackMsg(`Режим редактирования Места №${pkg.packageNumber}: выберите недостающие позиции слева, чтобы доложить в это место.`);
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleCancelEditPackage = () => {
    setEditingPackageId(null);
    setEditingBoxItems([]);
    setEditingItemInputStrings({});
    setDraftBoxItems({});
    setDraftInputStrings({});
    setSelectedDocs(getInitialDocs());
    setPackageName(`Место ${nextNumber} (Фурнитура)`);
    setCustomNotes('');
  };

  const handleSaveEditedPackage = () => {
    if (!editingPackage) return;

    // Merge existing edited items + newly added draftBoxItems
    const mergedMap = new Map<string, OrderPackageHardwareItem>();
    editingBoxItems.forEach((item, idx) => {
      if (item.quantity <= 0) return;
      const key = item.hardwareId || `name:${item.name.toLowerCase()}::${idx}`;
      const existing = mergedMap.get(key);
      if (existing) {
        mergedMap.set(key, { ...existing, quantity: existing.quantity + item.quantity });
      } else {
        mergedMap.set(key, { ...item });
      }
    });

    Object.entries(draftBoxItems).forEach(([hwId, qty]) => {
      if (qty <= 0) return;
      const original = hardwareItems.find(h => h.id === hwId);
      if (!original) return;
      const existing = mergedMap.get(hwId);
      if (existing) {
        mergedMap.set(hwId, { ...existing, quantity: existing.quantity + qty });
      } else {
        mergedMap.set(hwId, {
          hardwareId: original.id,
          article: original.article,
          name: original.name,
          quantity: qty,
          unit: original.unit || 'шт',
          category: original.category
        });
      }
    });

    const finalHardwareItems: OrderPackageHardwareItem[] = Array.from(mergedMap.values());

    // Add selected docs
    const mandatoryDocsList = settings?.requiredKittingDocuments || [
      { id: 'doc-1', name: 'Паспорт изделия и инструкция по сборке', enabled: true },
      { id: 'doc-2', name: 'Акт приема-передачи товара', enabled: true },
      { id: 'doc-3', name: 'Чертежи и схема разметки', enabled: true }
    ];
    Object.entries(selectedDocs).forEach(([docId, isChecked]) => {
      if (!isChecked) return;
      const doc = mandatoryDocsList.find(d => d.id === docId);
      if (doc) {
        finalHardwareItems.push({
          hardwareId: doc.id,
          article: 'ДОК',
          name: doc.name,
          quantity: 1,
          unit: 'компл',
          category: 'Документы'
        });
      }
    });

    if (finalHardwareItems.length === 0 && !customNotes.trim()) {
      setUploadError(`Место №${editingPackage.packageNumber} не может быть пустым. Добавьте хотя бы одну позицию или удалите коробку.`);
      setTimeout(() => setUploadError(null), 4000);
      return;
    }

    const updatedPkg: OrderPackage = {
      ...editingPackage,
      // PRESERVE exact packageNumber & id & code!
      packageNumber: editingPackage.packageNumber,
      name: packageName.trim() || editingPackage.name,
      hardwareItems: finalHardwareItems,
      customItemsNote: buildPackageNoteLines(finalHardwareItems, customNotes) || customNotes.trim() || 'Комплект фурнитуры'
    };

    const updatedPackages = existingPackages.map(p => (p.id === editingPackage.id ? updatedPkg : p));
    const updatedHardwareData = order.hardwareData
      ? {
          ...order.hardwareData,
          items: recalculateHardwarePacked(order.hardwareData.items, updatedPackages)
        }
      : undefined;

    onUpdateOrder({
      ...order,
      packages: updatedPackages,
      hardwareData: updatedHardwareData
    });

    // Reset edit mode
    setEditingPackageId(null);
    setEditingBoxItems([]);
    setEditingItemInputStrings({});
    setDraftBoxItems({});
    setDraftInputStrings({});
    setSelectedDocs(getInitialDocs());
    setPackageName(`Место ${updatedPackages.length + 1} (Фурнитура)`);
    setCustomNotes('');

    // Automatically prompt employee to reprint updated label without changing Place number!
    setReprintAlert({
      isOpen: true,
      packages: [updatedPkg],
      message: `Состав Места №${updatedPkg.packageNumber} (из ${updatedPackages.length}) обновлён без изменения номера места! Напечатайте новую этикетку и переклейте её на коробку.`
    });
  };

  // Create NEW Package from draft
  const handleCreatePackage = (forceOpenModal: boolean = false) => {
    if (editingPackageId) {
      handleSaveEditedPackage();
      return;
    }

    const packedItemsList: OrderPackageHardwareItem[] = [];

    Object.entries(draftBoxItems).forEach(([hwId, qty]) => {
      if (qty <= 0) return;
      const original = hardwareItems.find(h => h.id === hwId);
      if (original) {
        packedItemsList.push({
          hardwareId: original.id,
          article: original.article,
          name: original.name,
          quantity: qty,
          unit: original.unit || 'шт',
          category: original.category
        });
      }
    });

    const mandatoryDocsList = settings?.requiredKittingDocuments || [
      { id: 'doc-1', name: 'Паспорт изделия и инструкция по сборке', enabled: true },
      { id: 'doc-2', name: 'Акт приема-передачи товара', enabled: true },
      { id: 'doc-3', name: 'Чертежи и схема разметки', enabled: true }
    ];

    Object.entries(selectedDocs).forEach(([docId, isChecked]) => {
      if (!isChecked) return;
      const doc = mandatoryDocsList.find(d => d.id === docId);
      if (doc) {
        packedItemsList.push({
          hardwareId: doc.id,
          article: 'ДОК',
          name: doc.name,
          quantity: 1,
          unit: 'компл',
          category: 'Документы'
        });
      }
    });

    if (packedItemsList.length === 0 && !customNotes.trim()) {
      setUploadError('Вложите в коробку фурнитуру! В формируемом месте еще нет ни одной позиции.');
      setTimeout(() => setUploadError(null), 4000);
      return;
    }

    const cleanName = packageName.trim() || `Место ${nextNumber} (Фурнитура)`;
    const newPkgId = `pkg-kit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const uniqueCode = `PKG-${order.orderNumber}-KIT-${nextNumber}-${Date.now().toString().slice(-4)}`;

    const itemsSummary = buildPackageNoteLines(packedItemsList, customNotes) || customNotes.trim() || 'Комплект мебельной фурнитуры и крепежа';

    const newPackage: OrderPackage = {
      id: newPkgId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      packageNumber: nextNumber,
      name: cleanName,
      type: 'kitting',
      code: uniqueCode,
      parts: [],
      hardwareItems: packedItemsList.length > 0 ? packedItemsList : undefined,
      customItemsNote: itemsSummary,
      createdAt: new Date().toISOString(),
      createdByEmployeeId: currentUser?.id,
      createdByEmployeeName: currentUser?.name || 'Мастер комплектовки',
      isCompleted: true
    };

    const updatedPackages = [...existingPackages, newPackage];

    let updatedHardwareData = order.hardwareData;
    if (updatedHardwareData) {
      updatedHardwareData = {
        ...updatedHardwareData,
        items: recalculateHardwarePacked(updatedHardwareData.items, updatedPackages)
      };
    }

    const todayStr = new Date().toISOString().split('T')[0];
    const updatedStageDates = {
      ...(order.stagePlannedDates || {}),
      kitting: order.stagePlannedDates?.kitting || todayStr
    };

    onUpdateOrder({
      ...order,
      stagePlannedDates: updatedStageDates,
      packages: updatedPackages,
      hardwareData: updatedHardwareData
    });

    setDraftBoxItems({});
    setDraftInputStrings({});
    setSelectedDocs({});
    setCustomNotes('');
    setPackageName(`Место ${updatedPackages.length + 1} (Фурнитура)`);

    if (autoPrintDirect && !forceOpenModal) {
      printPackageLabelDirect(order, newPackage, updatedPackages.length, settings?.packageLabelSettings);
      setFeedbackMsg(`Место №${nextNumber} укомплектовано! Этикетка отправлена на термопринтер.`);
      setTimeout(() => setFeedbackMsg(null), 3500);
    } else {
      setFeedbackMsg(`Упаковка "${cleanName}" сформирована!`);
      setTimeout(() => setFeedbackMsg(null), 3500);
      setSelectedPrintPkg(newPackage);
      setShowPrintModal(true);
    }
  };

  // Preview Draft Box label WITHOUT creating/sealing the box
  const handlePreviewDraftLabel = () => {
    const previewItems: OrderPackageHardwareItem[] = [];

    if (editingPackage) {
      editingBoxItems.forEach(item => {
        if (item.quantity > 0) previewItems.push({ ...item });
      });
    }

    Object.entries(draftBoxItems).forEach(([hwId, qty]) => {
      if (qty <= 0) return;
      const original = hardwareItems.find(h => h.id === hwId);
      if (original) {
        const existingIdx = previewItems.findIndex(p => p.hardwareId === hwId);
        if (existingIdx >= 0) {
          previewItems[existingIdx] = { ...previewItems[existingIdx], quantity: previewItems[existingIdx].quantity + qty };
        } else {
          previewItems.push({
            hardwareId: original.id,
            article: original.article,
            name: original.name,
            quantity: qty,
            unit: original.unit || 'шт',
            category: original.category
          });
        }
      }
    });

    const mandatoryDocsList = settings?.requiredKittingDocuments || [
      { id: 'doc-1', name: 'Паспорт изделия и инструкция по сборке', enabled: true },
      { id: 'doc-2', name: 'Акт приема-передачи товара', enabled: true },
      { id: 'doc-3', name: 'Чертежи и схема разметки', enabled: true }
    ];

    Object.entries(selectedDocs).forEach(([docId, isChecked]) => {
      if (!isChecked) return;
      const doc = mandatoryDocsList.find(d => d.id === docId);
      if (doc) {
        previewItems.push({
          hardwareId: doc.id,
          article: 'ДОК',
          name: doc.name,
          quantity: 1,
          unit: 'компл',
          category: 'Документы'
        });
      }
    });

    if (previewItems.length === 0 && !customNotes.trim()) {
      setUploadError('В коробке пока нет позиций для предпросмотра!');
      setTimeout(() => setUploadError(null), 3500);
      return;
    }

    const num = editingPackage ? editingPackage.packageNumber : nextNumber;
    const cleanName = packageName.trim() || `Место ${num} (Фурнитура)`;
    const draftPackage: OrderPackage = {
      id: editingPackage?.id || 'preview-kitting-draft',
      orderId: order.id,
      orderNumber: order.orderNumber,
      packageNumber: num,
      name: cleanName,
      type: 'kitting',
      code: editingPackage?.code || `PKG-${order.orderNumber}-KIT-${num}-ПРЕДПРОСМОТР`,
      parts: [],
      hardwareItems: previewItems,
      customItemsNote: buildPackageNoteLines(previewItems, customNotes) || customNotes.trim() || 'Комплект мебельной фурнитуры',
      createdAt: editingPackage?.createdAt || new Date().toISOString(),
      createdByEmployeeName: currentUser?.name || 'Мастер комплектовки',
      isCompleted: !!editingPackage
    };

    setSelectedPrintPkg(draftPackage);
    setShowPrintModal(true);
  };

  // Move Hardware Item between packages or draft/unpacked
  const handleMoveHardwareItem = (
    sourcePkgId: string,
    targetPkgId: string,
    hardwareId: string,
    qtyToMove: number
  ) => {
    if (qtyToMove <= 0) return;

    const originalHw = hardwareItems.find(h => h.id === hardwareId);
    const hwName = originalHw?.name || 'Фурнитура';
    const affectedPackages: OrderPackage[] = [];
    let updatedPackages = [...existingPackages];

    if (sourcePkgId === 'draft') {
      const currentInDraft = draftBoxItems[hardwareId] || 0;
      const actualMove = Math.min(currentInDraft, qtyToMove);
      const nextDraft = { ...draftBoxItems };
      if (currentInDraft - actualMove <= 0) {
        delete nextDraft[hardwareId];
      } else {
        nextDraft[hardwareId] = currentInDraft - actualMove;
      }
      setDraftBoxItems(nextDraft);

      if (targetPkgId !== 'unpack' && targetPkgId !== 'draft') {
        const targetPkg = updatedPackages.find(p => p.id === targetPkgId);
        if (targetPkg) {
          const existingItems = [...(targetPkg.hardwareItems || [])];
          const existingItemIdx = existingItems.findIndex(h => h.hardwareId === hardwareId);
          if (existingItemIdx >= 0) {
            existingItems[existingItemIdx] = {
              ...existingItems[existingItemIdx],
              quantity: existingItems[existingItemIdx].quantity + actualMove
            };
          } else {
            existingItems.push({
              hardwareId,
              article: originalHw?.article,
              name: hwName,
              quantity: actualMove,
              unit: originalHw?.unit || 'шт',
              category: originalHw?.category
            });
          }

          const updatedTargetPkg: OrderPackage = {
            ...targetPkg,
            hardwareItems: existingItems,
            customItemsNote: buildPackageNoteLines(existingItems)
          };
          updatedPackages = updatedPackages.map(p => (p.id === targetPkgId ? updatedTargetPkg : p));
          affectedPackages.push(updatedTargetPkg);
        }
      }
    } else {
      const sourcePkg = updatedPackages.find(p => p.id === sourcePkgId);
      if (!sourcePkg) return;

      const sourceItems = [...(sourcePkg.hardwareItems || [])];
      const sourceItemIdx = sourceItems.findIndex(h => h.hardwareId === hardwareId);
      if (sourceItemIdx < 0) return;

      const currentQtyInSource = sourceItems[sourceItemIdx].quantity;
      const actualMove = Math.min(currentQtyInSource, qtyToMove);

      if (currentQtyInSource - actualMove <= 0) {
        sourceItems.splice(sourceItemIdx, 1);
      } else {
        sourceItems[sourceItemIdx] = {
          ...sourceItems[sourceItemIdx],
          quantity: currentQtyInSource - actualMove
        };
      }

      const updatedSourcePkg: OrderPackage = {
        ...sourcePkg,
        hardwareItems: sourceItems,
        customItemsNote: buildPackageNoteLines(sourceItems)
      };
      updatedPackages = updatedPackages.map(p => (p.id === sourcePkgId ? updatedSourcePkg : p));
      affectedPackages.push(updatedSourcePkg);

      if (targetPkgId === 'draft') {
        setDraftBoxItems(prev => ({
          ...prev,
          [hardwareId]: (prev[hardwareId] || 0) + actualMove
        }));
      } else if (targetPkgId !== 'unpack') {
        const targetPkg = updatedPackages.find(p => p.id === targetPkgId);
        if (targetPkg) {
          const targetItems = [...(targetPkg.hardwareItems || [])];
          const targetItemIdx = targetItems.findIndex(h => h.hardwareId === hardwareId);
          if (targetItemIdx >= 0) {
            targetItems[targetItemIdx] = {
              ...targetItems[targetItemIdx],
              quantity: targetItems[targetItemIdx].quantity + actualMove
            };
          } else {
            targetItems.push({
              hardwareId,
              article: originalHw?.article,
              name: hwName,
              quantity: actualMove,
              unit: originalHw?.unit || 'шт',
              category: originalHw?.category
            });
          }
          const updatedTargetPkg: OrderPackage = {
            ...targetPkg,
            hardwareItems: targetItems,
            customItemsNote: buildPackageNoteLines(targetItems)
          };
          updatedPackages = updatedPackages.map(p => (p.id === targetPkgId ? updatedTargetPkg : p));
          affectedPackages.push(updatedTargetPkg);
        }
      }
    }

    const updatedHardwareData = order.hardwareData
      ? {
          ...order.hardwareData,
          items: recalculateHardwarePacked(order.hardwareData.items, updatedPackages)
        }
      : undefined;

    onUpdateOrder({
      ...order,
      packages: updatedPackages,
      hardwareData: updatedHardwareData
    });

    setMoveHardwareModal(null);

    if (affectedPackages.length > 0) {
      const pkgNames = affectedPackages.map(p => `Место №${p.packageNumber} (${p.name})`).join(' и ');
      setReprintAlert({
        isOpen: true,
        packages: affectedPackages,
        message: `Содержимое коробок (${pkgNames}) изменилось! Обязательно перепечатайте и переклейте этикетку.`
      });
    } else {
      setFeedbackMsg(`Позиция "${hwName}" перемещена в черновик.`);
      setTimeout(() => setFeedbackMsg(null), 3000);
    }
  };

  const handleResetOrNewPackage = () => {
    if (editingPackageId) {
      handleCancelEditPackage();
      return;
    }
    setDraftBoxItems({});
    setDraftInputStrings({});
    setSelectedDocs(getInitialDocs());
    setCustomNotes('');
    setPackageName(`Место ${existingPackages.length + 1} (Фурнитура)`);
    setFeedbackMsg('Создано новое чистое место комплектации.');
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  // Close box on QR command / window event
  useEffect(() => {
    const handleCloseBoxEvent = () => {
      if (editingPackageId) {
        handleSaveEditedPackage();
        return;
      }
      const draftCount = Object.values(draftBoxItems).reduce((a, b) => a + b, 0);
      const hasCheckedDocs = Object.values(selectedDocs).some(Boolean);
      if (draftCount > 0 || hasCheckedDocs || customNotes.trim()) {
        handleCreatePackage();
      } else {
        setUploadError('Вложите в коробку фурнитуру! В формируемом месте еще нет ни одной позиции.');
        setTimeout(() => setUploadError(null), 4000);
      }
    };

    window.addEventListener('erp_cmd_close_box', handleCloseBoxEvent);
    return () => window.removeEventListener('erp_cmd_close_box', handleCloseBoxEvent);
  }, [draftBoxItems, customNotes, hardwareItems, existingPackages, nextNumber, selectedDocs, packageName, order, currentUser, autoPrintDirect, editingPackageId, editingBoxItems]);

  // Global keydown listener for barcode scanners
  const barcodeBufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (showPrintModal || replaceModalItem || editQtyModalItem || segmentsModalItem || pendingMismatchUpload) return;

      const activeEl = document.activeElement as HTMLElement | null;
      const target = e.target as HTMLElement | null;

      const isInput = (target && (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      )) || (activeEl && (
        activeEl.tagName === 'INPUT' ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.tagName === 'SELECT' ||
        activeEl.isContentEditable
      ));

      if (isInput) return;

      if (e.key === 'Enter') {
        const rawCode = barcodeBufferRef.current.trim();
        const bufferedCode = normalizeBarcodeScan(rawCode);
        barcodeBufferRef.current = '';
        if (bufferedCode) {
          e.preventDefault();
          const cmd = processQRCommand(bufferedCode, {
            onFinishPackage: () => {
              window.dispatchEvent(new CustomEvent('erp_cmd_close_box'));
            }
          });
          if (cmd.isCommand) {
            setFeedbackMsg(cmd.message || 'Выполнена команда QR-кода');
            setTimeout(() => setFeedbackMsg(null), 3000);
          }
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const now = Date.now();
        if (now - lastKeyTimeRef.current > 1200) {
          barcodeBufferRef.current = '';
        }
        lastKeyTimeRef.current = now;
        barcodeBufferRef.current += convertRuCharToEn(e.key);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown, true);
  }, [showPrintModal, replaceModalItem, editQtyModalItem, segmentsModalItem, pendingMismatchUpload]);

  // Delete Package and restore hardware packed quantities
  const handleDeletePackage = (pkgId: string) => {
    const pkgToDelete = existingPackages.find(p => p.id === pkgId);
    if (!pkgToDelete) return;

    const updatedPackages = existingPackages
      .filter(p => p.id !== pkgId)
      .map((p, idx) => ({ ...p, packageNumber: idx + 1 }));

    const updatedHardwareData = order.hardwareData
      ? {
          ...order.hardwareData,
          items: recalculateHardwarePacked(order.hardwareData.items, updatedPackages)
        }
      : undefined;

    if (editingPackageId === pkgId) {
      handleCancelEditPackage();
    }

    onUpdateOrder({
      ...order,
      packages: updatedPackages,
      hardwareData: updatedHardwareData
    });

    setFeedbackMsg(`Место №${pkgToDelete.packageNumber} удалено, позиции возвращены в остаток.`);
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  // --- ACTION 1: Open Replace Modal & load warehouse catalog ---
  const handleOpenReplaceModal = async (item: OrderHardwareItem) => {
    setOpenActionMenuId(null);
    setReplaceModalItem(item);
    setSelectedReplacement(null);
    setWarehouseSearch('');
    setDeductReplacementFromStock(true);
    setIsLoadingWarehouse(true);

    const combined: WarehouseOptionItem[] = [];
    const seenKeys = new Set<string>();

    const effectiveCompanyId = companyId || (order as any).companyId;

    if (effectiveCompanyId) {
      try {
        const res = await fetch(`/api/companies/${effectiveCompanyId}/warehouse-items`);
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data.items) ? data.items : [];
          list.forEach((w: any) => {
            if (!w?.name) return;
            const avail = typeof w.availableQty === 'number'
              ? w.availableQty
              : Math.max(0, Number(w.quantity || 0) - Number(w.reservedQty || 0));
            const key = `${(w.sku || '').toLowerCase()}::${w.name.toLowerCase().trim()}`;
            seenKeys.add(key);
            combined.push({
              id: String(w.id),
              sku: w.sku,
              name: String(w.name),
              category: w.category,
              unit: w.unit || 'шт',
              quantity: Number(w.quantity || 0),
              reservedQty: Number(w.reservedQty || 0),
              availableQty: avail,
              storageCell: w.storageCell,
              notes: w.notes,
              source: 'warehouse'
            });
          });
        }
      } catch (err) {
        console.warn('Could not load live warehouse items, using local fallbacks:', err);
      }
    }

    // Fallback: settings.warehouseItemsCatalog
    (settings?.warehouseItemsCatalog || []).forEach((w) => {
      const key = `${(w.article || '').toLowerCase()}::${w.name.toLowerCase().trim()}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      combined.push({
        id: w.id || `cat-${key}`,
        sku: w.article,
        name: w.name,
        category: w.category,
        unit: 'шт',
        quantity: 0,
        availableQty: 0,
        storageCell: w.storageCell,
        source: 'catalog_settings'
      });
    });

    // Fallback: catalogProducts passed from app
    (catalogProducts || []).forEach((p: any, idx: number) => {
      const name = p?.name || p?.title;
      if (!name) return;
      const sku = p?.sku || p?.article || '';
      const key = `${String(sku).toLowerCase()}::${String(name).toLowerCase().trim()}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      combined.push({
        id: p.id || `prod-${idx}`,
        sku,
        name: String(name),
        category: p.category || p.group || 'Каталог',
        unit: p.unit || 'шт',
        quantity: Number(p.stock ?? 0),
        availableQty: Number(p.stock ?? 0),
        source: 'catalog_products'
      });
    });

    setWarehouseItems(combined);
    setIsLoadingWarehouse(false);
  };

  const handleConfirmReplaceItem = async () => {
    if (!replaceModalItem || !selectedReplacement || !order.hardwareData) return;
    setIsApplyingReplace(true);

    try {
      const targetId = replaceModalItem.id;
      const prevName = replaceModalItem.replacedFromName || replaceModalItem.name;
      const prevArticle = replaceModalItem.replacedFromArticle || replaceModalItem.article;

      const updatedItems = order.hardwareData.items.map(it => {
        if (it.id !== targetId) return it;
        return {
          ...it,
          name: selectedReplacement.name,
          article: selectedReplacement.sku || it.article,
          unit: selectedReplacement.unit || it.unit,
          replacedFromName: prevName,
          replacedFromArticle: prevArticle,
          warehouseItemId: selectedReplacement.id,
          warehouseItemName: selectedReplacement.name,
          warehouseReplacementDeductionDone: deductReplacementFromStock && selectedReplacement.source === 'warehouse'
        };
      });

      // Also update inside any already-formed kitting packages and collect modified packages for reprint prompt
      const affectedPackages: OrderPackage[] = [];
      const updatedPackages = existingPackages.map(pkg => {
        if (pkg.type !== 'kitting' || !pkg.hardwareItems) return pkg;
        let touched = false;
        const nextHw = pkg.hardwareItems.map(hi => {
          if (hi.hardwareId === targetId) {
            touched = true;
            return {
              ...hi,
              name: selectedReplacement.name,
              article: selectedReplacement.sku || hi.article,
              unit: selectedReplacement.unit || hi.unit
            };
          }
          return hi;
        });
        if (!touched) return pkg;
        const updatedPkg: OrderPackage = {
          ...pkg,
          hardwareItems: nextHw,
          customItemsNote: buildPackageNoteLines(nextHw)
        };
        affectedPackages.push(updatedPkg);
        return updatedPkg;
      });

      // Update editingBoxItems if currently editing a box containing this item
      if (editingPackageId) {
        setEditingBoxItems(prev =>
          prev.map(hi =>
            hi.hardwareId === targetId
              ? { ...hi, name: selectedReplacement.name, article: selectedReplacement.sku || hi.article, unit: selectedReplacement.unit || hi.unit }
              : hi
          )
        );
      }

      // Deduct from warehouse stock & create movement record if checked and item is tracked in warehouse
      const effectiveCompanyId = companyId || (order as any).companyId;
      const qtyToDeduct = replaceModalItem.quantity;
      if (
        deductReplacementFromStock &&
        selectedReplacement.source === 'warehouse' &&
        effectiveCompanyId &&
        qtyToDeduct > 0 &&
        !replaceModalItem.warehouseReplacementDeductionDone
      ) {
        try {
          const nextQty = Math.max(0, selectedReplacement.quantity - qtyToDeduct);
          const nextAvail = Math.max(0, nextQty - (selectedReplacement.reservedQty || 0));
          await fetch(`/api/companies/${effectiveCompanyId}/warehouse-items`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: selectedReplacement.id,
              sku: selectedReplacement.sku,
              name: selectedReplacement.name,
              category: selectedReplacement.category || 'Фурнитура',
              unit: selectedReplacement.unit || 'шт',
              quantity: nextQty,
              reservedQty: selectedReplacement.reservedQty || 0,
              availableQty: nextAvail,
              storageCell: selectedReplacement.storageCell,
              notes: selectedReplacement.notes,
              updatedAt: new Date().toISOString(),
              updatedBy: currentUser?.name || 'Комплектовщик'
            })
          });

          await fetch(`/api/companies/${effectiveCompanyId}/warehouse-movements`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: `mov-kit-repl-${Date.now()}`,
              date: new Date().toISOString(),
              type: 'write_off',
              itemId: selectedReplacement.id,
              itemName: selectedReplacement.name,
              category: selectedReplacement.category || 'Фурнитура',
              quantity: qtyToDeduct,
              unit: selectedReplacement.unit || 'шт',
              fromLocation: selectedReplacement.storageCell || 'Склад',
              toLocation: `Заказ ${order.orderNumber}`,
              orderNumber: order.orderNumber,
              performedBy: currentUser?.name || 'Комплектовщик',
              notes: `Замена при комплектации вместо "${prevName}"`
            })
          });
        } catch (whErr) {
          console.warn('Warehouse write-off sync failed (non-blocking):', whErr);
        }
      }

      const finalItemsWithPacked = recalculateHardwarePacked(updatedItems, updatedPackages);
      const stats = buildHardwareDataWithStats(finalItemsWithPacked);

      onUpdateOrder({
        ...order,
        packages: updatedPackages,
        hardwareData: {
          ...order.hardwareData,
          items: finalItemsWithPacked,
          ...stats
        }
      });

      setReplaceModalItem(null);
      setSelectedReplacement(null);

      if (affectedPackages.length > 0) {
        setReprintAlert({
          isOpen: true,
          packages: affectedPackages,
          message: `Позиция заменена на "${selectedReplacement.name}". Обновите термоэтикетки на затронутых местах!`
        });
      } else {
        setFeedbackMsg(`Позиция заменена на "${selectedReplacement.name}"${deductReplacementFromStock && selectedReplacement.source === 'warehouse' ? ' и списана со склада' : ''}.`);
        setTimeout(() => setFeedbackMsg(null), 4000);
      }
    } finally {
      setIsApplyingReplace(false);
    }
  };

  // --- ACTION 2: Edit Required Quantity (including 0) ---
  const handleOpenEditQtyModal = (item: OrderHardwareItem) => {
    setOpenActionMenuId(null);
    setEditQtyModalItem(item);
    setEditQtyValue(String(item.quantity));
  };

  const handleConfirmEditQty = () => {
    if (!editQtyModalItem || !order.hardwareData) return;
    const parsed = parseInt(editQtyValue, 10);
    const newQty = isNaN(parsed) ? 0 : Math.max(0, parsed);
    const orig = editQtyModalItem.originalQuantity ?? editQtyModalItem.quantity;

    const updatedItems = order.hardwareData.items.map(it => {
      if (it.id !== editQtyModalItem.id) return it;
      return {
        ...it,
        originalQuantity: orig,
        quantity: newQty,
        isQuantityModified: newQty !== orig,
        packedQuantity: Math.min(it.packedQuantity || 0, newQty)
      };
    });

    // Clamp draftBoxItems if exceeding new remaining
    const newRemaining = Math.max(0, newQty - Math.min(editQtyModalItem.packedQuantity || 0, newQty));
    if ((draftBoxItems[editQtyModalItem.id] || 0) > newRemaining) {
      setDraftBoxItems(prev => {
        const copy = { ...prev };
        if (newRemaining <= 0) delete copy[editQtyModalItem.id];
        else copy[editQtyModalItem.id] = newRemaining;
        return copy;
      });
    }

    const stats = buildHardwareDataWithStats(updatedItems);
    onUpdateOrder({
      ...order,
      hardwareData: {
        ...order.hardwareData,
        items: updatedItems,
        ...stats
      }
    });

    setEditQtyModalItem(null);
    setFeedbackMsg(
      newQty === 0
        ? `Требуемое количество для "${editQtyModalItem.name}" обнулено (строка оставлена в спецификации).`
        : `Требуемое количество обновлено: ${newQty} ${editQtyModalItem.unit || 'шт'}.`
    );
    setTimeout(() => setFeedbackMsg(null), 3500);
  };

  // --- ACTION 3: Split item into N segments ("Отрезки") ---
  const handleOpenSegmentsModal = (item: OrderHardwareItem) => {
    setOpenActionMenuId(null);
    const defaultN = item.quantity >= 2 && item.quantity <= 12 ? Math.round(item.quantity) : 2;
    setSegmentsModalItem(item);
    setSegmentsCount(defaultN);
    setSegmentLabels(Array.from({ length: defaultN }, (_, idx) => `Отрезок ${idx + 1} из ${defaultN}`));
  };

  const handleSegmentsCountChange = (nRaw: number) => {
    const n = Math.max(2, Math.min(30, isNaN(nRaw) ? 2 : nRaw));
    setSegmentsCount(n);
    setSegmentLabels(prev =>
      Array.from({ length: n }, (_, idx) => {
        const existing = prev[idx];
        if (existing && !/^Отрезок \d+ из \d+$/.test(existing)) return existing;
        return `Отрезок ${idx + 1} из ${n}`;
      })
    );
  };

  const handleConfirmSegmentsSplit = () => {
    if (!segmentsModalItem || !order.hardwareData) return;

    const n = Math.max(2, Math.min(30, segmentsCount));
    const idx = order.hardwareData.items.findIndex(it => it.id === segmentsModalItem.id);
    if (idx < 0) return;

    // Clean draft entry for parent item
    if (draftBoxItems[segmentsModalItem.id]) {
      setDraftBoxItems(prev => {
        const copy = { ...prev };
        delete copy[segmentsModalItem.id];
        return copy;
      });
    }

    const segmentRows: OrderHardwareItem[] = Array.from({ length: n }, (_, i) => {
      const label = (segmentLabels[i] || `Отрезок ${i + 1} из ${n}`).trim();
      return {
        id: `${segmentsModalItem.id}-seg-${i + 1}-${Date.now().toString().slice(-4)}`,
        article: segmentsModalItem.article ? `${segmentsModalItem.article}-${i + 1}` : undefined,
        name: `${segmentsModalItem.name} (${label})`,
        quantity: 1,
        unit: 'отрезок',
        category: segmentsModalItem.category || 'Длинномер / Отрезки',
        packedQuantity: 0,
        notes: segmentsModalItem.notes
          ? `${segmentsModalItem.notes} • ${label}`
          : `Отдельное место: ${label}`,
        warehouseItemId: segmentsModalItem.warehouseItemId,
        warehouseItemName: segmentsModalItem.warehouseItemName,
        isSegment: true,
        segmentIndex: i + 1,
        segmentTotal: n,
        parentHardwareId: segmentsModalItem.id,
        parentOriginalQuantity: segmentsModalItem.quantity
      };
    });

    const nextItems = [...order.hardwareData.items];
    const packedAlready = segmentsModalItem.packedQuantity || 0;
    if (packedAlready > 0) {
      // Keep already packed portion intact and add segments right after
      nextItems.splice(idx, 1, { ...segmentsModalItem, quantity: packedAlready }, ...segmentRows);
    } else {
      nextItems.splice(idx, 1, ...segmentRows);
    }

    const recalculated = recalculateHardwarePacked(nextItems, existingPackages);
    const stats = buildHardwareDataWithStats(recalculated);

    onUpdateOrder({
      ...order,
      hardwareData: {
        ...order.hardwareData,
        items: recalculated,
        ...stats
      }
    });

    setSegmentsModalItem(null);
    setFeedbackMsg(`Позиция разделена на ${n} отрезков — каждый можно укомплектовать как отдельное место!`);
    setTimeout(() => setFeedbackMsg(null), 4000);
  };

  const handleMergeSegmentsBack = (segmentItem: OrderHardwareItem) => {
    setOpenActionMenuId(null);
    if (!segmentItem.parentHardwareId || !order.hardwareData) return;

    const siblings = order.hardwareData.items.filter(it => it.parentHardwareId === segmentItem.parentHardwareId);
    const anyPacked = siblings.some(s => (s.packedQuantity || 0) > 0);
    if (anyPacked) {
      setUploadError('Нельзя объединить отрезки обратно, пока часть отрезков уже уложена в коробки.');
      setTimeout(() => setUploadError(null), 4000);
      return;
    }

    const firstIdx = order.hardwareData.items.findIndex(it => it.parentHardwareId === segmentItem.parentHardwareId);
    if (firstIdx < 0) return;

    const cleanName = segmentItem.name.replace(/\s*\(Отрезок \d+ из \d+.*?\)\s*$/i, '').trim();
    const restored: OrderHardwareItem = {
      id: segmentItem.parentHardwareId,
      article: segmentItem.article?.replace(/-\d+$/, ''),
      name: cleanName || segmentItem.name,
      quantity: segmentItem.parentOriginalQuantity || siblings.length,
      unit: 'шт',
      category: segmentItem.category,
      packedQuantity: 0,
      warehouseItemId: segmentItem.warehouseItemId,
      warehouseItemName: segmentItem.warehouseItemName
    };

    const nextItems: OrderHardwareItem[] = [];
    let inserted = false;
    order.hardwareData.items.forEach(it => {
      if (it.parentHardwareId === segmentItem.parentHardwareId) {
        if (!inserted) {
          nextItems.push(restored);
          inserted = true;
        }
      } else {
        nextItems.push(it);
      }
    });

    const stats = buildHardwareDataWithStats(nextItems);
    onUpdateOrder({
      ...order,
      hardwareData: {
        ...order.hardwareData,
        items: nextItems,
        ...stats
      }
    });
    setFeedbackMsg('Отрезки объединены обратно в одну позицию.');
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  const handleCompleteKitting = () => {
    onUpdateOrderStatus(order.id, 'qc');
    setFeedbackMsg('Комплектация завершена! Заказ передан на ОТК / упаковку.');
    setTimeout(() => {
      setFeedbackMsg(null);
      if (onCompleteKitting) {
        onCompleteKitting();
      }
    }, 1000);
  };

  // Filter hardware list
  const filteredHardwareItems = hardwareItems.filter(item => {
    const matchesCat = selectedCategory === 'all' || (item.category || 'Разное / Крепеж') === selectedCategory;
    const matchesSearch =
      !search ||
      item.name.toLowerCase().includes(search.toLowerCase()) ||
      (item.article && item.article.toLowerCase().includes(search.toLowerCase())) ||
      (item.notes && item.notes.toLowerCase().includes(search.toLowerCase()));
    return matchesCat && matchesSearch;
  });

  const draftTotalUnits = Object.values(draftBoxItems).reduce((a, b) => a + b, 0);
  const draftTotalPositions = Object.keys(draftBoxItems).length;
  const activeBoxNumber = editingPackage ? editingPackage.packageNumber : nextNumber;

  // Warehouse modal filtered list
  const filteredWarehouseItems = useMemo(() => {
    const q = warehouseSearch.trim().toLowerCase();
    if (!q) return warehouseItems.slice(0, 60);
    return warehouseItems
      .filter(
        w =>
          w.name.toLowerCase().includes(q) ||
          (w.sku && w.sku.toLowerCase().includes(q)) ||
          (w.category && w.category.toLowerCase().includes(q)) ||
          (w.storageCell && w.storageCell.toLowerCase().includes(q))
      )
      .slice(0, 60);
  }, [warehouseItems, warehouseSearch]);

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Compact Header Summary Bar */}
      <div className="bg-white rounded-2xl px-4 py-3 border border-slate-200/80 shadow-xs space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-cyan-50 border border-cyan-200 text-cyan-600 flex items-center justify-center shrink-0">
              <Box className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black text-slate-900 leading-tight">
                  Участок комплектовки фурнитуры и комплектующих
                </h2>
                {hardwareData && (
                  <span className="text-[11px] font-medium text-slate-500 truncate max-w-[260px]" title={hardwareData.fileName}>
                    • {hardwareData.fileName} ({hardwareItems.length} поз.)
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {hardwareData && (
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Прогресс:</span>
                <span className={`font-black font-mono tabular-nums ${allPacked ? 'text-emerald-700' : 'text-slate-900'}`}>
                  {packedPct}%
                </span>
                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  ({totalPackedUnits}/{totalHardwareUnits})
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 bg-cyan-50 border border-cyan-200 rounded-xl px-3 py-1.5 text-xs">
              <span className="text-[10px] font-bold text-cyan-700 uppercase">Мест:</span>
              <span className="font-black text-cyan-950 font-mono tabular-nums">{kittingPackages.length}</span>
            </div>

            {hardwareData && (
              <label className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap">
                <Upload className="w-3.5 h-3.5 text-cyan-600" />
                <span>Заменить файл</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,.txt,.xml,.zip"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadKittingFile(f);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
        </div>

        {hardwareData && totalHardwareUnits > 0 && (
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all duration-500 ${allPacked ? 'bg-emerald-500' : 'bg-cyan-600'}`}
              style={{ width: `${packedPct}%` }}
            />
          </div>
        )}
      </div>

      {/* Feedback & Error Alerts */}
      {feedbackMsg && (
        <div className="px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-2 shadow-sm animate-fade-in">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {uploadError && (
        <div className="px-4 py-2.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-bold flex items-center gap-2 animate-fade-in">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Pending Materials / Exceptions Review Banner */}
      {pendingParsedData && pendingParsedData.detectedMaterials?.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50/90 border-2 border-amber-300 space-y-3 shadow-sm animate-fade-in">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-amber-900 font-black text-sm">
                <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
                <span>В файле обнаружены Исключения и материалы ({pendingParsedData.detectedMaterials.length} поз.)</span>
              </div>
              <p className="text-xs text-amber-800/90">
                Отметьте позиции (фасады, стекло, столешницы, профиль), которые нужно включить в чек-лист комплектации:
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const allOn: Record<string, boolean> = {};
                  pendingParsedData.detectedMaterials.forEach((m: any) => { allOn[m.id] = true; });
                  setSelectedMaterialIds(allOn);
                }}
                className="text-[11px] text-amber-900 hover:underline font-bold cursor-pointer"
              >
                Выбрать все
              </button>
              <span className="text-amber-400">•</span>
              <button
                type="button"
                onClick={() => setSelectedMaterialIds({})}
                className="text-[11px] text-amber-900 hover:underline font-bold cursor-pointer"
              >
                Снять все
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto p-0.5">
            {pendingParsedData.detectedMaterials.map((mat: any) => {
              const isChecked = !!selectedMaterialIds[mat.id];
              return (
                <label
                  key={mat.id}
                  className={`p-2.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2 text-xs font-medium ${
                    isChecked
                      ? 'bg-white border-amber-500 shadow-2xs ring-1 ring-amber-500/30'
                      : 'bg-amber-100/40 border-amber-200/80 hover:bg-white text-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) => setSelectedMaterialIds({ ...selectedMaterialIds, [mat.id]: e.target.checked })}
                      className="w-4 h-4 rounded text-amber-600 focus:ring-amber-500 cursor-pointer"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{mat.name}</div>
                      <div className="text-[10px] text-slate-500 font-mono truncate">
                        {mat.category || 'Материал'}{mat.article ? ` • ${mat.article}` : ''}
                      </div>
                    </div>
                  </div>
                  <span className="font-mono font-bold text-slate-800 text-xs shrink-0">
                    {mat.quantity} {mat.unit || 'шт'}
                  </span>
                </label>
              );
            })}
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-amber-200">
            <button
              type="button"
              onClick={() => setPendingParsedData(null)}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-100 text-amber-900 font-bold text-xs border border-amber-300 transition-colors cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              onClick={handleConfirmMaterialsChoice}
              className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              <span>Применить ведомость</span>
            </button>
          </div>
        </div>
      )}

      {/* Fallback Notice when NO hardware manifest was uploaded */}
      {!hardwareData && (
        <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-amber-950 text-sm">Комплектовочная ведомость не загружена</h3>
              <p className="text-xs text-amber-900">Загрузите файл ведомости или завершите этап, если фурнитура не требуется.</p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0">
            <label className={`px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${isUploading ? 'opacity-70 pointer-events-none' : ''}`}>
              <Upload className="w-3.5 h-3.5" />
              <span>{isUploading ? 'Обработка...' : 'Загрузить ведомость'}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv,.tsv,.txt,.xml,.zip"
                className="hidden"
                disabled={isUploading}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadKittingFile(f);
                  e.target.value = '';
                }}
              />
            </label>

            <button
              onClick={handleCompleteKitting}
              className="px-4 py-2 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 font-bold text-xs transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5 text-emerald-600" />
              <span>Завершить этап без фурнитуры</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Grid: Wide Left Table (8 cols) + Right Box Builder & Packages (4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* LEFT COLUMN: Wide Compact Tabular Specification */}
        <div className="xl:col-span-8">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
            {/* Search & Categories Toolbar */}
            <div className="px-4 py-3 border-b border-slate-100 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-black text-slate-900 text-sm">
                  <FileText className="w-4 h-4 text-cyan-600" />
                  <span>Спецификация фурнитуры и комплектующих</span>
                  {editingPackage && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold">
                      Докладываем в Место №{editingPackage.packageNumber}
                    </span>
                  )}
                </div>

                {hardwareData && hardwareItems.length > 0 && (
                  <div className="flex items-center gap-2 flex-1 max-w-md justify-end">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Поиск по названию, артикулу..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSelectAllRemainingCategory(selectedCategory)}
                      className="px-2.5 py-1.5 rounded-xl bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      title="Выбрать все оставшиеся позиции этой категории в текущее место"
                    >
                      + Все ост.
                    </button>
                  </div>
                )}
              </div>

              {hardwareData && categories.length > 0 && (
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 transition-colors cursor-pointer ${
                      selectedCategory === 'all'
                        ? 'bg-cyan-600 text-white'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    Все ({hardwareItems.length})
                  </button>
                  {categories.map(cat => (
                    <button
                      type="button"
                      key={cat.category}
                      onClick={() => setSelectedCategory(cat.category)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1 ${
                        selectedCategory === cat.category
                          ? 'bg-cyan-600 text-white'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      <span>{cat.category}</span>
                      <span className={`text-[10px] px-1 rounded ${
                        selectedCategory === cat.category ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'
                      }`}>
                        {cat.count}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {hardwareData && hardwareItems.length > 0 ? (
              <div className="overflow-x-auto max-h-[680px] overflow-y-auto">
                {filteredHardwareItems.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 text-xs">
                    Позиций не найдено по заданным фильтрам.
                  </div>
                ) : (
                  <table className="w-full text-left border-collapse">
                    <thead className="sticky top-0 z-10 bg-slate-100/95 backdrop-blur-xs border-b border-slate-200 text-[10px] font-black text-slate-600 uppercase tracking-wider">
                      <tr>
                        <th className="py-2 pl-3 pr-2">Наименование / Артикул / Ячейка</th>
                        <th className="py-2 px-2 text-right whitespace-nowrap w-16">Треб.</th>
                        <th className="py-2 px-2 text-right whitespace-nowrap w-14">Упак.</th>
                        <th className="py-2 px-2 text-right whitespace-nowrap w-14">Ост.</th>
                        <th className="py-2 px-2 text-right whitespace-nowrap w-56">
                          {editingPackage ? `Доложить в М${editingPackage.packageNumber}` : `В место №${activeBoxNumber}`}
                        </th>
                        <th className="py-2 pl-1 pr-3 text-center w-9"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredHardwareItems.map((item, rowIdx) => {
                        const packed = item.packedQuantity || 0;
                        const isZeroQty = item.quantity === 0;
                        const remaining = Math.max(0, item.quantity - packed);
                        const inDraft = draftBoxItems[item.id] || 0;
                        const isComplete = !isZeroQty && remaining === 0;
                        const cuttable = isLinearCuttableItem(item);

                        const itemKey = `${item.article || ''}:::${item.name.toLowerCase().trim()}`;
                        const storageCell =
                          settings?.warehouseLocations?.[itemKey] ||
                          settings?.warehouseItemsCatalog?.find(
                            c => `${c.article || ''}:::${c.name.toLowerCase().trim()}` === itemKey
                          )?.storageCell;

                        const inputValue =
                          draftInputStrings[item.id] !== undefined
                            ? draftInputStrings[item.id]
                            : inDraft > 0
                            ? String(inDraft)
                            : '';

                        return (
                          <tr
                            key={item.id}
                            className={`transition-colors ${
                              isZeroQty
                                ? 'bg-amber-50/75 hover:bg-amber-50'
                                : isComplete
                                ? 'bg-emerald-50/40 text-slate-500'
                                : inDraft > 0
                                ? 'bg-cyan-50/70 hover:bg-cyan-50'
                                : 'bg-white hover:bg-slate-50/90'
                            }`}
                          >
                            {/* Column 1: Compact 1-line name + inline tags */}
                            <td className="py-1.5 pl-3 pr-2 max-w-[380px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span
                                  className={`font-bold truncate ${
                                    isZeroQty
                                      ? 'text-amber-950'
                                      : isComplete
                                      ? 'line-through text-emerald-900/75'
                                      : 'text-slate-900'
                                  }`}
                                  title={item.name}
                                >
                                  {item.name}
                                </span>

                                {item.article && (
                                  <span className="px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200 text-slate-600 font-mono text-[10px] shrink-0">
                                    {item.article}
                                  </span>
                                )}

                                {storageCell && (
                                  <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-900 border border-emerald-300 font-mono font-bold text-[10px] flex items-center gap-0.5 shrink-0">
                                    <MapPin className="w-2.5 h-2.5" />
                                    {storageCell}
                                  </span>
                                )}

                                {item.replacedFromName && (
                                  <span
                                    className="px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 font-bold text-[10px] shrink-0"
                                    title={`Заменено с: ${item.replacedFromName}`}
                                  >
                                    Замена
                                  </span>
                                )}

                                {item.isSegment && (
                                  <span className="px-1.5 py-0.2 rounded bg-purple-100 text-purple-800 font-bold text-[10px] shrink-0">
                                    Отрезок {item.segmentIndex}/{item.segmentTotal}
                                  </span>
                                )}

                                {item.isQuantityModified && (
                                  <span
                                    className="px-1.5 py-0.2 rounded bg-amber-200/80 text-amber-950 font-mono font-bold text-[10px] shrink-0"
                                    title={`Было: ${item.originalQuantity} → Стало: ${item.quantity}`}
                                  >
                                    Изм. {item.originalQuantity}→{item.quantity}
                                  </span>
                                )}
                              </div>
                              {(item.notes || item.replacedFromName) && (
                                <div className="text-[10px] text-slate-500 truncate leading-tight">
                                  {item.replacedFromName ? `Вместо: ${item.replacedFromName}` : ''}
                                  {item.replacedFromName && item.notes ? ' • ' : ''}
                                  {item.notes || ''}
                                </div>
                              )}
                            </td>

                            {/* Column 2: Required */}
                            <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                              <span className={isZeroQty ? 'font-black text-amber-800' : 'font-bold text-slate-900'}>
                                {item.quantity}
                              </span>
                              <span className="text-[10px] text-slate-400 ml-0.5">{item.unit || 'шт'}</span>
                            </td>

                            {/* Column 3: Packed */}
                            <td className={`py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${packed > 0 ? 'font-bold text-emerald-700' : 'text-slate-400'}`}>
                              {packed}
                            </td>

                            {/* Column 4: Remaining */}
                            <td className={`py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap ${remaining > 0 ? 'font-black text-cyan-800' : 'text-slate-400'}`}>
                              {remaining}
                            </td>

                            {/* Column 5: Direct Keyboard Input & Quick Buttons */}
                            <td className="py-1.5 px-2 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1">
                                {isZeroQty ? (
                                  <span className="px-2 py-0.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 font-bold text-[10px]">
                                    Исключено (0)
                                  </span>
                                ) : isComplete ? (
                                  <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 font-bold text-[10px] inline-flex items-center gap-1">
                                    <Check className="w-3 h-3" /> Упаковано
                                  </span>
                                ) : (
                                  <div className="inline-flex items-center gap-1 bg-white p-0.5 rounded-xl border border-slate-200 shadow-2xs">
                                    <button
                                      type="button"
                                      onClick={() => handleAddItemToDraft(item, -1)}
                                      disabled={inDraft <= 0}
                                      className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-30 flex items-center justify-center text-slate-700 cursor-pointer"
                                      title="Убрать 1"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>

                                    <input
                                      type="text"
                                      inputMode="numeric"
                                      value={inputValue}
                                      placeholder="0"
                                      onChange={(e) => handleDirectInputDraftChange(item, e.target.value)}
                                      onBlur={() => handleDirectInputDraftBlur(item)}
                                      onFocus={(e) => e.currentTarget.select()}
                                      className="w-14 h-6 px-1 text-center font-mono font-black text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:bg-white tabular-nums"
                                      aria-label={`Количество для ${item.name}`}
                                    />

                                    <button
                                      type="button"
                                      onClick={() => handleAddItemToDraft(item, 1)}
                                      disabled={inDraft >= remaining}
                                      className="w-6 h-6 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-30 flex items-center justify-center text-white cursor-pointer"
                                      title="Добавить 1"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleSetAllRemainingToDraft(item)}
                                      className="px-2 h-6 rounded-lg bg-slate-100 hover:bg-cyan-100 text-cyan-800 text-[10px] font-bold cursor-pointer"
                                      title={`Вложить весь остаток (${remaining})`}
                                    >
                                      Все
                                    </button>
                                  </div>
                                )}
                              </div>
                            </td>

                            {/* Column 6: Row Actions Menu ("•••") */}
                            <td className="py-1.5 pl-1 pr-2 text-center relative">
                              <div className="relative inline-block" ref={openActionMenuId === item.id ? actionMenuRef : undefined}>
                                <button
                                  type="button"
                                  onClick={() => setOpenActionMenuId(openActionMenuId === item.id ? null : item.id)}
                                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                    openActionMenuId === item.id
                                      ? 'bg-slate-900 text-white'
                                      : 'text-slate-500 hover:bg-slate-200 hover:text-slate-900'
                                  }`}
                                  title="Действия с позицией"
                                >
                                  <MoreHorizontal className="w-4 h-4" />
                                </button>

                                {openActionMenuId === item.id && (
                                  <div className={`absolute right-0 ${filteredHardwareItems.length > 3 && rowIdx >= filteredHardwareItems.length - 2 ? 'bottom-full mb-1' : 'top-full mt-1'} w-60 bg-white rounded-xl shadow-xl border border-slate-200 py-1.5 z-40 text-left animate-fade-in`}>
                                    <button
                                      type="button"
                                      onClick={() => handleOpenReplaceModal(item)}
                                      className="w-full px-3 py-2 text-xs font-bold text-slate-800 hover:bg-cyan-50 hover:text-cyan-900 flex items-center gap-2 cursor-pointer"
                                    >
                                      <RefreshCw className="w-3.5 h-3.5 text-cyan-600 shrink-0" />
                                      <span>Заменить товар (со склада)</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => handleOpenEditQtyModal(item)}
                                      className="w-full px-3 py-2 text-xs font-bold text-slate-800 hover:bg-amber-50 hover:text-amber-900 flex items-center gap-2 cursor-pointer"
                                    >
                                      <SlidersHorizontal className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                      <span>Изменить требуемое кол-во</span>
                                    </button>

                                    {!item.isSegment ? (
                                      <button
                                        type="button"
                                        onClick={() => handleOpenSegmentsModal(item)}
                                        className={`w-full px-3 py-2 text-xs font-bold flex items-center gap-2 cursor-pointer ${
                                          cuttable
                                            ? 'text-purple-900 bg-purple-50/50 hover:bg-purple-100'
                                            : 'text-slate-800 hover:bg-purple-50 hover:text-purple-900'
                                        }`}
                                      >
                                        <Scissors className="w-3.5 h-3.5 text-purple-600 shrink-0" />
                                        <span>Закомплектовать отрезками</span>
                                      </button>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => handleMergeSegmentsBack(item)}
                                        className="w-full px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                                      >
                                        <RotateCcw className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                                        <span>Объединить отрезки обратно</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            ) : (
              <div className="p-8 text-center space-y-3">
                <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="font-bold text-slate-800 text-sm">Спецификация пока не подгружена</h4>
                  <p className="text-xs text-slate-400 max-w-sm mx-auto mt-0.5">
                    Загрузите файл комплектовочной ведомости (.xlsx, .xls, .csv, .txt, .xml).
                  </p>
                </div>

                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs shadow-sm transition-all cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Загрузить ведомость</span>
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.tsv,.txt,.xml,.zip"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadKittingFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Box Builder / Editor + Formed Places */}
        <div className="xl:col-span-4 space-y-4">
          {/* Box Creator / Editor Card */}
          <div className={`bg-white rounded-2xl p-4 border-2 shadow-sm space-y-3 ${editingPackage ? 'border-amber-400 ring-2 ring-amber-400/20' : 'border-cyan-300'}`}>
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100">
              <div className="flex items-center gap-2 font-black text-slate-900 text-sm">
                {editingPackage ? (
                  <>
                    <Edit3 className="w-4 h-4 text-amber-600" />
                    <span>Редактирование Места №{editingPackage.packageNumber}</span>
                  </>
                ) : (
                  <>
                    <Tag className="w-4 h-4 text-cyan-600" />
                    <span>Формирование Места №{nextNumber}</span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {editingPackage ? (
                  <button
                    type="button"
                    onClick={handleCancelEditPackage}
                    className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] cursor-pointer"
                  >
                    Отмена
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleResetOrNewPackage}
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-cyan-100 text-slate-700 hover:text-cyan-900 font-bold text-[11px] flex items-center gap-1 cursor-pointer"
                    title="Очистить и начать новое место"
                  >
                    <Plus className="w-3 h-3 text-cyan-600" />
                    <span>Сбросить</span>
                  </button>
                )}

                <span className={`px-2 py-1 rounded-lg text-[11px] font-black font-mono ${editingPackage ? 'bg-amber-100 text-amber-900' : 'bg-cyan-100 text-cyan-800'}`}>
                  M{activeBoxNumber}
                </span>
              </div>
            </div>

            {editingPackage && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-950 font-medium leading-snug">
                Номер места (<strong>Место №{editingPackage.packageNumber}</strong>) сохранится. Отмечайте позиции слева с клавиатуры, чтобы доложить их в эту коробку.
              </div>
            )}

            {/* Direct Thermal Auto-print Toggle */}
            <div className="px-2.5 py-2 bg-cyan-50/70 border border-cyan-200 rounded-xl flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${autoPrintDirect ? 'bg-cyan-600 text-white' : 'bg-slate-200 text-slate-500'}`}>
                  <Zap className="w-3.5 h-3.5" />
                </div>
                <div className="font-bold text-slate-800 text-[11px] truncate">
                  Автопечать на термопринтер
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAutoPrintDirect(!autoPrintDirect)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-all cursor-pointer shrink-0 ${
                  autoPrintDirect
                    ? 'bg-cyan-600 text-white'
                    : 'bg-white border border-slate-300 text-slate-600 hover:bg-slate-100'
                }`}
              >
                {autoPrintDirect ? 'ВКЛ' : 'ВЫКЛ'}
              </button>
            </div>

            {/* Existing items inside edited place */}
            {editingPackage && (
              <div className="p-2.5 rounded-xl bg-amber-50/60 border border-amber-200 space-y-1.5">
                <div className="text-[11px] font-black text-amber-950">
                  Уже в Месте №{editingPackage.packageNumber} ({editingBoxItems.length} поз.):
                </div>
                {editingBoxItems.length === 0 ? (
                  <div className="text-[11px] text-slate-500 italic">Нет вложенных позиций фурнитуры</div>
                ) : (
                  <div className="max-h-36 overflow-y-auto space-y-1 bg-white p-1.5 rounded-lg border border-amber-200/70">
                    {editingBoxItems.map((eb, idx) => {
                      const key = eb.hardwareId || `idx-${idx}`;
                      const strVal = editingItemInputStrings[key] ?? String(eb.quantity);
                      return (
                        <div key={key} className="flex items-center justify-between gap-1.5 text-[11px] p-1 rounded hover:bg-slate-50">
                          <span className="truncate font-semibold text-slate-800 flex-1" title={eb.name}>{eb.name}</span>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={strVal}
                            onChange={(e) => {
                              const cleaned = e.target.value.replace(/[^\d]/g, '');
                              setEditingItemInputStrings(prev => ({ ...prev, [key]: cleaned }));
                              const parsed = parseInt(cleaned, 10);
                              if (!isNaN(parsed) && parsed > 0) {
                                setEditingBoxItems(prev => prev.map((row, rIdx) => (rIdx === idx ? { ...row, quantity: parsed } : row)));
                              }
                            }}
                            onBlur={() => {
                              setEditingItemInputStrings(prev => {
                                const copy = { ...prev };
                                delete copy[key];
                                return copy;
                              });
                            }}
                            className="w-12 h-6 px-1 text-center font-mono font-bold text-[11px] border border-slate-200 rounded bg-slate-50 focus:bg-white focus:ring-1 focus:ring-amber-500 outline-none"
                          />
                          <span className="text-[10px] text-slate-400 shrink-0">{eb.unit || 'шт'}</span>
                          <button
                            type="button"
                            onClick={() => setEditingBoxItems(prev => prev.filter((_, rIdx) => rIdx !== idx))}
                            className="p-1 rounded text-rose-500 hover:bg-rose-50 cursor-pointer shrink-0"
                            title="Убрать позицию из коробки"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Draft Box Items Summary */}
            {draftTotalPositions > 0 && (
              <div className="p-2.5 rounded-xl bg-cyan-50 border border-cyan-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-cyan-900 flex items-center gap-1">
                    <CheckSquare className="w-3.5 h-3.5 text-cyan-600" />
                    {editingPackage ? `Доложить в Место №${editingPackage.packageNumber}:` : 'Вложено в коробку:'}
                  </span>
                  <button
                    type="button"
                    onClick={handleClearDraft}
                    className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                  >
                    Очистить
                  </button>
                </div>

                <div className="text-[11px] font-mono font-black text-cyan-950">
                  {draftTotalPositions} поз. ({draftTotalUnits} ед.)
                </div>

                <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] text-slate-700 bg-white p-1.5 rounded-lg border border-cyan-100">
                  {Object.entries(draftBoxItems).map(([id, qty]) => {
                    const it = hardwareItems.find(h => h.id === id);
                    if (!it) return null;
                    return (
                      <div key={id} className="flex items-center justify-between gap-2">
                        <span className="truncate">{it.name}</span>
                        <strong className="font-mono text-cyan-800 shrink-0 tabular-nums">{qty} {it.unit || 'шт'}</strong>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Package Name */}
            <div>
              <label className="block text-[11px] font-bold text-slate-600 mb-1">
                Наименование места
              </label>
              <input
                type="text"
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder={`Место ${activeBoxNumber} (Фурнитура)`}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 font-bold text-slate-900 text-xs focus:ring-2 focus:ring-cyan-500 outline-none"
              />
            </div>

            {/* Quick Presets */}
            <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto">
              {quickPresets.map(preset => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setPackageName(`Место ${activeBoxNumber} (${preset})`)}
                  className="px-2 py-0.5 rounded-lg bg-slate-100 hover:bg-cyan-50 hover:text-cyan-900 text-slate-700 text-[10px] font-bold transition-colors cursor-pointer"
                >
                  + {preset}
                </button>
              ))}
            </div>

            {/* Mandatory Documents Checklist */}
            <div className="pt-2 border-t border-slate-100 space-y-1">
              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-cyan-600" />
                <span>Документы в место:</span>
              </div>
              <div className="space-y-0.5 bg-slate-50 p-2 rounded-xl border border-slate-200">
                {(settings?.requiredKittingDocuments || [
                  { id: 'doc-1', name: 'Паспорт изделия и инструкция по сборке', enabled: true },
                  { id: 'doc-2', name: 'Акт приема-передачи товара', enabled: true },
                  { id: 'doc-3', name: 'Чертежи и схема разметки', enabled: true }
                ]).filter(d => d.enabled !== false).map(doc => {
                  const isChecked = !!selectedDocs[doc.id];
                  return (
                    <label key={doc.id} className="flex items-center gap-2 cursor-pointer hover:bg-slate-100 p-1 rounded-lg transition-colors">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => setSelectedDocs({ ...selectedDocs, [doc.id]: e.target.checked })}
                        className="w-3.5 h-3.5 rounded text-cyan-600 focus:ring-cyan-500 border-slate-300 cursor-pointer"
                      />
                      <span className="text-[11px] font-semibold text-slate-800 leading-tight">{doc.name}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {/* Custom Notes */}
            <div>
              <textarea
                value={customNotes}
                onChange={(e) => setCustomNotes(e.target.value)}
                placeholder="Примечание к месту (необязательно)..."
                rows={2}
                className="w-full px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 font-medium text-slate-900 text-xs focus:ring-2 focus:ring-cyan-500 outline-none resize-none"
              />
            </div>

            {/* Submit & Preview Buttons */}
            <div className="flex items-center gap-2">
              {editingPackage ? (
                <button
                  type="button"
                  onClick={handleSaveEditedPackage}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Сохранить Место №{editingPackage.packageNumber}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleCreatePackage(false)}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs shadow-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" />
                  <span>Запаковать место №{nextNumber}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handlePreviewDraftLabel}
                className="px-3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer shrink-0"
                title="Предпросмотр этикетки"
              >
                <Eye className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Formed Packages List */}
          <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-xs space-y-3">
            <h3 className="font-black text-slate-900 text-sm flex items-center gap-2">
              <Box className="w-4 h-4 text-cyan-600" />
              <span>Сформированные места ({kittingPackages.length})</span>
            </h3>

            {kittingPackages.length === 0 ? (
              <div className="p-4 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-xl">
                Пока не сформировано ни одной коробки.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-0.5">
                {kittingPackages.map((pkg) => {
                  const isEditingThis = editingPackageId === pkg.id;
                  return (
                    <div
                      key={pkg.id}
                      className={`p-3 rounded-xl border space-y-2 transition-all ${
                        isEditingThis
                          ? 'bg-amber-50/70 border-amber-400 ring-1 ring-amber-400'
                          : 'bg-slate-50 border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-cyan-600 text-white font-mono font-black text-[11px] flex items-center justify-center shrink-0">
                            M{pkg.packageNumber}
                          </div>
                          <div className="min-w-0">
                            <div className="font-black text-slate-900 text-xs truncate">{pkg.name}</div>
                            <div className="text-[10px] text-slate-400 font-mono truncate">{pkg.code}</div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => (isEditingThis ? handleCancelEditPackage() : handleStartEditPackage(pkg))}
                            className={`px-2 py-1 rounded-lg border font-bold text-[11px] flex items-center gap-1 transition-colors cursor-pointer ${
                              isEditingThis
                                ? 'bg-amber-600 text-white border-amber-600'
                                : 'bg-white hover:bg-amber-50 text-amber-800 border-slate-200'
                            }`}
                            title="Редактировать состав места / доложить забытый товар без смены номера"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            <span>{isEditingThis ? 'Редакт.' : 'Доложить'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setSelectedPrintPkg(pkg);
                              setShowPrintModal(true);
                            }}
                            className="p-1.5 rounded-lg bg-white hover:bg-cyan-50 text-cyan-700 border border-slate-200 transition-colors cursor-pointer"
                            title="Печать термоэтикетки"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDeletePackage(pkg.id)}
                            className="p-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-500 border border-slate-200 transition-colors cursor-pointer"
                            title="Удалить место"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {pkg.hardwareItems && pkg.hardwareItems.length > 0 ? (
                        <div className="space-y-1 bg-white p-2 rounded-lg border border-slate-200/80 max-h-36 overflow-y-auto">
                          {pkg.hardwareItems.map((item, itemIdx) => (
                            <div
                              key={item.hardwareId || itemIdx}
                              className="flex items-center justify-between gap-2 py-1 px-1 rounded hover:bg-slate-50 text-[11px] border-b border-slate-100 last:border-0"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-bold text-slate-900 truncate block">{item.name}</span>
                                <span className="text-[10px] text-slate-500 font-mono">
                                  {item.article ? `Арт: ${item.article} • ` : ''}
                                  <strong className="text-cyan-700">{item.quantity} {item.unit || 'шт'}</strong>
                                </span>
                              </div>

                              {item.hardwareId && item.category !== 'Документы' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMoveHardwareModal({
                                      isOpen: true,
                                      sourcePkgId: pkg.id,
                                      sourcePkgName: `Место №${pkg.packageNumber} (${pkg.name})`,
                                      hardwareId: item.hardwareId!,
                                      hardwareName: item.name,
                                      hardwareArticle: item.article,
                                      hardwareUnit: item.unit || 'шт',
                                      currentQty: item.quantity
                                    });
                                    setMoveHardwareQty(item.quantity);
                                    const otherPkg = kittingPackages.find(p => p.id !== pkg.id);
                                    setMoveHardwareTargetPkgId(otherPkg ? otherPkg.id : 'draft');
                                  }}
                                  className="p-1 rounded bg-slate-100 hover:bg-cyan-100 text-cyan-800 transition-colors cursor-pointer shrink-0"
                                  title="Переместить позицию в другую коробку или вернуть в остаток"
                                >
                                  <ArrowRightLeft className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        pkg.customItemsNote && (
                          <div className="text-[11px] text-slate-700 bg-white p-2 rounded-lg border border-slate-200/80 font-mono whitespace-pre-line max-h-24 overflow-y-auto leading-snug">
                            {pkg.customItemsNote}
                          </div>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Compact Complete Step Footer */}
      <div className="px-4 py-3 rounded-2xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-cyan-400 uppercase tracking-wider">Участок комплектации</span>
          <span className="text-xs text-slate-300">
            Сформировано мест: <strong className="text-white font-mono">{kittingPackages.length}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={handleCompleteKitting}
          className="px-5 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
        >
          <CheckCircle2 className="w-4 h-4" />
          <span>Завершить комплектацию и передать далее</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>

      {/* ACTION 1 MODAL: Replace Item from Warehouse */}
      {replaceModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setReplaceModalItem(null)}>
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 shadow-2xl border border-slate-200 space-y-4 animate-scale-in" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 font-black text-slate-900 text-base">
                <Warehouse className="w-5 h-5 text-cyan-600" />
                <span>Заменить товар на позицию со склада</span>
              </div>
              <button type="button" onClick={() => setReplaceModalItem(null)} className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[10px] font-bold text-slate-400 uppercase">Заменяемая позиция ({replaceModalItem.quantity} {replaceModalItem.unit || 'шт'})</div>
                <div className="font-black text-slate-900 truncate">{replaceModalItem.name}</div>
              </div>
              {replaceModalItem.article && (
                <span className="px-2 py-0.5 rounded bg-white border border-slate-200 font-mono text-[11px] shrink-0">{replaceModalItem.article}</span>
              )}
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                placeholder="Поиск товара на складе (название, артикул, ячейка)..."
                value={warehouseSearch}
                onChange={(e) => setWarehouseSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <div className="max-h-72 overflow-y-auto border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {isLoadingWarehouse ? (
                <div className="p-8 text-center text-xs text-slate-500">Загрузка остатков склада...</div>
              ) : filteredWarehouseItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">Ничего не найдено на складе по вашему запросу.</div>
              ) : (
                filteredWarehouseItems.map(wh => {
                  const isSel = selectedReplacement?.id === wh.id;
                  const freeQty = wh.availableQty ?? wh.quantity;
                  return (
                    <button
                      type="button"
                      key={wh.id}
                      onClick={() => setSelectedReplacement(wh)}
                      className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        isSel ? 'bg-cyan-50 ring-1 ring-inset ring-cyan-500' : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-xs text-slate-900 truncate">{wh.name}</div>
                        <div className="text-[10px] text-slate-500 font-mono flex items-center gap-2 mt-0.5">
                          {wh.sku && <span>Арт: {wh.sku}</span>}
                          {wh.category && <span>• {wh.category}</span>}
                          {wh.storageCell && <span className="text-emerald-700 font-bold">• Ячейка {wh.storageCell}</span>}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        {wh.source === 'warehouse' ? (
                          <span className={`px-2 py-0.5 rounded-lg font-mono font-bold text-[11px] ${freeQty > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                            Своб: {freeQty} {wh.unit || 'шт'}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold">Справочник</span>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {selectedReplacement?.source === 'warehouse' && (
              <label className="flex items-center gap-2 p-3 rounded-2xl bg-cyan-50/70 border border-cyan-200 cursor-pointer text-xs font-bold text-cyan-950">
                <input
                  type="checkbox"
                  checked={deductReplacementFromStock}
                  onChange={(e) => setDeductReplacementFromStock(e.target.checked)}
                  className="w-4 h-4 rounded text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                />
                <span>
                  Списать заменяемый товар ({replaceModalItem.quantity} {selectedReplacement.unit || 'шт'}) со склада и зафиксировать в журнале движения
                </span>
              </label>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReplaceModalItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={!selectedReplacement || isApplyingReplace}
                onClick={handleConfirmReplaceItem}
                className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-40 text-white font-black text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{isApplyingReplace ? 'Сохранение...' : 'Заменить позицию'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACTION 2 MODAL: Edit Required Quantity (including 0) */}
      {editQtyModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setEditQtyModalItem(null)}>
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 animate-scale-in" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 font-black text-slate-900 text-base">
                <SlidersHorizontal className="w-5 h-5 text-amber-600" />
                <span>Изменить требуемое количество</span>
              </div>
              <button type="button" onClick={() => setEditQtyModalItem(null)} className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-black text-slate-900 text-xs">{editQtyModalItem.name}</div>
              <div className="text-[11px] text-slate-500 font-mono">
                Текущее требуемое: <strong>{editQtyModalItem.quantity} {editQtyModalItem.unit || 'шт'}</strong>
                {editQtyModalItem.originalQuantity !== undefined && editQtyModalItem.originalQuantity !== editQtyModalItem.quantity && (
                  <span> • Исходно по файлу: <strong>{editQtyModalItem.originalQuantity}</strong></span>
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Новое требуемое количество ({editQtyModalItem.unit || 'шт'}):
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  autoFocus
                  value={editQtyValue}
                  onChange={(e) => setEditQtyValue(e.target.value)}
                  className="w-32 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-black text-slate-900 text-sm focus:ring-2 focus:ring-amber-500 outline-none"
                />

                <button
                  type="button"
                  onClick={() => setEditQtyValue('0')}
                  className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-xs cursor-pointer"
                >
                  Поставить 0
                </button>

                {editQtyModalItem.originalQuantity !== undefined && (
                  <button
                    type="button"
                    onClick={() => setEditQtyValue(String(editQtyModalItem.originalQuantity))}
                    className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                  >
                    Вернуть {editQtyModalItem.originalQuantity}
                  </button>
                )}
              </div>
              <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
                При установке <strong>0</strong> строка останется видимой в спецификации с пометкой изменения, чтобы комплектовщик видел, что позиция была скорректирована.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditQtyModalItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmEditQty}
                className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Сохранить количество</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ACTION 3 MODAL: Split into Segments ("Отрезки") */}
      {segmentsModalItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setSegmentsModalItem(null)}>
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 shadow-2xl border border-slate-200 space-y-4 animate-scale-in" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 font-black text-slate-900 text-base">
                <Scissors className="w-5 h-5 text-purple-600" />
                <span>Закомплектовать отрезками</span>
              </div>
              <button type="button" onClick={() => setSegmentsModalItem(null)} className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-purple-50/70 border border-purple-200 space-y-1">
              <div className="font-black text-slate-900 text-xs">{segmentsModalItem.name}</div>
              <div className="text-[11px] text-purple-900">
                Позиция будет разбита на отдельные строки (<strong>1 отрезок = 1 место</strong>), чтобы каждый кусок столешницы, стеновой панели или профиля упаковать под своей этикеткой.
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                На сколько отрезков (отдельных мест) разбить?
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={2}
                  max={30}
                  value={segmentsCount}
                  onChange={(e) => handleSegmentsCountChange(parseInt(e.target.value, 10))}
                  className="w-24 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-black text-slate-900 text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                />
                {[2, 3, 4, 5].map(n => (
                  <button
                    type="button"
                    key={n}
                    onClick={() => handleSegmentsCountChange(n)}
                    className={`px-3 py-2 rounded-xl font-bold text-xs cursor-pointer ${
                      segmentsCount === n ? 'bg-purple-600 text-white' : 'bg-slate-100 hover:bg-purple-50 text-slate-700'
                    }`}
                  >
                    {n} шт.
                  </button>
                ))}
              </div>
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {segmentLabels.map((lbl, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <span className="w-6 text-right font-mono font-bold text-xs text-slate-400">#{idx + 1}</span>
                  <input
                    type="text"
                    value={lbl}
                    onChange={(e) => setSegmentLabels(prev => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                    className="flex-1 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-purple-500 outline-none"
                  />
                  <span className="text-[10px] font-mono text-purple-700 font-bold shrink-0">1 отрезок</span>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setSegmentsModalItem(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmSegmentsSplit}
                className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-black text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Scissors className="w-4 h-4" />
                <span>Разбить на {segmentsCount} отрезков</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Move Hardware Item Modal */}
      {moveHardwareModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl border border-slate-200 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2 font-black text-slate-900 text-base">
                <ArrowRightLeft className="w-5 h-5 text-cyan-600" />
                <span>Перемещение фурнитуры</span>
              </div>
              <button
                type="button"
                onClick={() => setMoveHardwareModal(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-1">
              <div className="text-[10px] text-slate-400 font-bold uppercase">Позиция</div>
              <div className="font-black text-slate-900 text-xs sm:text-sm">{moveHardwareModal.hardwareName}</div>
              <div className="text-[11px] text-slate-500 flex items-center gap-2">
                <span>Из коробки: <strong className="text-slate-800">{moveHardwareModal.sourcePkgName}</strong></span>
                <span>В коробке: <strong className="text-cyan-700 font-mono font-bold">{moveHardwareModal.currentQty} {moveHardwareModal.hardwareUnit}</strong></span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Количество для перемещения ({moveHardwareModal.hardwareUnit}):
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={moveHardwareModal.currentQty}
                  value={moveHardwareQty}
                  onChange={(e) => setMoveHardwareQty(Math.max(1, Math.min(moveHardwareModal.currentQty, parseInt(e.target.value) || 1)))}
                  className="w-24 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 font-mono font-bold text-slate-900 text-xs focus:ring-2 focus:ring-cyan-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setMoveHardwareQty(moveHardwareModal.currentQty)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-cyan-50 text-cyan-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  Все ({moveHardwareModal.currentQty})
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Куда переместить:</label>
              <select
                value={moveHardwareTargetPkgId}
                onChange={(e) => setMoveHardwareTargetPkgId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-xs text-slate-900 focus:ring-2 focus:ring-cyan-500 outline-none cursor-pointer"
              >
                <optgroup label="Существующие коробки с фурнитурой">
                  {kittingPackages
                    .filter(p => p.id !== moveHardwareModal.sourcePkgId)
                    .map(p => (
                      <option key={p.id} value={p.id}>
                        Место №{p.packageNumber}: {p.name} ({p.code})
                      </option>
                    ))}
                </optgroup>
                <optgroup label="Другие варианты">
                  <option value="draft">В текущий черновик (Место №{nextNumber})</option>
                  <option value="unpack">Вернуть в неупакованный остаток</option>
                </optgroup>
              </select>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setMoveHardwareModal(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() =>
                  handleMoveHardwareItem(
                    moveHardwareModal.sourcePkgId,
                    moveHardwareTargetPkgId,
                    moveHardwareModal.hardwareId,
                    moveHardwareQty
                  )
                }
                className="px-5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-black text-xs shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Подтвердить</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Label Reprint Alert Modal */}
      {reprintAlert && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 shadow-2xl border-2 border-amber-400 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-black text-slate-900 text-base">Содержимое места изменено — перепечатайте этикетку</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">{reprintAlert.message}</p>
              </div>
            </div>

            <div className="space-y-2">
              {reprintAlert.packages.map(pkg => (
                <div key={pkg.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-black text-slate-900 truncate">
                      Место №{pkg.packageNumber}: {pkg.name}
                    </div>
                    <div className="text-[10px] text-slate-500 font-mono truncate">{pkg.code}</div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPrintPkg(pkg);
                        setShowPrintModal(true);
                      }}
                      className="px-2.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                      title="Предпросмотр и печать"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (autoPrintDirect) {
                          printPackageLabelDirect(order, pkg, existingPackages.length, settings?.packageLabelSettings);
                          setFeedbackMsg(`Новая этикетка для Места №${pkg.packageNumber} отправлена на печать!`);
                          setTimeout(() => setFeedbackMsg(null), 3000);
                        } else {
                          setSelectedPrintPkg(pkg);
                          setShowPrintModal(true);
                        }
                      }}
                      className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm transition-all cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Печать №{pkg.packageNumber}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setReprintAlert(null)}
                className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
              >
                Закрыть
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print Modal */}
      {selectedPrintPkg && (
        <PackageLabelPrintModal
          order={order}
          pkg={selectedPrintPkg}
          totalPackagesCount={existingPackages.length}
          settings={settings?.packageLabelSettings}
          isOpen={showPrintModal}
          onClose={() => {
            setShowPrintModal(false);
            setSelectedPrintPkg(null);
          }}
        />
      )}

      {/* File-to-Order Mismatch Confirmation Modal */}
      <OrderMismatchConfirmModal
        mismatchInfo={pendingMismatchUpload?.check || null}
        onCancel={() => setPendingMismatchUpload(null)}
        onConfirm={async () => {
          const pending = pendingMismatchUpload;
          setPendingMismatchUpload(null);
          if (pending) {
            await processVerifiedKittingFile(pending.file);
          }
        }}
      />
    </div>
  );
};
