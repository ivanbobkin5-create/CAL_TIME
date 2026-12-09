import React, { useState, useEffect, useRef } from 'react';
import JSZip from 'jszip';
import { 
  FileText, 
  Upload, 
  X, 
  Printer, 
  Check, 
  ExternalLink, 
  Scan, 
  QrCode, 
  Scissors, 
  Layers, 
  Factory, 
  AlertTriangle, 
  CheckCircle2, 
  Search, 
  Volume2, 
  Tag, 
  Sparkles, 
  ChevronRight, 
  AlertCircle,
  Play,
  RotateCcw,
  Box,
  Eye,
  Cpu,
  Lock,
  Package,
  PackageCheck,
  Wrench,
  ShieldAlert
} from 'lucide-react';
import { ProductionOrder, ProductionStageId, ERPCompanySettings, ERPNoteRule, ERPEmployee } from '../types';
import { parseBirkaFile, BirkaParseResult, BirkaDetail, consolidateDetails } from '../utils/birkaParser';
import { parseHardwareFile } from '../utils/hardwareParser';
import { formatDeadlineDate, speakText, matchDetailToScannedCode, normalizeBarcodeScan, cleanRawScannedString, cleanOrderNumber, extractBitrixDealId, getBitrixDealUrl } from '../utils';
import { detailRequiresPrisadka, analyzeOrderRequirements, applyOrderRequirementsAnalysis } from '../utils/stageReadiness';
import { FinishedPartNoticeModal } from '../components/FinishedPartNoticeModal';
import { OrderClientPrivacyModal } from '../components/OrderClientPrivacyModal';
import { HardwareSpecificationModal } from '../components/HardwareSpecificationModal';
import { AssemblyFileModal } from '../components/AssemblyFileModal';
import { ReportDefectModal } from '../components/ReportDefectModal';
import { CNC3DDrillViewerModal } from '../components/CNC3DDrillViewerModal';
import { checkFileMatchesOrder, FileOrderCheckResult } from '../utils/fileOrderValidator';
import { OrderMismatchConfirmModal } from '../components/OrderMismatchConfirmModal';

interface ERPOrderDetailsModalProps {
  order: ProductionOrder;
  settings?: ERPCompanySettings;
  currentUser?: any;
  companyId?: string;
  onClose: () => void;
  onUpdateOrder: (updatedOrder: ProductionOrder) => void;
  onUpdateOrderStatus: (orderId: string, nextStage: ProductionStageId) => void;
}

// Audio beep feedback synthesizer
const playSoundEffect = (type: 'success' | 'alert' | 'error' = 'success') => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    if (type === 'success') {
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.12);
    } else if (type === 'alert') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(1174.66, ctx.currentTime + 0.2); // D6
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.22);
    } else {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, ctx.currentTime);
      gain.gain.setValueAtTime(0.2, ctx.currentTime);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    }
  } catch (e) {
    // ignore
  }
};

export const ERPOrderDetailsModal: React.FC<ERPOrderDetailsModalProps> = ({
  order,
  settings,
  currentUser,
  companyId,
  onClose,
  onUpdateOrder,
  onUpdateOrderStatus
}) => {
  const employeeName = currentUser?.employeeName || currentUser?.name || currentUser?.displayName || 'Сотрудник';
  const employeeId = currentUser?.employeeId || currentUser?.id || currentUser?.uid || 'unknown';
  const employeeRole = currentUser?.role || currentUser?.productionRole || 'Сотрудник цеха';

  // Real-time Presence Heartbeat
  useEffect(() => {
    if (!order?.id || !employeeName) return;

    const sendHeartbeat = async () => {
      try {
        const compId = companyId || window.location.pathname.split('/')[2] || 'default';
        await fetch(`/api/erp/${compId}/orders/${order.id}/presence`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            employeeId,
            employeeName,
            role: employeeRole,
            stageId: order.currentStage || ''
          })
        });
      } catch (e) {
        console.warn("Presence heartbeat failed:", e);
      }
    };

    // Send immediately on mount
    sendHeartbeat();

    // Repeat every 3.5 seconds
    const interval = setInterval(sendHeartbeat, 3500);

    return () => clearInterval(interval);
  }, [order?.id, employeeName, employeeId, employeeRole, order.currentStage, companyId]);

  const [activeTab, setActiveTab] = useState<'card' | 'scanner'>('card');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showHardwareModal, setShowHardwareModal] = useState(false);
  const [showAssemblyModal, setShowAssemblyModal] = useState(false);
  const [defectTargetDetail, setDefectTargetDetail] = useState<any | null>(null);
  const [active3DDrillDetail, setActive3DDrillDetail] = useState<any | null>(null);

  // Material & Scanning state
  const [selectedMaterial, setSelectedMaterial] = useState<string>('');
  const [scanInput, setScanInput] = useState<string>('');
  const [searchPartsQuery, setSearchPartsQuery] = useState<string>('');
  const [operatorInstructionAlert, setOperatorInstructionAlert] = useState<{
    labelNumber: string;
    partName: string;
    instruction: string;
    color?: string;
  } | null>(null);

  const [finishedPartNotice, setFinishedPartNotice] = useState<{
    isOpen: boolean;
    labelNumber: string;
    partName: string;
    materialName?: string;
  } | null>(null);

  const [scanErrorMsg, setScanErrorMsg] = useState<string | null>(null);
  const [pendingMismatchUpload, setPendingMismatchUpload] = useState<{
    check: FileOrderCheckResult;
    proceed: () => Promise<void>;
  } | null>(null);
  const scannerInputRef = useRef<HTMLInputElement | null>(null);
  const barcodeBufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);
  const bufferTimeoutRef = useRef<any>(null);

  // Available Note Rules from settings
  const noteRules: ERPNoteRule[] = settings?.noteRules || [
    { id: '1', pattern: '4-8-36', instruction: 'Данной детали требуется паз, см. чертеж', color: 'amber' },
    { id: '2', pattern: 'паз', instruction: 'Требуется выборка паза под заднюю стенку / ХДФ', color: 'blue' },
    { id: '3', pattern: 'петл', instruction: 'Присадка под петли на сверлильно-присадочном станке', color: 'purple' }
  ];

  // Initialize selected material when opening scanner
  useEffect(() => {
    if (order.birkaData?.materialGroups && order.birkaData.materialGroups.length > 0) {
      if (!selectedMaterial) {
        setSelectedMaterial(order.birkaData.materialGroups[0].materialName);
      }
    }
  }, [order.birkaData, selectedMaterial]);

  // Auto-focus physical scanner input
  useEffect(() => {
    if (activeTab === 'scanner') {
      const timer = setTimeout(() => {
        scannerInputRef.current?.focus();
      }, 150);
      return () => clearTimeout(timer);
    }
  }, [activeTab, selectedMaterial]);

  // Helper to match part note against note rules
  const getMatchedNoteRule = (notes?: string, partName?: string): ERPNoteRule | null => {
    if (!notes && !partName) return null;
    const textToMatch = `${notes || ''} ${partName || ''}`.toLowerCase();
    for (const rule of noteRules) {
      if (rule.pattern && textToMatch.includes(rule.pattern.toLowerCase())) {
        return rule;
      }
    }
    return null;
  };

  const executeVerifiedBirkaUpload = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);

    try {
      const parseRes = await parseBirkaFile(file, settings?.birkaColumnMapping, settings?.birkaEncodingPreference);
      if (parseRes.details.length === 0) {
        throw new Error('Файл не содержит распознанных деталей или пуст');
      }

      const nowTimestamp = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' ' + new Date().toLocaleDateString('ru-RU');
      const partsWithDrilling = parseRes.details.filter(d => (d.holesCount || 0) > 0 || (d.cncPattern?.grooves?.length || 0) > 0).length;

      let autoAssemblyData = order.assemblyFileData;
      if (parseRes.isUnifiedBazisXml && parseRes.projectMeta?.modulesList && parseRes.projectMeta.modulesList.length > 0 && !order.assemblyFileData) {
        const modLines = [
          `Проект: ${parseRes.projectMeta.projectName || order.projectName || ''}`,
          `Заказ: ${parseRes.projectMeta.orderNumber || order.orderNumber || ''}`,
          `Артикул: ${parseRes.projectMeta.article || '—'}`,
          `Всего модулей (сборочных единиц): ${parseRes.projectMeta.modulesCount || parseRes.projectMeta.modulesList.length}`,
          `------------------------------------------------------------`,
          ...parseRes.projectMeta.modulesList.map(m =>
            `Поз. ${m.code} | ${m.name} | Габариты (Ш×В×Г): ${m.width}×${m.height}×${m.depth} мм | Деталей: ${m.partsCount} шт.`
          )
        ];
        autoAssemblyData = {
          fileName: `${parseRes.fileName} (Модули сборки)`,
          fileSize: file.size,
          uploadedAt: nowTimestamp,
          fileContent: modLines.join('\n')
        };
      }

      const rawUpdated: ProductionOrder = {
        ...order,
        totalAreaM2: parseRes.totalAreaM2,
        totalEdgeM: parseRes.totalEdgeMeters,
        partsCount: parseRes.totalPartsCount,
        birkaData: {
          fileName: parseRes.fileName,
          fileHash: parseRes.fileHash,
          uploadedAt: nowTimestamp,
          isUnifiedBazisXml: parseRes.isUnifiedBazisXml,
          projectMeta: parseRes.projectMeta,
          details: parseRes.details,
          materialGroups: parseRes.materialGroups,
          allEdges: parseRes.allEdges
        },
        ...(parseRes.extractedHardware && parseRes.extractedHardware.items.length > 0
          ? {
              hardwareData: {
                fileName: `${parseRes.fileName} (Авто из XML)`,
                fileHash: parseRes.fileHash,
                uploadedAt: nowTimestamp,
                items: parseRes.extractedHardware.items,
                totalItemsCount: parseRes.extractedHardware.totalItemsCount,
                totalQuantity: parseRes.extractedHardware.totalQuantity,
                categoriesSummary: parseRes.extractedHardware.categoriesSummary
              }
            }
          : {}),
        ...(parseRes.isUnifiedBazisXml && partsWithDrilling > 0
          ? {
              cncFilesData: {
                uploadedAt: `${nowTimestamp} (из XML)`,
                totalFilesCount: partsWithDrilling,
                files: parseRes.details
                  .filter(d => (d.holesCount || 0) > 0 || (d.cncPattern?.grooves?.length || 0) > 0)
                  .map(d => ({
                    fileName: `${d.labelNumber}_${d.name}.xml`,
                    fileText: `BAZIS_XML_PATTERN:${d.labelNumber}`
                  }))
              }
            }
          : {}),
        ...(autoAssemblyData ? { assemblyFileData: autoAssemblyData } : {})
      };

      const { updatedOrder } = applyOrderRequirementsAnalysis(rawUpdated, settings);

      onUpdateOrder(updatedOrder);
      playSoundEffect('success');
      if (parseRes.materialGroups.length > 0) {
        setSelectedMaterial(parseRes.materialGroups[0].materialName);
      }
    } catch (err: any) {
      setUploadError(err.message || 'Ошибка чтения файла');
      playSoundEffect('error');
    } finally {
      setIsUploading(false);
    }
  };

  // Upload Birka / Unified Bazis XML File Handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mismatchCheck = await checkFileMatchesOrder(file, order);
    if (mismatchCheck.hasMismatch) {
      setPendingMismatchUpload({
        check: mismatchCheck,
        proceed: () => executeVerifiedBirkaUpload(file)
      });
      return;
    }

    await executeVerifiedBirkaUpload(file);
  };

  const executeVerifiedHardwareUpload = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);

    try {
      const parseRes = await parseHardwareFile(file, settings?.hardwareColumnMapping);
      if (parseRes.items.length === 0) {
        throw new Error('Файл не содержит строк с фурнитурой');
      }

      const rawUpdated: ProductionOrder = {
        ...order,
        hardwareData: {
          fileName: parseRes.fileName,
          fileHash: parseRes.fileHash,
          uploadedAt: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' ' + new Date().toLocaleDateString('ru-RU'),
          items: parseRes.items,
          totalItemsCount: parseRes.totalItemsCount,
          totalQuantity: parseRes.totalQuantity,
          categoriesSummary: parseRes.categoriesSummary
        }
      };

      const { updatedOrder, analysis } = applyOrderRequirementsAnalysis(rawUpdated, settings);

      onUpdateOrder(updatedOrder);
      playSoundEffect('success');
      if (analysis.hasExcludedStages && analysis.notificationText) {
        alert(analysis.notificationText);
      }
    } catch (err: any) {
      setUploadError(err.message || 'Ошибка чтения файла фурнитуры');
      playSoundEffect('error');
    } finally {
      setIsUploading(false);
    }
  };

  // Upload Hardware File Handler
  const handleHardwareUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mismatchCheck = await checkFileMatchesOrder(file, order);
    if (mismatchCheck.hasMismatch) {
      setPendingMismatchUpload({
        check: mismatchCheck,
        proceed: () => executeVerifiedHardwareUpload(file)
      });
      return;
    }

    await executeVerifiedHardwareUpload(file);
  };

  const executeVerifiedAssemblyUpload = async (file: File) => {
    setIsUploading(true);
    setUploadError(null);

    try {
      const isPdfFile = file.name.toLowerCase().endsWith('.pdf') || file.type === 'application/pdf';
      let fileContent = '';

      if (isPdfFile) {
        fileContent = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result as string);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
      } else {
        const textContent = await file.text();
        fileContent = textContent.substring(0, 500000);
      }

      const updatedOrder: ProductionOrder = {
        ...order,
        assemblyFileData: {
          fileName: file.name,
          fileSize: file.size,
          uploadedAt: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' ' + new Date().toLocaleDateString('ru-RU'),
          fileContent: fileContent
        }
      };

      onUpdateOrder(updatedOrder);
      playSoundEffect('success');
    } catch (err: any) {
      setUploadError(err.message || 'Ошибка прикрепления файла Сборки');
      playSoundEffect('error');
    } finally {
      setIsUploading(false);
    }
  };

  // Upload Assembly File Handler
  const handleAssemblyUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mismatchCheck = await checkFileMatchesOrder(file, order);
    if (mismatchCheck.hasMismatch) {
      setPendingMismatchUpload({
        check: mismatchCheck,
        proceed: () => executeVerifiedAssemblyUpload(file)
      });
      return;
    }

    await executeVerifiedAssemblyUpload(file);
  };

  const executeVerifiedCNCUpload = async (filesArray: File[]) => {
    setIsUploading(true);
    setUploadError(null);

    try {
      const extractedFiles: Array<{ fileName: string; fileText: string }> = [];

      for (const file of filesArray) {
        if (file.name.toLowerCase().endsWith('.zip')) {
          const zip = new JSZip();
          const zipContent = await zip.loadAsync(file);

          for (const [relativePath, zipEntry] of Object.entries(zipContent.files)) {
            if (!zipEntry.dir && !relativePath.startsWith('__MACOSX/')) {
              const text = await zipEntry.async('string');
              const entryFileName = relativePath.split('/').pop() || relativePath;
              extractedFiles.push({ fileName: entryFileName, fileText: text });
            }
          }
        } else {
          const text = await file.text();
          extractedFiles.push({ fileName: file.name, fileText: text });
        }
      }

      if (extractedFiles.length === 0) {
        throw new Error('Не удалось извлечь файлы программ ЧПУ');
      }

      const updatedOrder: ProductionOrder = {
        ...order,
        cncFilesData: {
          uploadedAt: new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) + ' ' + new Date().toLocaleDateString('ru-RU'),
          totalFilesCount: extractedFiles.length,
          files: extractedFiles
        }
      };

      onUpdateOrder(updatedOrder);
      playSoundEffect('success');
    } catch (err: any) {
      setUploadError(err.message || 'Ошибка загрузки файлов ЧПУ');
      playSoundEffect('error');
    } finally {
      setIsUploading(false);
    }
  };

  const handleCNCUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputFiles = e.target.files;
    e.target.value = '';
    if (!inputFiles || inputFiles.length === 0) return;

    // Mandatory Birka File Check
    if (!order.birkaData || !order.birkaData.details || order.birkaData.details.length === 0) {
      setUploadError(`⚠️ Сначала загрузите файл бирок! Файлы ЧПУ (G-код) привязываются к деталям из файла бирок заказа №${order.orderNumber}.`);
      playSoundEffect('error');
      return;
    }

    const filesArray = Array.from(inputFiles);
    const mismatchCheck = await checkFileMatchesOrder(filesArray[0], order);
    if (mismatchCheck.hasMismatch) {
      setPendingMismatchUpload({
        check: mismatchCheck,
        proceed: () => executeVerifiedCNCUpload(filesArray)
      });
      return;
    }

    await executeVerifiedCNCUpload(filesArray);
  };

  // Get scanning progress for current stage & material
  const currentStageId = order.currentStage;
  const stageScanning = order.stageScanningProgress?.[currentStageId] || {};
  const currentMaterialScanning = stageScanning[selectedMaterial] || { scannedPartIds: [], isCompleted: false };
  const scannedPartIds = currentMaterialScanning.scannedPartIds || [];

  // Parts for selected material
  const currentMaterialDetails = order.birkaData?.details.filter(d => 
    (d.material || 'Без указания материала') === selectedMaterial
  ) || [];

  // Check if part requires edge
  const partNeedsEdge = (p: BirkaDetail): boolean => {
    return !!(p.edgeL1 || p.edgeL2 || p.edgeW1 || p.edgeW2);
  };

  // Check if material is HDF/DVP
  const isHdfMaterial = (matName: string): boolean => {
    const lower = matName.toLowerCase();
    return lower.includes('хдф') || lower.includes('двп') || lower.includes('3мм') || lower.includes('3 мм');
  };

  // Check if material requires processing for current stage
  const materialRequiresStage = (matName: string, stageId: ProductionStageId, details: BirkaDetail[]): boolean => {
    if (stageId === 'cnc') {
      // HDF / DVP does NOT need CNC
      if (isHdfMaterial(matName)) return false;
    }
    if (stageId === 'edging') {
      // Check if ANY part in this material requires edging
      const anyEdge = details.some(d => partNeedsEdge(d));
      if (!anyEdge) return false;
    }
    return true;
  };

  // Auto-complete check for materials that don't need edging or CNC
  useEffect(() => {
    if (!order.birkaData?.materialGroups) return;

    let needsStateUpdate = false;
    const updatedStageScanning = { ...(order.stageScanningProgress || {}) };
    if (!updatedStageScanning[currentStageId]) {
      updatedStageScanning[currentStageId] = {};
    }

    order.birkaData.materialGroups.forEach(mg => {
      const matName = mg.materialName;
      const matDetails = order.birkaData?.details.filter(d => (d.material || 'Без указания материала') === matName) || [];
      const isReq = materialRequiresStage(matName, currentStageId, matDetails);

      const existingMatScan = updatedStageScanning[currentStageId][matName] || { scannedPartIds: [], isCompleted: false };

      if (!isReq && !existingMatScan.isCompleted) {
        // Auto-complete material for this stage
        const allPartIds = matDetails.map(d => d.id);
        updatedStageScanning[currentStageId][matName] = {
          scannedPartIds: allPartIds,
          isCompleted: true
        };
        needsStateUpdate = true;
      }
    });

    if (needsStateUpdate) {
      onUpdateOrder({
        ...order,
        stageScanningProgress: updatedStageScanning
      });
    }
  }, [currentStageId, order.birkaData]);

  // Handle Scanning a Part
  const handleScanCode = (codeToScan: string) => {
    // 1. Immediately reset input and buffer so subsequent scans never concatenate (no doubling)
    setScanInput('');
    barcodeBufferRef.current = '';
    if (scannerInputRef.current) {
      scannerInputRef.current.value = '';
    }

    setScanErrorMsg(null);
    const cleanCode = cleanRawScannedString(codeToScan);
    if (!cleanCode) {
      scannerInputRef.current?.focus();
      return;
    }

    const template = settings?.birkaQrFormatTemplate;
    const orderNum = order.orderNumber || '';

    const allOrderDetails = order.birkaData?.details || [];

    if (allOrderDetails.length === 0) {
      setScanErrorMsg(`В заказе отсутствуют детали спецификации бирок`);
      playSoundEffect('error');
      return;
    }

    // Find part matching using universal search across all details
    const foundPart = allOrderDetails.find(d => 
      matchDetailToScannedCode(cleanCode, d, template, orderNum, settings?.birkaQrMatchingMode)
    );

    if (!foundPart) {
      setScanErrorMsg(`Деталь с кодом "${cleanCode}" не найдена в списке заказа №${order.orderNumber || ''}`);
      playSoundEffect('error');
      setScanInput('');
      if (scannerInputRef.current) {
        scannerInputRef.current.value = '';
        scannerInputRef.current.focus();
      }
      return;
    }

    const targetMaterial = foundPart.material || 'Без указания материала';
    if (selectedMaterial !== targetMaterial) {
      setSelectedMaterial(targetMaterial);
    }

    const targetMaterialDetails = allOrderDetails.filter(d => (d.material || 'Без указания материала') === targetMaterial);
    const effectiveStageDetails = currentStageId === 'edging' 
      ? targetMaterialDetails.filter(d => (d.edgeL1 || d.edgeL2 || d.edgeW1 || d.edgeW2)) 
      : targetMaterialDetails;

    // Check if this part doesn't need edging on the edging stage
    if (currentStageId === 'edging' && !(foundPart.edgeL1 || foundPart.edgeL2 || foundPart.edgeW1 || foundPart.edgeW2)) {
      playSoundEffect('success');
      speakText('Деталь без кромки');
      setScanErrorMsg(`ℹ️ Деталь №${foundPart.labelNumber} (${foundPart.name}) не требует кромления на этом участке.`);
      return;
    }

    const currentMatScannedIds = order.stageScanningProgress?.[currentStageId]?.[targetMaterial]?.scannedPartIds || [];

    // Check if already scanned
    if (currentMatScannedIds.includes(foundPart.id)) {
      setScanErrorMsg(`Деталь №${foundPart.labelNumber} ("${foundPart.name}") уже была просканирована ранее`);
      playSoundEffect('alert');
      setScanInput('');
      if (scannerInputRef.current) {
        scannerInputRef.current.value = '';
        scannerInputRef.current.focus();
      }
      return;
    }

    // Mark as scanned
    const newScannedIds = [...currentMatScannedIds, foundPart.id];
    const isAllScanned = effectiveStageDetails.length > 0
      ? effectiveStageDetails.every(d => newScannedIds.includes(d.id))
      : newScannedIds.length >= targetMaterialDetails.length;

    const updatedStageScanning = { ...(order.stageScanningProgress || {}) };
    if (!updatedStageScanning[currentStageId]) {
      updatedStageScanning[currentStageId] = {};
    }
    updatedStageScanning[currentStageId][targetMaterial] = {
      scannedPartIds: newScannedIds,
      isCompleted: isAllScanned
    };

    onUpdateOrder({
      ...order,
      stageScanningProgress: updatedStageScanning
    });

    if (currentStageId === 'edging') {
      const needsPrisadka = detailRequiresPrisadka(foundPart, settings);
      if (!needsPrisadka) {
        speakText('Готовая деталь');
        setFinishedPartNotice({
          isOpen: true,
          labelNumber: foundPart.labelNumber,
          partName: foundPart.name,
          materialName: targetMaterial
        });
      }
    }

    // Check for note rules matched
    const matchedRule = getMatchedNoteRule(foundPart.notes, foundPart.name);
    if (matchedRule) {
      playSoundEffect('alert');
      setOperatorInstructionAlert({
        labelNumber: foundPart.labelNumber,
        partName: foundPart.name,
        instruction: matchedRule.instruction,
        color: matchedRule.color
      });
    } else {
      playSoundEffect('success');
    }

    setScanInput('');
    if (scannerInputRef.current) {
      scannerInputRef.current.value = '';
      scannerInputRef.current.focus();
    }
  };

  // Global Barcode & QR Scanner Listener for Modal
  useEffect(() => {
    if (activeTab !== 'scanner') return;

    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const target = e.target as HTMLElement | null;
      const isScannerInput = target === scannerInputRef.current || activeEl === scannerInputRef.current;

      const isOtherInput = (target && (
        (target.tagName === 'INPUT' && target !== scannerInputRef.current) ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      )) || (activeEl && (
        (activeEl.tagName === 'INPUT' && activeEl !== scannerInputRef.current) ||
        activeEl.tagName === 'TEXTAREA' ||
        activeEl.tagName === 'SELECT' ||
        activeEl.isContentEditable
      ));

      if (isOtherInput) return;

      if (e.key === 'Enter') {
        const rawCode = isScannerInput
          ? (scanInput.trim() || (scannerInputRef.current?.value || '').trim())
          : (barcodeBufferRef.current.trim() || scanInput.trim() || (scannerInputRef.current?.value || '').trim());
        const bufferedCode = normalizeBarcodeScan(rawCode);
        if (bufferedCode) {
          e.preventDefault();
          barcodeBufferRef.current = '';
          handleScanCode(bufferedCode);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (isScannerInput) {
          return;
        }

        const now = Date.now();
        if (now - lastKeyTimeRef.current > 1200) {
          barcodeBufferRef.current = '';
        }
        lastKeyTimeRef.current = now;

        barcodeBufferRef.current += e.key;

        setScanInput(barcodeBufferRef.current);
        scannerInputRef.current?.focus();

        if (bufferTimeoutRef.current) {
          clearTimeout(bufferTimeoutRef.current);
        }
        bufferTimeoutRef.current = setTimeout(() => {
          barcodeBufferRef.current = '';
        }, 1500);
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleGlobalKeyDown, true);
      if (bufferTimeoutRef.current) clearTimeout(bufferTimeoutRef.current);
    };
  }, [
    activeTab,
    scanInput, 
    selectedMaterial, 
    currentMaterialDetails, 
    order, 
    currentStageId, 
    scannedPartIds
  ]);

  // Total stage completion status
  const allMaterialGroups = order.birkaData?.materialGroups || [];
  const isAllStageMaterialsCompleted = allMaterialGroups.length > 0 && allMaterialGroups.every(mg => {
    const matDetails = order.birkaData?.details.filter(d => (d.material || 'Без указания материала') === mg.materialName) || [];
    const isReq = materialRequiresStage(mg.materialName, currentStageId, matDetails);
    if (!isReq) return true;

    const matScan = order.stageScanningProgress?.[currentStageId]?.[mg.materialName];
    return matScan?.isCompleted || (matScan?.scannedPartIds?.length || 0) >= matDetails.length;
  });

  // Stage names dictionary
  const stageNames: Record<ProductionStageId, string> = {
    queue: 'Очередь запуска',
    cutting: 'Участок раскроя (Распил)',
    edging: 'Участок кромкооблицовки',
    cnc: 'Участок присадки ЧПУ',
    facades: 'Фасадный участок',
    assembly: 'Участок сборки',
    kitting: 'Участок комплектовки',
    qc: 'Контроль ОТК',
    packing: 'Участок упаковки',
    ready: 'Готово к отгрузке',
    shipping: 'Отгрузка водителю'
  };

  const nextStageMap: Record<ProductionStageId, ProductionStageId | null> = {
    queue: 'cutting',
    cutting: 'edging',
    edging: 'cnc',
    cnc: 'facades',
    facades: 'assembly',
    assembly: 'kitting',
    kitting: 'qc',
    qc: 'packing',
    packing: 'ready',
    ready: 'shipping',
    shipping: null
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-5xl w-full p-6 shadow-2xl border border-slate-100 max-h-[92vh] flex flex-col my-auto">
        
        {/* Modal Top Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 shrink-0 gap-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center font-bold shrink-0">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-lg font-black text-slate-900">
                  Заказ №{cleanOrderNumber(order.orderNumber, order.id)}
                </h3>

                <a
                  href={getBitrixDealUrl(order, settings)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => {
                    e.stopPropagation();
                    const dealUrl = getBitrixDealUrl(order, settings);
                    if (dealUrl === '#') {
                      e.preventDefault();
                      const dealId = extractBitrixDealId(order);
                      const val = prompt('Введите URL или ID сделки в Битрикс24:', dealId || '');
                      if (val) {
                        const url = val.startsWith('http') ? val : `https://b24.ru/crm/deal/details/${val}/`;
                        onUpdateOrder({
                          ...order,
                          bitrixUrl: url,
                          bitrixDealId: val
                        });
                        window.open(url, '_blank');
                      }
                    }
                  }}
                  className="px-2.5 py-0.5 rounded-lg bg-cyan-500 hover:bg-cyan-600 active:bg-cyan-700 text-white font-extrabold text-[11px] shadow-2xs transition-all flex items-center gap-1 shrink-0 cursor-pointer"
                  title="Открыть сделку в Битрикс24"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>B24</span>
                </a>

                <span className="px-2.5 py-0.5 rounded-lg bg-blue-100 text-blue-800 text-xs font-bold font-mono">
                  {stageNames[order.currentStage] || order.currentStage}
                </span>
                {order.birkaData && (
                  <span className="px-2.5 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold flex items-center gap-1">
                    <Check className="w-3 h-3" /> Бирка
                  </span>
                )}
                {order.hardwareData && (
                  <button 
                    onClick={() => setShowHardwareModal(true)}
                    className="px-2.5 py-0.5 rounded-lg bg-cyan-100 hover:bg-cyan-200 text-cyan-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Package className="w-3 h-3" /> Фурнитура ({order.hardwareData.totalItemsCount})
                  </button>
                )}
                {order.assemblyFileData && (
                  <button 
                    onClick={() => setShowAssemblyModal(true)}
                    className="px-2.5 py-0.5 rounded-lg bg-purple-100 hover:bg-purple-200 text-purple-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    <Wrench className="w-3 h-3 text-purple-600" /> Сборка: {order.assemblyFileData.fileName}
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap mb-1">
                <span>Клиент: <strong className="text-slate-800">{order.clientName}</strong></span>
                <span>•</span>
                <span>Проект: <strong className="text-slate-800">{order.projectName}</strong></span>
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(true)}
                  className="px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 text-[11px] font-bold transition-all flex items-center gap-1 cursor-pointer ml-1"
                  title="Просмотр данных клиента и доставки (Битрикс24 / Сборка)"
                >
                  <Eye className="w-3 h-3 text-amber-700" />
                  <span>Данные клиента</span>
                </button>
              </p>

              {/* Active workers indicator */}
              {(() => {
                const activeOthers = (order.activeWorkers || []).filter(w => 
                  w.employeeName.trim().toLowerCase() !== employeeName.trim().toLowerCase()
                );
                if (activeOthers.length === 0) return null;
                return (
                  <div className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 border border-emerald-100 rounded-xl text-xs text-emerald-800 font-medium select-none animate-pulse mt-1 max-w-fit">
                    <span className="relative flex h-2 w-2 shrink-0">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                    <span>С заказом сейчас работают:</span>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {activeOthers.map((w, idx) => (
                        <span key={idx} className="font-bold text-emerald-900 bg-emerald-100/60 px-2 py-0.5 rounded-lg">
                          {w.employeeName} {w.role ? `(${w.role})` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="w-9 h-9 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-2 pt-4 pb-2 border-b border-slate-100 shrink-0">
          <button
            onClick={() => setActiveTab('card')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'card'
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <FileText className="w-4 h-4" /> Маршрутная карта и спецификация
          </button>

          <button
            onClick={() => setActiveTab('scanner')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'scanner'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <QrCode className="w-4 h-4" /> Сканер QR / Выполнение стадии
            {isAllStageMaterialsCompleted && (
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
            )}
          </button>
        </div>

        {/* Modal Body Content */}
        <div className="flex-1 overflow-y-auto py-4 space-y-6">
          
          {/* TAB 1: SPECIFICATION & TECH CARD */}
          {activeTab === 'card' && (
            <div className="space-y-6">
              
              {/* Attached Files & Specifications (Бирки, Фурнитура, Сборка) */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-400">
                  Прикрепленные файлы и спецификации заказа
                </h4>
                
                {order.birkaData?.isUnifiedBazisXml && (
                  <div className="p-3.5 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50 to-indigo-50 border border-emerald-200/80 flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                        <Sparkles className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-xs font-black text-emerald-950">
                          Загружен единый XML-проект Базис-Мебельщик ({order.birkaData.fileName})
                        </div>
                        <div className="text-[11px] text-emerald-800 font-medium">
                          Автоматически распознаны: детали ({order.partsCount} шт.), кромки, точная 3D-присадка ({order.birkaData.projectMeta?.totalHolesCount || 0} отв., пазов: {order.birkaData.projectMeta?.totalGroovesCount || 0}), модули ({order.birkaData.projectMeta?.modulesCount || 0} шт.) и фурнитура ({order.hardwareData?.totalItemsCount || 0} поз.)
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {/* 1. Birka / Unified Bazis XML File Card */}
                  <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 flex flex-col justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0 mt-0.5">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold text-blue-600 uppercase tracking-wider">Единый XML Базис / Бирки</div>
                        <h5 className="font-bold text-slate-900 text-xs truncate">
                          {order.birkaData ? order.birkaData.fileName : 'Спецификация не прикреплена'}
                        </h5>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {order.birkaData ? `Деталей: ${order.birkaData.details.length} поз. (${order.partsCount || 0} шт.)` : '.xml (Базис всё-в-одном), .xlsx, .bir, .csv'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-slate-200/60">
                      <label className="flex-1 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center">
                        <Upload className="w-3 h-3" />
                        <span>{order.birkaData ? 'Заменить XML / Бирки' : '+ Загрузить XML / Бирки'}</span>
                        <input
                          type="file"
                          accept=".xml,.bir,.brx,.csv,.tsv,.txt,.dbf,.zip,.xlsx,.xls"
                          onChange={handleFileUpload}
                          className="hidden"
                          disabled={isUploading}
                        />
                      </label>
                    </div>
                  </div>

                  {/* 2. Hardware Specification Card */}
                  <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 flex flex-col justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-cyan-100 text-cyan-700 flex items-center justify-center shrink-0 mt-0.5">
                        <Package className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold text-cyan-700 uppercase tracking-wider">Ведомость Фурнитуры</div>
                        <h5 className="font-bold text-slate-900 text-xs truncate">
                          {order.hardwareData ? order.hardwareData.fileName : 'Фурнитура не загружена'}
                        </h5>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {order.hardwareData ? `${order.hardwareData.totalItemsCount} поз. (${order.hardwareData.totalQuantity} шт)` : '.xlsx, .csv, .xml'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-slate-200/60">
                      {order.hardwareData && (
                        <button
                          onClick={() => setShowHardwareModal(true)}
                          className="px-2.5 py-1.5 rounded-xl bg-cyan-100 hover:bg-cyan-200 text-cyan-900 font-bold text-[11px] transition-all flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Просмотр</span>
                        </button>
                      )}
                      <label className="flex-1 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center">
                        <PackageCheck className="w-3 h-3" />
                        <span>{order.hardwareData ? 'Заменить' : '+ Загрузить'}</span>
                        <input
                          type="file"
                          accept=".xlsx,.xls,.csv,.tsv,.txt,.xml"
                          onChange={handleHardwareUpload}
                          className="hidden"
                          disabled={isUploading}
                        />
                      </label>
                    </div>
                  </div>

                  {/* 3. Assembly File Card */}
                  <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 flex flex-col justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0 mt-0.5">
                        <Wrench className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold text-purple-700 uppercase tracking-wider">Файл Сборка</div>
                        <h5 className="font-bold text-slate-900 text-xs truncate">
                          {order.assemblyFileData ? order.assemblyFileData.fileName : 'Сборка не загружена'}
                        </h5>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {order.assemblyFileData ? order.assemblyFileData.uploadedAt || 'Загружен' : '.sb, .csv, .pdf, .json, .txt'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-slate-200/60">
                      {order.assemblyFileData && (
                        <button
                          onClick={() => setShowAssemblyModal(true)}
                          className="px-2.5 py-1.5 rounded-xl bg-purple-100 hover:bg-purple-200 text-purple-900 font-bold text-[11px] transition-all flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Просмотр</span>
                        </button>
                      )}
                      <label className="flex-1 px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center">
                        <Wrench className="w-3 h-3" />
                        <span>{order.assemblyFileData ? 'Заменить' : '+ Загрузить'}</span>
                        <input
                          type="file"
                          accept=".sb,.csv,.tsv,.txt,.pdf,.json,.xml,.xlsx,.xls"
                          onChange={handleAssemblyUpload}
                          className="hidden"
                          disabled={isUploading}
                        />
                      </label>
                    </div>
                  </div>

                  {/* 4. CNC / G-Code Programs Card */}
                  <div className="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 flex flex-col justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0 mt-0.5">
                        <Cpu className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold text-indigo-700 uppercase tracking-wider">Программы ЧПУ (G-код)</div>
                        <h5 className="font-bold text-slate-900 text-xs truncate">
                          {order.cncFilesData && order.cncFilesData.totalFilesCount > 0 
                            ? `Загружено ${order.cncFilesData.totalFilesCount} файлов` 
                            : 'ЧПУ не загружен'}
                        </h5>
                        <p className="text-[10px] text-slate-500 mt-0.5">
                          {order.cncFilesData ? order.cncFilesData.uploadedAt || 'Загружены' : '.nc, .mpr, .cix, .gcode, .zip'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-1 border-t border-slate-200/60">
                      <label className="flex-1 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-[11px] transition-all flex items-center justify-center gap-1.5 cursor-pointer text-center">
                        <Cpu className="w-3 h-3" />
                        <span>{order.cncFilesData && order.cncFilesData.totalFilesCount > 0 ? 'Заменить ЧПУ' : '+ Загрузить ЧПУ'}</span>
                        <input
                          type="file"
                          multiple
                          accept=".nc,.mpr,.cix,.gcode,.txt,.zip"
                          onChange={handleCNCUpload}
                          className="hidden"
                          disabled={isUploading}
                        />
                      </label>
                    </div>
                  </div>
                </div>
              </div>

              {uploadError && (
                <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-xs font-bold text-red-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              {/* Metrics Overview Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Площадь деталей</div>
                  <div className="text-lg font-black text-slate-900">{order.totalAreaM2 || 0} м²</div>
                </div>

                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Кромка ПВХ</div>
                  <div className="text-lg font-black text-slate-900">{order.totalEdgeM || 0} п.м.</div>
                </div>

                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Всего деталей</div>
                  <div className="text-lg font-black text-slate-900">{order.partsCount || 0} шт.</div>
                </div>

                <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80">
                  <div className="text-[10px] font-bold text-slate-400 uppercase">Срок отгрузки</div>
                  <div className="text-sm font-black text-red-600">{formatDeadlineDate(order.deadlineDate)}</div>
                </div>
              </div>

              {/* Materials & Sheets Breakdown */}
              {order.birkaData?.materialGroups && order.birkaData.materialGroups.length > 0 && (
                <div className="space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-400">
                    Расход материалов и плитного материала
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {order.birkaData.materialGroups.map((group, gIdx) => (
                      <div key={gIdx} className="p-4 bg-white rounded-2xl border border-slate-200/80 shadow-xs space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs text-slate-900 flex items-center gap-1.5">
                            <Box className="w-4 h-4 text-indigo-600" />
                            {group.materialName}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">
                            ~{group.estimatedSheets || 1} шт. листов
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-xs">
                          <div>
                            <span className="text-[10px] text-slate-400 block uppercase">Количество деталей</span>
                            <span className="font-bold text-slate-900">{group.totalQuantity} шт.</span>
                          </div>
                          <div>
                            <span className="text-[10px] text-slate-400 block uppercase">Общая площадь</span>
                            <span className="font-bold text-slate-900">{group.totalAreaM2} м²</span>
                          </div>
                        </div>

                        {/* Edges summary */}
                        {Object.keys(group.edgesSummary || {}).length > 0 && (
                          <div className="pt-2 border-t border-slate-100 text-[11px]">
                            <span className="text-[10px] text-slate-400 font-bold block uppercase mb-1">Кромка:</span>
                            <div className="flex flex-wrap gap-1.5">
                              {Object.entries(group.edgesSummary).map(([eName, eMeters], eIdx) => (
                                <span key={eIdx} className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold text-[10px]">
                                  {eName}: {Math.round(eMeters * 10) / 10} п.м.
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Complete Parts List */}
              {order.birkaData?.details && order.birkaData.details.length > 0 ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-400">
                      Перечень деталей из бирки ({order.birkaData.details.length} шт)
                    </h4>

                    <div className="relative min-w-[240px]">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        placeholder="Поиск по № детали, наименованию..."
                        value={searchPartsQuery}
                        onChange={(e) => setSearchPartsQuery(e.target.value)}
                        className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-400 font-bold uppercase tracking-wider border-b border-slate-200 text-[10px]">
                          <tr>
                            <th className="px-4 py-3">№ Детали</th>
                            <th className="px-4 py-3">Наименование</th>
                            <th className="px-4 py-3">Размеры (мм)</th>
                            <th className="px-4 py-3">Материал</th>
                            <th className="px-4 py-3 text-center">Кол-во</th>
                            <th className="px-4 py-3 text-center">Кромка L1/L2/W1/W2</th>
                            <th className="px-4 py-3">Примечание / Спец-операции</th>
                            <th className="px-4 py-3 text-right">Действие</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                          {consolidateDetails(order.birkaData.details)
                            .filter(d => 
                              d.labelNumber.toLowerCase().includes(searchPartsQuery.toLowerCase()) ||
                              d.name.toLowerCase().includes(searchPartsQuery.toLowerCase()) ||
                              (d.notes && d.notes.toLowerCase().includes(searchPartsQuery.toLowerCase()))
                            )
                            .map((item, idx) => {
                              const matchedRule = getMatchedNoteRule(item.notes, item.name);
                              const hasEdge = partNeedsEdge(item);

                              let rowBgClass = 'hover:bg-slate-50/80';
                              if (matchedRule) {
                                if (matchedRule.color === 'amber') rowBgClass = 'bg-amber-50/70 hover:bg-amber-100/80 border-l-4 border-amber-500';
                                else if (matchedRule.color === 'blue') rowBgClass = 'bg-blue-50/70 hover:bg-blue-100/80 border-l-4 border-blue-500';
                                else if (matchedRule.color === 'purple') rowBgClass = 'bg-purple-50/70 hover:bg-purple-100/80 border-l-4 border-purple-500';
                                else if (matchedRule.color === 'rose') rowBgClass = 'bg-rose-50/70 hover:bg-rose-100/80 border-l-4 border-rose-500';
                                else if (matchedRule.color === 'emerald') rowBgClass = 'bg-emerald-50/70 hover:bg-emerald-100/80 border-l-4 border-emerald-500';
                              }

                              return (
                                <tr key={item.id || idx} className={`transition-colors ${rowBgClass}`}>
                                  <td className="px-4 py-3 font-mono font-black text-slate-900">
                                    {item.labelNumber}
                                  </td>
                                  <td className="px-4 py-3 font-bold text-slate-900">
                                    {item.name}
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap font-mono text-slate-800">
                                    {item.length} × {item.width} × {item.thickness}
                                  </td>
                                  <td className="px-4 py-3 text-slate-600">
                                    {item.material}
                                  </td>
                                  <td className="px-4 py-3 text-center font-bold text-slate-900">
                                    {item.quantity} шт.
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    {hasEdge ? (
                                      <div className="flex items-center justify-center gap-1 font-mono text-[10px]">
                                        <span className={`px-1.5 py-0.5 rounded ${item.edgeL1 ? 'bg-indigo-100 text-indigo-800 font-bold' : 'text-slate-300'}`}>
                                          L1
                                        </span>
                                        <span className={`px-1.5 py-0.5 rounded ${item.edgeL2 ? 'bg-indigo-100 text-indigo-800 font-bold' : 'text-slate-300'}`}>
                                          L2
                                        </span>
                                        <span className={`px-1.5 py-0.5 rounded ${item.edgeW1 ? 'bg-indigo-100 text-indigo-800 font-bold' : 'text-slate-300'}`}>
                                          W1
                                        </span>
                                        <span className={`px-1.5 py-0.5 rounded ${item.edgeW2 ? 'bg-indigo-100 text-indigo-800 font-bold' : 'text-slate-300'}`}>
                                          W2
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-slate-300 text-[10px] font-semibold">Без кромки</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3">
                                    {matchedRule ? (
                                      <div className="flex flex-col gap-0.5">
                                        <span className="font-bold text-amber-900 flex items-center gap-1 text-[11px]">
                                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                          {matchedRule.instruction}
                                        </span>
                                        {item.notes && item.notes !== matchedRule.pattern && (
                                          <span className="text-[10px] text-slate-500">{item.notes}</span>
                                        )}
                                      </div>
                                    ) : (
                                      <span className="text-slate-500 text-[11px]">{item.notes || '—'}</span>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 text-right">
                                    <div className="flex items-center justify-end gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => setActive3DDrillDetail(item)}
                                        className="px-2.5 py-1 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[11px] border border-indigo-200 transition-colors flex items-center gap-1 cursor-pointer"
                                        title="Открыть 3D схему и чертеж присадки детали"
                                      >
                                        <Factory className="w-3.5 h-3.5 text-indigo-600" />
                                        <span>3D Схема</span>
                                        {(item.holesCount || 0) > 0 && (
                                          <span className="px-1 py-0.2 rounded bg-indigo-200/80 text-indigo-900 text-[9px] font-black">
                                            {item.holesCount}
                                          </span>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDefectTargetDetail(item)}
                                        className="px-2.5 py-1 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] border border-rose-200 transition-colors flex items-center gap-1 cursor-pointer"
                                        title="Зафиксировать брак детали и отправить в переделку"
                                      >
                                        <ShieldAlert className="w-3.5 h-3.5 text-rose-600" />
                                        <span>Брак</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-8 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-center text-slate-400 space-y-2">
                  <FileText className="w-8 h-8 mx-auto text-slate-300" />
                  <p className="text-xs font-bold text-slate-600">К заказу еще не привязан файл деталей / бирка</p>
                  <p className="text-[11px]">Загрузите файл с помощью кнопки выше, чтобы включить сканирование и учет материалов</p>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: PHYSICAL SCANNER & STAGE EXECUTION */}
          {activeTab === 'scanner' && (
            <div className="space-y-6">
              
              {!order.birkaData ? (
                <div className="p-8 bg-amber-50/80 rounded-2xl border border-amber-200 text-center space-y-3">
                  <AlertTriangle className="w-10 h-10 text-amber-600 mx-auto" />
                  <h4 className="font-bold text-amber-900 text-sm">
                    Не загружен файл Бирок для заказа №{order.orderNumber}
                  </h4>
                  <p className="text-xs text-amber-800 max-w-md mx-auto">
                    Чтобы начать сканирование и обработку деталей на станке, сначала загрузите файл бирок (.bir / .csv) на вкладке "Маршрутная карта".
                  </p>
                  <button
                    onClick={() => setActiveTab('card')}
                    className="px-4 py-2 rounded-xl bg-amber-600 text-white font-bold text-xs hover:bg-amber-500 transition-colors cursor-pointer"
                  >
                    Перейти к загрузке бирки
                  </button>
                </div>
              ) : (
                <>
                  {/* Operator Alert Notification Banner for Matched Note Rule */}
                  {operatorInstructionAlert && (
                    <div className={`p-4 rounded-2xl border shadow-md animate-pulse flex items-center justify-between gap-4 ${
                      operatorInstructionAlert.color === 'rose' ? 'bg-rose-100 border-rose-300 text-rose-950' :
                      operatorInstructionAlert.color === 'purple' ? 'bg-purple-100 border-purple-300 text-purple-950' :
                      operatorInstructionAlert.color === 'blue' ? 'bg-blue-100 border-blue-300 text-blue-950' :
                      'bg-amber-100 border-amber-300 text-amber-950'
                    }`}>
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-white/80 flex items-center justify-center shrink-0">
                          <AlertTriangle className="w-6 h-6 text-amber-600" />
                        </div>
                        <div>
                          <div className="text-xs font-black uppercase tracking-wider">
                            Внимание! Инструкция для детали №{operatorInstructionAlert.labelNumber} ("{operatorInstructionAlert.partName}")
                          </div>
                          <div className="text-sm font-bold mt-0.5">
                            👉 {operatorInstructionAlert.instruction}
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => setOperatorInstructionAlert(null)}
                        className="px-3 py-1.5 bg-white/80 hover:bg-white text-slate-800 rounded-xl text-xs font-bold shadow-xs cursor-pointer"
                      >
                        Понятно
                      </button>
                    </div>
                  )}

                  {/* Material Selection Pills */}
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider">
                      1. Выберите обрабатываемый материал:
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                      {order.birkaData.materialGroups?.map((mg) => {
                        const isSelected = selectedMaterial === mg.materialName;
                        const matDetails = order.birkaData?.details.filter(d => (d.material || 'Без указания материала') === mg.materialName) || [];
                        const isReq = materialRequiresStage(mg.materialName, currentStageId, matDetails);
                        
                        const matScan = order.stageScanningProgress?.[currentStageId]?.[mg.materialName];
                        const scannedCount = matScan?.scannedPartIds?.length || 0;
                        const totalCount = matDetails.length;
                        const isDone = !isReq || matScan?.isCompleted || (scannedCount >= totalCount && totalCount > 0);

                        return (
                          <button
                            key={mg.materialName}
                            onClick={() => {
                              setSelectedMaterial(mg.materialName);
                              setScanErrorMsg(null);
                            }}
                            className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                              isSelected
                                ? 'bg-indigo-600 text-white border-indigo-600 shadow-md'
                                : isDone
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                                : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                            }`}
                          >
                            <div className="flex items-center justify-between mb-1">
                              <span className="font-bold text-xs truncate max-w-[180px]">
                                {mg.materialName}
                              </span>
                              {isDone ? (
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  isSelected ? 'bg-emerald-400 text-emerald-950' : 'bg-emerald-200 text-emerald-900'
                                }`}>
                                  {!isReq ? 'Не требуется' : 'Готово (100%)'}
                                </span>
                              ) : (
                                <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  isSelected ? 'bg-indigo-500 text-white' : 'bg-slate-200 text-slate-700'
                                }`}>
                                  {scannedCount} / {totalCount} шт.
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] opacity-80 flex items-center justify-between">
                              <span>{mg.totalAreaM2} м² • ~{mg.estimatedSheets || 1} листов</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active Material Scanner Control Bar */}
                  {selectedMaterial && (
                    <div className="p-5 bg-slate-900 text-white rounded-3xl space-y-4 shadow-xl">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-800">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-2xl bg-indigo-500/20 text-indigo-400 flex items-center justify-center font-bold border border-indigo-500/30">
                            <Scan className="w-5 h-5 animate-pulse" />
                          </div>
                          <div>
                            <div className="text-xs text-slate-400 font-semibold">
                              Режим сканирования: <strong className="text-white">{stageNames[currentStageId]}</strong>
                            </div>
                            <div className="text-sm font-black text-indigo-300">
                              Материал: {selectedMaterial}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <div className="text-[10px] uppercase font-bold text-slate-400">Прогресс сканирования</div>
                            <div className="text-base font-black text-emerald-400">
                              {scannedPartIds.length} из {currentMaterialDetails.length} шт. ({Math.round((scannedPartIds.length / (currentMaterialDetails.length || 1)) * 100)}%)
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Physical Scanner Code Input */}
                      <form 
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleScanCode(scanInput);
                        }}
                        className="flex items-center gap-2"
                      >
                        <div className="relative flex-1">
                          <QrCode className="w-5 h-5 text-indigo-400 absolute left-4 top-1/2 -translate-y-1/2" />
                          <input
                            ref={scannerInputRef}
                            type="text"
                            placeholder="Считайте QR-код на бирке сканером или введите № детали (например: 01.02 или 12)..."
                            value={scanInput}
                            onChange={(e) => setScanInput(e.target.value)}
                            className="w-full pl-12 pr-4 py-3 bg-slate-800 border border-slate-700 text-white placeholder-slate-500 rounded-2xl font-mono text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-slate-800/90 transition-all"
                          />
                        </div>

                        <button
                          type="submit"
                          className="px-6 py-3 bg-indigo-600 hover:bg-indigo-500 text-white rounded-2xl font-bold text-xs transition-all shadow-md cursor-pointer shrink-0"
                        >
                          Отметить деталь
                        </button>
                      </form>

                      {scanErrorMsg && (
                        <div className="p-3 bg-red-900/60 border border-red-700 text-red-200 rounded-2xl text-xs font-bold flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
                          <span>{scanErrorMsg}</span>
                        </div>
                      )}

                      {/* Scanning Checklist Table for Selected Material */}
                      <div className="bg-slate-800/80 rounded-2xl border border-slate-700/80 overflow-hidden">
                        <div className="p-3 bg-slate-800/90 text-xs font-bold text-slate-300 border-b border-slate-700 flex items-center justify-between">
                          <span>Детали данного материала ({currentMaterialDetails.length} шт)</span>
                          <span className="text-[10px] text-slate-400 font-normal">Зеленой галкой отмечены готовые детали</span>
                        </div>

                        <div className="max-h-60 overflow-y-auto">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-slate-900/80 text-slate-400 text-[10px] font-bold uppercase border-b border-slate-700">
                              <tr>
                                <th className="px-4 py-2.5">Статус</th>
                                <th className="px-4 py-2.5">№ Детали</th>
                                <th className="px-4 py-2.5">Наименование</th>
                                <th className="px-4 py-2.5">Размеры</th>
                                <th className="px-4 py-2.5">Кромка</th>
                                <th className="px-4 py-2.5">Примечание</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-700/60 font-medium">
                              {currentMaterialDetails.map((part) => {
                                const isScanned = scannedPartIds.includes(part.id);
                                const needsEdge = partNeedsEdge(part);
                                const matchedRule = getMatchedNoteRule(part.notes, part.name);

                                return (
                                  <tr 
                                    key={part.id} 
                                    className={`transition-colors ${
                                      isScanned ? 'bg-emerald-950/40 text-emerald-200' : 'text-slate-300 hover:bg-slate-700/40'
                                    }`}
                                  >
                                    <td className="px-4 py-2.5">
                                      {isScanned ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[10px]">
                                          <Check className="w-3 h-3 stroke-[3]" /> Готово
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-700 text-slate-400 font-bold text-[10px]">
                                          Ожидает
                                        </span>
                                      )}
                                    </td>
                                    <td className="px-4 py-2.5 font-mono font-black text-white">
                                      {part.labelNumber}
                                    </td>
                                    <td className="px-4 py-2.5 font-bold">
                                      {part.name}
                                    </td>
                                    <td className="px-4 py-2.5 font-mono text-slate-400">
                                      {part.length} × {part.width} × {part.thickness}
                                    </td>
                                    <td className="px-4 py-2.5">
                                      {currentStageId === 'edging' && !needsEdge ? (
                                        <span className="text-emerald-400 text-[10px] font-bold">Кромка не требуется</span>
                                      ) : needsEdge ? (
                                        <span className="text-indigo-300 text-[10px] font-mono font-bold">ПВХ</span>
                                      ) : (
                                        <span className="text-slate-500 text-[10px]">Без кромки</span>
                                      )}
                                    </td>
                                    <td className="px-4 py-2.5 text-slate-400 text-[11px]">
                                      {matchedRule ? (
                                        <span className="text-amber-300 font-bold">{matchedRule.instruction}</span>
                                      ) : (
                                        part.notes || '—'
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

        </div>

        {/* Modal Bottom Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-between pt-4 border-t border-slate-100 gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <button 
              onClick={() => window.print()}
              className="px-4 py-2.5 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4" /> Распечатать карту
            </button>
          </div>

          <div className="flex items-center gap-3">
            {nextStageMap[currentStageId] && (
              <button
                disabled={!isAllStageMaterialsCompleted}
                onClick={() => {
                  const nextSt = nextStageMap[currentStageId];
                  if (nextSt) {
                    onUpdateOrderStatus(order.id, nextSt);
                    playSoundEffect('success');
                    onClose();
                  }
                }}
                className={`px-5 py-2.5 rounded-2xl font-bold text-xs transition-all flex items-center gap-2 cursor-pointer ${
                  isAllStageMaterialsCompleted
                    ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-200'
                    : 'bg-slate-100 text-slate-400 opacity-60 cursor-not-allowed'
                }`}
                title={isAllStageMaterialsCompleted ? 'Передать на следующий участок' : 'Сначала завершите сканирование всех деталей текущей стадии'}
              >
                <span>Передать на стадию: {stageNames[nextStageMap[currentStageId]!]}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            )}

            <button
              onClick={onClose}
              className="px-6 py-2.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer transition-colors"
            >
              Закрыть
            </button>
          </div>
        </div>

      </div>

      {/* Finished Part Notice Modal */}
      {finishedPartNotice?.isOpen && (
        <FinishedPartNoticeModal
          isOpen={finishedPartNotice.isOpen}
          labelNumber={finishedPartNotice.labelNumber}
          partName={finishedPartNotice.partName}
          materialName={finishedPartNotice.materialName}
          enabled={settings?.finishedPartNoticeEnabled !== false}
          durationSeconds={settings?.finishedPartNoticeDuration ?? 5}
          onClose={() => setFinishedPartNotice(null)}
        />
      )}

      {/* Order Client Privacy & Delivery Data Modal */}
      <OrderClientPrivacyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
        order={order}
        currentUser={currentUser}
      />

      {/* Hardware Specification Modal */}
      {showHardwareModal && (
        <HardwareSpecificationModal
          order={order}
          isOpen={showHardwareModal}
          onClose={() => setShowHardwareModal(false)}
          onUpdateOrder={(updated) => {
            onUpdateOrder(updated);
          }}
        />
      )}

      {/* Assembly File Modal */}
      {showAssemblyModal && (
        <AssemblyFileModal
          order={order}
          isOpen={showAssemblyModal}
          onClose={() => setShowAssemblyModal(false)}
          onUpdateOrder={(updated) => {
            onUpdateOrder(updated);
          }}
        />
      )}

      {/* Report Defect Modal */}
      {defectTargetDetail && (
        <ReportDefectModal
          isOpen={!!defectTargetDetail}
          order={order}
          detail={defectTargetDetail}
          settings={settings}
          currentUser={currentUser}
          allOrders={[]}
          onClose={() => setDefectTargetDetail(null)}
          onDefectReported={(updatedMainOrder) => {
            onUpdateOrder(updatedMainOrder);
            setDefectTargetDetail(null);
          }}
        />
      )}

      {/* 3D / 2D ESKD CNC Drill Viewer Modal */}
      {active3DDrillDetail && (
        <CNC3DDrillViewerModal
          isOpen={!!active3DDrillDetail}
          onClose={() => setActive3DDrillDetail(null)}
          detail={active3DDrillDetail}
          orderNumber={order.orderNumber}
          orderTitle={order.projectName || order.clientName}
          stageName="Карта присадки и кромления (Базис XML)"
          showOnlyEdgeHolesDefault={settings?.showOnlyEdgeHolesOnDrillViewer ?? false}
        />
      )}

      {/* Order Mismatch Confirmation Modal on File Upload */}
      <OrderMismatchConfirmModal
        mismatchInfo={pendingMismatchUpload?.check || null}
        onCancel={() => setPendingMismatchUpload(null)}
        onConfirm={async () => {
          const item = pendingMismatchUpload;
          setPendingMismatchUpload(null);
          if (item) {
            await item.proceed();
          }
        }}
      />
    </div>
  );
};
