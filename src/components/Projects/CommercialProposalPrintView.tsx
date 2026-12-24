import React, { useRef, useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import QRCode from "qrcode";
import { Phone, User, MessageSquare, Send, CheckCircle2, Image as ImageIcon, Briefcase, FileText, Printer, Download, Paperclip, Loader2, X } from "lucide-react";
import { attachDocumentPdfToBitrix24Deal, isBitrix24ModeActive, resizeBitrix24WindowToContent } from "../../services/bitrix24";
import { buildProjectsSummary } from "../../lib/projectSummary";
import { Bitrix24Modal } from "./Bitrix24Modal";

const sanitizeCssColorForCanvas = (value: string, fallback = "rgb(17, 24, 39)"): string => {
  if (!value || !/(oklch|oklab|lab\(|lch\(|color-mix\(|color\()/i.test(value)) return value;
  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) return fallback;
    ctx.fillStyle = value;
    const resolved = ctx.fillStyle;
    if (resolved && !/(oklch|oklab|lab\(|lch\(|color-mix\(|color\()/i.test(resolved)) {
      return resolved;
    }
  } catch (_) {}
  return fallback;
};

const replaceModernColorFns = (cssText: string): string => {
  if (!cssText || !/(oklch|oklab|color-mix|lch\(|lab\()/i.test(cssText)) return cssText;
  const fnRegex = /(oklch|oklab|color-mix|lch|lab)\(/gi;
  let result = "";
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fnRegex.exec(cssText)) !== null) {
    const start = match.index;
    const fnName = match[1].toLowerCase();
    // Make sure lch/lab isn't part of an identifier like "my-lab("
    if ((fnName === "lch" || fnName === "lab") && start > 0 && /[a-z0-9_-]/i.test(cssText[start - 1])) {
      continue;
    }
    result += cssText.slice(lastIndex, start);
    let i = match.index + match[0].length;
    let depth = 1;
    while (i < cssText.length && depth > 0) {
      if (cssText[i] === "(") depth++;
      else if (cssText[i] === ")") depth--;
      i++;
    }
    const rawCall = cssText.slice(start, i);
    const fallback = fnName === "color-mix" ? "#eef2ff" : "#312e81";
    result += sanitizeCssColorForCanvas(rawCall, fallback);
    lastIndex = i;
    fnRegex.lastIndex = i;
  }

  result += cssText.slice(lastIndex);
  return result;
};

const preloadExternalImagesAsDataUrls = async (rootEl: HTMLElement | null): Promise<Map<string, string>> => {
  const map = new Map<string, string>();
  if (!rootEl) return map;
  const imgs = Array.from(rootEl.querySelectorAll("img"));
  const urls = Array.from(
    new Set(
      imgs
        .map((img) => img.getAttribute("src") || "")
        .filter((src) => /^https?:\/\//i.test(src) && !src.startsWith(window.location.origin))
    )
  );
  await Promise.all(
    urls.map(async (url) => {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        const resp = await fetch(url, { mode: "cors", cache: "no-store", signal: controller.signal });
        clearTimeout(timer);
        if (!resp.ok) return;
        const blob = await resp.blob();
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
          reader.onerror = () => reject(new Error("read error"));
          reader.readAsDataURL(blob);
        });
        if (dataUrl) map.set(url, dataUrl);
      } catch (_) {}
    })
  );
  return map;
};

const withTimeout = <T,>(promise: Promise<T>, ms = 30000): Promise<T> =>
  Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Таймаут формирования PDF")), ms)
    ),
  ]);

const sanitizeClonedDocumentForHtml2Canvas = (
  clonedDoc: Document,
  inlinedImages?: Map<string, string>
) => {
  // Inline and sanitize external <link rel="stylesheet"> rules (Tailwind v4 uses oklch/color-mix)
  // so html2canvas stylesheet parser never fails on CSS Color 4 syntax
  try {
    const collectedCss: string[] = [];
    Array.from(document.styleSheets || []).forEach((sheet) => {
      try {
        const href = sheet.href || "";
        const ownerTag = (sheet.ownerNode as HTMLElement | null)?.tagName;
        if (ownerTag === "LINK" || href) {
          const rules = sheet.cssRules ? Array.from(sheet.cssRules).map((r) => r.cssText).join("\n") : "";
          if (rules) collectedCss.push(replaceModernColorFns(rules));
        }
      } catch (_) {}
    });

    clonedDoc.querySelectorAll('link[rel="stylesheet"]').forEach((linkEl) => {
      if (collectedCss.length > 0) {
        linkEl.remove();
      }
    });

    clonedDoc.querySelectorAll("style").forEach((styleEl) => {
      const css = styleEl.textContent || "";
      if (/(oklch|oklab|color-mix|lch\(|lab\()/i.test(css)) {
        styleEl.textContent = replaceModernColorFns(css);
      }
    });

    if (collectedCss.length > 0) {
      const injected = clonedDoc.createElement("style");
      injected.setAttribute("data-kp-sanitized", "true");
      injected.textContent = collectedCss.join("\n");
      clonedDoc.head.appendChild(injected);
    }
  } catch (_) {}

  try {
    const win = clonedDoc.defaultView;
    const root = clonedDoc.getElementById("kp-capture-root") || clonedDoc.body;

    // Replace pre-fetched external images with safe data URLs & drop broken/unreachable external imgs
    root.querySelectorAll("img").forEach((node) => {
      const img = node as HTMLImageElement;
      const src = img.getAttribute("src") || "";
      if (inlinedImages && inlinedImages.has(src)) {
        img.src = inlinedImages.get(src)!;
        img.removeAttribute("referrerpolicy");
        return;
      }
      if (/^https?:\/\//i.test(src) && !src.startsWith(window.location.origin)) {
        // Unfetchable cross-origin image would fail CORS or taint canvas
        img.remove();
        return;
      }
      if (src.startsWith("data:") || src.startsWith("blob:")) return;
      if (!img.complete || img.naturalWidth === 0) {
        img.remove();
      }
    });

    if (!win) return;
    const allEls = [root, ...Array.from(root.querySelectorAll("*"))];
    allEls.forEach((node) => {
      const el = node as HTMLElement;
      if (!el?.style) return;
      const cs = win.getComputedStyle(el);
      const colorProps: Array<[string, string]> = [
        ["color", "#1f2937"],
        ["backgroundColor", "transparent"],
        ["borderTopColor", "#e5e7eb"],
        ["borderRightColor", "#e5e7eb"],
        ["borderBottomColor", "#e5e7eb"],
        ["borderLeftColor", "#e5e7eb"],
        ["outlineColor", "transparent"],
      ];
      for (const [prop, fallback] of colorProps) {
        const val = (cs as any)[prop];
        if (typeof val === "string" && /(oklch|oklab|lab\(|lch\(|color-mix\(|color\()/i.test(val)) {
          (el.style as any)[prop] = sanitizeCssColorForCanvas(val, fallback);
        }
      }
      if (cs.backgroundImage && /(oklch|oklab|lab\(|lch\(|color-mix\()/i.test(cs.backgroundImage)) {
        el.style.backgroundImage = "none";
        if (!el.style.backgroundColor || el.style.backgroundColor === "transparent") {
          el.style.backgroundColor = "#eef2ff";
        }
      }
      if (cs.boxShadow && /(oklch|oklab|lab\(|lch\(|color-mix\()/i.test(cs.boxShadow)) {
        el.style.boxShadow = "none";
      }
    });

    // Guarantee white text on deep indigo summary card inside PDF capture
    const summaryEl = clonedDoc.getElementById("kp-total-summary") as HTMLElement | null;
    if (summaryEl) {
      summaryEl.style.backgroundColor = "#312e81";
      summaryEl.style.color = "#ffffff";
      summaryEl.querySelectorAll("*").forEach((child) => {
        const ch = child as HTMLElement;
        if (ch.style) {
          ch.style.color = ch.dataset.muted === "true" ? "#e0e7ff" : "#ffffff";
        }
      });
    }
  } catch (_) {}
};

export const CommercialProposalPrintView = ({
  projects,
  setData,
  specificationConfig,
  employees: initialEmployees = [],
  catalogProducts = [],
  companyId,
  userId,
  showAlert,
  onProjectDealUpdated,
  onClose,
}: {
  projects: any[];
  setData: any;
  specificationConfig?: any;
  employees?: any[];
  catalogProducts?: any[];
  companyId?: string;
  userId?: string;
  showAlert?: (title: string, message: string) => void;
  onProjectDealUpdated?: (projectId: string, newDealId: string | null) => void;
  onClose: () => void;
}) => {
  const summary = useMemo(() => {
    const hasRows = Array.isArray(projects) && projects.some((p) => Array.isArray(p?.data?.summaryRows) && p.data.summaryRows.length > 0);
    if (hasRows) {
      return buildProjectsSummary(projects, { useSeparateDelivery: Boolean(setData?.useSeparateDelivery) });
    }
    return setData?.summary || buildProjectsSummary(projects || []);
  }, [projects, setData]);
  const contentRef = useRef<HTMLDivElement>(null);
  const [employees, setEmployees] = useState<any[]>(initialEmployees);

  useEffect(() => {
    if (initialEmployees && initialEmployees.length > 0) {
      setEmployees(initialEmployees);
      return;
    }
    const mainProject = projects?.[0];
    const companyId = mainProject?.companyId || specificationConfig?.companyId || "";
    if (!companyId) return;

    fetch(`/api/db/col/companies/${companyId}/employees`)
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          const list = data.map((item: any) => ({
            uid: item.id,
            ...item.data
          }));
          setEmployees(list);
        }
      })
      .catch((err) => console.error("Error loading employees inside proposal print:", err));
  }, [initialEmployees, projects, specificationConfig]);

  // Local document visual toggles (only visible on-screen, not in PDF)
  const [showItemPrices, setShowItemPrices] = useState(true);
  const [showDetailedMaterials, setShowDetailedMaterials] = useState(true);
  const [showDetailedHardware, setShowDetailedHardware] = useState(true);
  const [showHardwarePrices, setShowHardwarePrices] = useState<boolean>(
    () => specificationConfig?.showHardwarePrices === true
  );
  const [showSketches, setShowSketches] = useState(true);
  const [showManagerCard, setShowManagerCard] = useState(true);
  const [showCustomIntro, setShowCustomIntro] = useState(true);
  const [showAlternatives, setShowAlternatives] = useState(true);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfStatus, setPdfStatus] = useState("");
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [linkedDealIdOverride, setLinkedDealIdOverride] = useState<string | null>(null);
  const [showLinkDealModal, setShowLinkDealModal] = useState(false);
  const [pendingAttachAfterLink, setPendingAttachAfterLink] = useState(false);

  useEffect(() => {
    setShowHardwarePrices(specificationConfig?.showHardwarePrices === true);
  }, [specificationConfig?.showHardwarePrices]);

  const pdfFileNameBase = useMemo(() => {
    const names = (projects || [])
      .map((p: any) => String(p?.name || "").trim())
      .filter(Boolean);
    const rawTitle = names.length > 0 ? names.join(" + ") : (setData?.name || "Коммерческое предложение");
    return rawTitle.replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, " ").trim().slice(0, 120) || "КП_Проект";
  }, [projects, setData]);

  const resolvedDealId = useMemo(() => {
    if (linkedDealIdOverride) return linkedDealIdOverride;
    const mainProj = projects?.[0];
    const idStr = String(
      mainProj?.bitrix24DealId ||
      mainProj?.b24DealId ||
      mainProj?.dealId ||
      mainProj?.data?.bitrix24DealId ||
      mainProj?.data?.b24DealId ||
      mainProj?.data?.dealId ||
      specificationConfig?.dealId ||
      ""
    ).trim();
    if (idStr) return idStr;
    const m = String(mainProj?.id || "").match(/b24_deal_(\d+)/);
    return m ? m[1] : "";
  }, [linkedDealIdOverride, projects, specificationConfig]);

  const buildPdfOptions = (inlinedImages?: Map<string, string>) => ({
    margin: 10,
    filename: `${pdfFileNameBase}.pdf`,
    image: { type: "jpeg" as const, quality: 0.96 },
    html2canvas: {
      scale: 2,
      useCORS: true,
      allowTaint: false,
      logging: false,
      scrollX: 0,
      scrollY: 0,
      windowWidth: contentRef.current?.scrollWidth || 800,
      backgroundColor: "#ffffff",
      onclone: (clonedDoc: Document) => sanitizeClonedDocumentForHtml2Canvas(clonedDoc, inlinedImages),
    },
    jsPDF: { unit: "mm", format: "a4", orientation: "portrait" as const },
  });

  const handleDownloadPdfFile = async () => {
    if (!contentRef.current) return;
    setIsGeneratingPdf(true);
    setPdfError(null);
    setPdfStatus("Подготовка документа...");
    try {
      const html2pdfMod: any = await import("html2pdf.js");
      const html2pdf = html2pdfMod?.default || html2pdfMod;
      if (typeof html2pdf !== "function") {
        throw new Error("Библиотека PDF не инициализировалась");
      }
      const inlinedImages = await preloadExternalImagesAsDataUrls(contentRef.current);
      setPdfStatus("Формирование PDF...");
      await withTimeout(
        html2pdf().set(buildPdfOptions(inlinedImages)).from(contentRef.current).save(),
        30000
      );
      setPdfStatus("Файл скачан!");
    } catch (err: any) {
      console.error("PDF download error:", err);
      setPdfStatus("");
      setPdfError("Не удалось сформировать PDF автоматически. Нажмите «Печать через браузер» и выберите «Сохранить как PDF» — имя файла подставится автоматически.");
    } finally {
      setIsGeneratingPdf(false);
      setTimeout(() => setPdfStatus(""), 3000);
    }
  };

  const attachPdfWithDealId = async (dealIdToUse: string) => {
    if (!contentRef.current) return;
    const mainProj = projects?.[0];
    setIsGeneratingPdf(true);
    setPdfError(null);
    setPdfStatus("Создание PDF файла...");

    try {
      const html2pdfMod: any = await import("html2pdf.js");
      const html2pdf = html2pdfMod?.default || html2pdfMod;
      if (typeof html2pdf !== "function") {
        throw new Error("Библиотека PDF не инициализировалась");
      }
      const inlinedImages = await preloadExternalImagesAsDataUrls(contentRef.current);
      const pdfBase64 = await withTimeout<string>(
        html2pdf().set(buildPdfOptions(inlinedImages)).from(contentRef.current).outputPdf("datauristring"),
        30000
      );

      setPdfStatus("Отправка в Таймлайн Битрикс24...");
      const res = await attachDocumentPdfToBitrix24Deal({
        companyId: companyId || mainProj?.companyId || specificationConfig?.companyId,
        dealId: dealIdToUse,
        docName: pdfFileNameBase,
        pdfBase64,
        commentText: `📄 [b]Коммерческое предложение «${pdfFileNameBase}»[/b] успешно сформировано и прикреплено к сделке!\nИтоговая сумма: ${(totalSum || 0).toLocaleString()} ₽`
      });

      if (res.success) {
        if (showAlert) {
          showAlert("Успех", "Документ КП в формате PDF прикреплен в Таймлайн сделки Битрикс24!");
        }
        setPdfStatus("Прикреплено к сделке!");
      } else {
        setPdfError(res.message || "Не удалось прикрепить КП к сделке.");
      }
    } catch (err: any) {
      console.error("Error attaching PDF to B24:", err);
      setPdfError("Ошибка генерации или отправки PDF файла в Битрикс24.");
    } finally {
      setIsGeneratingPdf(false);
      setTimeout(() => setPdfStatus(""), 3000);
    }
  };

  const handleAttachPdfToBitrix24 = async () => {
    if (!contentRef.current) return;
    if (!resolvedDealId) {
      setPendingAttachAfterLink(true);
      setShowLinkDealModal(true);
      return;
    }
    await attachPdfWithDealId(resolvedDealId);
  };

  // Config variables
  const config = useMemo(() => {
    return {
      title: specificationConfig?.proposalTitle || "Коммерческое предложение",
      intro: specificationConfig?.proposalIntroText || "С удовольствием представляем вам расчет стоимости изготовления изделий по вашему индивидуальному проекту. Мы проработали каждую деталь, подобрали качественные материалы и фурнитуру, чтобы готовый продукт радовал вас долгие годы. Будем рады ответить на ваши вопросы и приступить к реализации!",
      logo: specificationConfig?.companyLogo || "",
      phone: specificationConfig?.companyPhone || "+7 (999) 000-00-00",
      telegram: specificationConfig?.telegramLink || "https://t.me/",
      maxLink: specificationConfig?.maxLink || "https://max.com/",
      showQuantity: specificationConfig?.showMaterialQuantity !== false,
      includes: specificationConfig?.contractSumIncludes ?? {
        materials: true,
        hardware: true,
        services: true,
        delivery: false,
        assembly: false,
      }
    };
  }, [specificationConfig]);

  const [telegramQrDataUrl, setTelegramQrDataUrl] = useState<string>("");
  const [maxQrDataUrl, setMaxQrDataUrl] = useState<string>("");

  useEffect(() => {
    let active = true;
    if (config.telegram && config.telegram !== "https://t.me/") {
      QRCode.toDataURL(config.telegram, { width: 120, margin: 1 })
        .then((url) => { if (active) setTelegramQrDataUrl(url); })
        .catch(() => { if (active) setTelegramQrDataUrl(""); });
    } else {
      setTelegramQrDataUrl("");
    }
    if (config.maxLink && config.maxLink !== "https://max.com/") {
      QRCode.toDataURL(config.maxLink, { width: 120, margin: 1 })
        .then((url) => { if (active) setMaxQrDataUrl(url); })
        .catch(() => { if (active) setMaxQrDataUrl(""); });
    } else {
      setMaxQrDataUrl("");
    }
    return () => { active = false; };
  }, [config.telegram, config.maxLink]);

  // Resolve proper delivery and assembly amounts from project serviceData
  const finalDeliveryPrice = useMemo(() => {
    const sumFromProjects = projects?.reduce((sum, p) => sum + (p.data?.serviceData?.deliveryPrice || 0), 0) || 0;
    return sumFromProjects || summary.totalDeliveryPrice || 0;
  }, [projects, summary.totalDeliveryPrice]);

  const finalAssemblyPrice = useMemo(() => {
    const sumFromProjects = projects?.reduce((sum, p) => sum + (p.data?.serviceData?.assemblyPrice || 0), 0) || 0;
    return sumFromProjects || summary.totalAssemblyPrice || 0;
  }, [projects, summary.totalAssemblyPrice]);

  // Find Project Manager
  const managerDetails = useMemo(() => {
    const mainProject = projects?.[0];
    if (!mainProject) return null;
    const employee = employees.find(emp => emp.uid === mainProject.createdBy);
    const employeePhone = employee?.phone || employee?.phoneNumber || employee?.telegram || specificationConfig?.companyPhone || "+7 (999) 000-00-00";
    return {
      name: employee ? (employee.name || employee.displayName || employee.email) : (mainProject.createdByName || "Специалист компании"),
      email: employee?.email || mainProject.createdByEmail || "info@company.ru",
      phone: employeePhone,
      role: "Менеджер проекта"
    };
  }, [projects, employees, specificationConfig]);

  // Contract sum calculation
  const totalSum = useMemo(() => {
    const incl = config.includes;
    return (
      (incl.materials ? ((summary.totalMaterialsPrice || 0) + (summary.totalFacadePrice || 0) + (summary.totalCustomFacadePrice || 0)) : 0) +
      (incl.hardware ? (summary.totalHardwarePrice || 0) : 0) +
      (incl.services ? (summary.totalServicesPrice || 0) : 0) +
      (incl.delivery ? finalDeliveryPrice : 0) +
      (incl.assembly ? finalAssemblyPrice : 0)
    );
  }, [summary, config.includes, finalDeliveryPrice, finalAssemblyPrice]);

  const getProjectItemPrice = (projectItem: any) => {
    const incl = config.includes;
    const subSummary =
      Array.isArray(projectItem?.data?.summaryRows) && projectItem.data.summaryRows.length > 0
        ? buildProjectsSummary([projectItem])
        : projectItem.data?.summary || {};
    const subServiceData = projectItem.data?.serviceData || {};

    const matPrice = (subSummary.totalMaterialsPrice || 0) + (subSummary.totalFacadePrice || 0) + (subSummary.totalCustomFacadePrice || 0);
    const hdwPrice = (subSummary.totalHardwarePrice || 0);
    const srvPrice = (subSummary.totalServicesPrice || 0);
    
    // Resolve project level delivery and assembly price
    const delPrice = subServiceData.deliveryPrice || subSummary.totalDeliveryPrice || 0;
    const asPrice = subServiceData.assemblyPrice || subSummary.totalAssemblyPrice || 0;

    // Calculate sum based on what's active
    let calculatedItemPrice = 
      (incl.materials ? matPrice : 0) +
      (incl.hardware ? hdwPrice : 0) +
      (incl.services ? srvPrice : 0) +
      (incl.delivery ? delPrice : 0) +
      (incl.assembly ? asPrice : 0);

    // If calculatedItemPrice is 0, fallback to projectItem.totalPrice minus excluded delivery/assembly
    if (calculatedItemPrice === 0) {
      let basePrice = projectItem.totalPrice || 0;
      if (!incl.delivery) {
        basePrice -= delPrice;
      }
      if (!incl.assembly) {
        basePrice -= asPrice;
      }
      calculatedItemPrice = Math.max(0, basePrice);
    }

    return calculatedItemPrice;
  };

  // Analyze current project specifications
  const projectAnalysis = useMemo(() => {
    const hardwareList = projects.flatMap((p: any) => p.data?.summary?.hardware || p.data?.hardware || p.hardware || []);
    const materialsList = projects.flatMap((p: any) => p.data?.summary?.materials || p.data?.materials || p.materials || []);

    const hardwareNames = Array.from(new Set(hardwareList.map((h: any) => h.name || "").filter(Boolean)));
    const materialNames = Array.from(new Set(materialsList.map((m: any) => m.name || "").filter(Boolean)));

    const hasBlum = hardwareList.some((h: any) => /blum|блюм/i.test(h.name || ""));
    const hasHettich = hardwareList.some((h: any) => /hettich|хеттих/i.test(h.name || ""));
    const hasDtc = hardwareList.some((h: any) => /dtc|samet|самет/i.test(h.name || ""));
    const hasBoyard = hardwareList.some((h: any) => /boyard|боярд|firmax|фирмакс/i.test(h.name || ""));

    const hasEnamel = materialsList.some((m: any) => /эмаль|enamel|лак/i.test(m.name || "") || /эмаль/i.test(m.subType || m.subtype || ""));
    const hasVeneer = materialsList.some((m: any) => /шпон|veneer/i.test(m.name || "") || /шпон/i.test(m.subType || m.subtype || ""));
    const hasPvc = materialsList.some((m: any) => /пленка|плёнка|pvc|мдф/i.test(m.name || "") || /пленка|плёнка/i.test(m.subType || m.subtype || ""));
    const hasLdsp = materialsList.some((m: any) => /лдсп|ldsp|egger|kronospan/i.test(m.name || "") || /лдсп/i.test(m.subType || m.subtype || ""));

    // Categorize current tier
    let currentTier: "premium" | "comfort" | "optima" = "comfort";
    if (hasBlum || hasHettich || hasEnamel || hasVeneer) {
      currentTier = "premium";
    } else if (hasBoyard && !hasDtc) {
      currentTier = "optima";
    }

    return {
      hardwareNames,
      materialNames,
      hasBlum,
      hasHettich,
      hasDtc,
      hasBoyard,
      hasEnamel,
      hasVeneer,
      hasPvc,
      hasLdsp,
      currentTier
    };
  }, [projects]);

  // Base furniture price only (materials + hardware + services)
  const baseProductPrice = useMemo(() => {
    const incl = config.includes;
    return (
      (incl.materials ? ((summary.totalMaterialsPrice || 0) + (summary.totalFacadePrice || 0) + (summary.totalCustomFacadePrice || 0)) : 0) +
      (incl.hardware ? (summary.totalHardwarePrice || 0) : 0) +
      (incl.services ? (summary.totalServicesPrice || 0) : 0)
    );
  }, [summary, config.includes]);

  // Alternatives/variants calculation with dynamic Russian descriptions
  const alternatives = useMemo(() => {
    const analysis = projectAnalysis;
    const incl = config.includes;

    // Constant services (delivery & assembly) that are included in the contract sum
    const constantServicesPrice = 
      (incl.delivery ? finalDeliveryPrice : 0) +
      (incl.assembly ? finalAssemblyPrice : 0);

    // We scale only the base product/furniture price!
    const currentBasePrice = baseProductPrice;

    // Build nice strings of what is already in the project
    const currentHardwaresList = analysis.hardwareNames.length > 0
      ? analysis.hardwareNames.join(", ")
      : (analysis.hasBlum || analysis.hasHettich ? "Blum/Hettich" : analysis.hasDtc ? "DTC/Samet" : "Boyard/Firmax");

    const currentMaterialsList = analysis.materialNames.length > 0 
      ? analysis.materialNames.join(", ") 
      : "выбранных материалов";

    if (analysis.currentTier === "premium") {
      // 2 options: Selected (Premium) and More affordable (Comfort)
      const comfortBasePrice = Math.round(currentBasePrice * 0.85);
      const saving = currentBasePrice - comfortBasePrice;

      const premiumPrice = currentBasePrice + constantServicesPrice;
      const comfortPrice = comfortBasePrice + constantServicesPrice;

      const premiumDesc = `Ваш проект рассчитан в максимальной комплектации Премиум с использованием высококлассной фурнитуры (${currentHardwaresList}) и долговечных материалов (${currentMaterialsList}). Это флагманское качество, безупречная плавность хода и ресурс эксплуатации более 25 лет.`;
      
      const comfortDesc = `Для оптимизации бюджета мы разработали проект-альтернативу: замена премиальной фурнитуры на надежные азиатские механизмы DTC/Samet со встроенными доводчиками, а также использование фасадов из качественного МДФ в износостойкой суперматовой ПВХ-плёнке. Внешний вид мебели останется практически идентичным, а экономия составит около ${(saving || 0).toLocaleString()} ₽ (15%).`;

      return {
        type: "premium-heavy" as const,
        premiumPrice,
        premiumDesc,
        comfortPrice,
        comfortDesc,
        saving,
      };
    } else if (analysis.currentTier === "optima") {
      // 3 options: Selected (Optima), Comfort upgrade, Premium upgrade
      const comfortBasePrice = Math.round(currentBasePrice * 1.15);
      const premiumBasePrice = Math.round(currentBasePrice * 1.35);

      const optimaPrice = currentBasePrice + constantServicesPrice;
      const comfortPrice = comfortBasePrice + constantServicesPrice;
      const premiumPrice = premiumBasePrice + constantServicesPrice;

      const optimaDesc = `Ваш проект рассчитан в базовой конфигурации Оптима. В расчете используется проверенная функциональная фурнитура (${currentHardwaresList}) и практичные фасады (${currentMaterialsList}). Это надежное и максимально дружелюбное по цене интерьерное решение.`;

      const comfortDesc = `Рекомендуем рассмотреть комплектацию Комфорт: замена петель и направляющих ящиков на улучшенные серии DTC или Boyard Comfort с доводчиками и плавным закрыванием, а также переход на более плотные плиты МДФ в ПВХ-плёнке. Это существенно повысит эргономику и продлит срок службы мебели до 10-15 лет.`;

      const premiumDesc = `Для максимальной надежности мы можем заменить механизмы на безупречную австрийскую фурнитуру Blum или немецкую Hettich с пожизненной гарантией, а фасады изготовить из МДФ в многослойной шелковисто-матовой эмали. Это гарантирует абсолютно бесшумное скольжение и элитный внешний вид.`;

      return {
        type: "optima-heavy" as const,
        optimaPrice,
        optimaDesc,
        comfortPrice,
        comfortDesc,
        premiumPrice,
        premiumDesc,
      };
    } else {
      // Default: Comfort middle. Show 3 options: Premium upgrade, Selected (Comfort), Optima downgrade
      const premiumBasePrice = Math.round(currentBasePrice * 1.25);
      const optimaBasePrice = Math.round(currentBasePrice * 0.85);
      const saving = currentBasePrice - optimaBasePrice;

      const comfortPrice = currentBasePrice + constantServicesPrice;
      const premiumPrice = premiumBasePrice + constantServicesPrice;
      const optimaPrice = optimaBasePrice + constantServicesPrice;

      const premiumDesc = `Рекомендуем повысить класс проекта до уровня Премиум: полная комплектация австрийской фурнитурой Blum или немецкую Hettich с пожизненной гарантией, а также премиальные фасады из МДФ в матовой эмали или шпоне дерева. Это придаст вашей мебели роскошный статус и вечный ресурс эксплуатации.`;

      const comfortDesc = `Ваш проект рассчитан в оптимальной комплектации Комфорт с отличным балансом цены и долговечности. Используется фурнитура с доводчиками (${currentHardwaresList}) и практичные износостойкие фасады (${currentMaterialsList}).`;

      const optimaDesc = `Для снижения общей стоимости проекта можно заменить механизмы на более доступную базовую фурнитуру Boyard или Firmax без сложных систем доводчиков, а материал фасадов выбрать из ЛДСП. Проект полностью сохранит свою конфигурацию и внешний вид, снижая общую смету на ${(saving || 0).toLocaleString()} ₽ (15%).`;

      return {
        type: "comfort-heavy" as const,
        premiumPrice,
        premiumDesc,
        comfortPrice,
        comfortDesc,
        optimaPrice,
        optimaDesc,
        saving,
      };
    }
  }, [baseProductPrice, projectAnalysis, config.includes, finalDeliveryPrice, finalAssemblyPrice]);

  const proposalNumber = useMemo(() => {
    if (setData?.contractNumber) return setData.contractNumber;
    const mainProj = projects?.[0];
    return mainProj?.id ? mainProj.id.slice(0, 8).toUpperCase() : "КП-001";
  }, [setData, projects]);

  const proposalDate = useMemo(() => {
    const d = setData?.contractDate ? new Date(setData.contractDate) : new Date();
    return !isNaN(d.getTime()) ? d.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }) : new Date().toLocaleDateString("ru-RU");
  }, [setData]);

  const handlePrint = () => {
    const prevTitle = document.title;
    document.title = pdfFileNameBase;
    const restoreTitle = () => {
      document.title = prevTitle;
      window.removeEventListener("afterprint", restoreTitle);
    };
    window.addEventListener("afterprint", restoreTitle);
    window.print();
    setTimeout(restoreTitle, 3000);
  };

  const cleanDecorValue = (val: any) => {
    const str = String(val || "").trim();
    if (!str) return "";
    const lower = str.toLowerCase();
    if (
      lower === "-" ||
      lower === "—" ||
      lower === "не указан" ||
      lower === "не выбран" ||
      lower === "нет" ||
      lower === "по умолчанию" ||
      lower.includes("входит в стоимость")
    ) {
      return "";
    }
    return str;
  };

  // Deduplicate repeated parenthetical names like "Ручка МОНТЕ (Ручка МОНТЕ 128/150)"
  const cleanProductTitle = (raw: string) => {
    const str = String(raw || "").trim();
    const match = str.match(/^(.+?)\s*\(([^()]+)\)\s*$/);
    if (match) {
      const outer = match[1].trim();
      const inner = match[2].trim();
      const outerPrefix = outer.toLowerCase().slice(0, Math.min(18, outer.length));
      if (outerPrefix.length >= 6 && inner.toLowerCase().startsWith(outerPrefix)) {
        return inner.length >= outer.length ? inner : outer;
      }
    }
    return str;
  };

  // Dynamic helper for presenting hardware descriptions cleanly without false positives
  const formatHardwareName = (h: any) => {
    const cleanedOriginal = cleanProductTitle(h.name || "");
    const nameLower = cleanedOriginal.toLowerCase();
    const subLower = (h.sub || "").toLowerCase();

    const isAccessoryNotHinge =
      nameLower.includes("заглушк") ||
      nameLower.includes("планк") ||
      nameLower.includes("ответн") ||
      nameLower.includes("адаптер") ||
      nameLower.includes("накладк") ||
      nameLower.includes("ограничител") ||
      nameLower.includes("демпфер") ||
      nameLower.includes("амортизатор");

    const isHinge =
      !isAccessoryNotHinge &&
      (nameLower.includes("петл") || subLower.includes("петл") || nameLower.includes("hinge"));

    const isRunner =
      !isAccessoryNotHinge &&
      (nameLower.includes("направл") ||
        subLower.includes("направл") ||
        nameLower.includes("runner") ||
        nameLower.includes("ящик") ||
        nameLower.includes("box"));

    let detail = "";
    let enrichedName = cleanedOriginal;

    if (isHinge) {
      const withCloser =
        nameLower.includes("довод") ||
        nameLower.includes("soft") ||
        nameLower.includes("blum") ||
        nameLower.includes("hettich") ||
        nameLower.includes("sensys") ||
        nameLower.includes("clip top") ||
        nameLower.includes("плавн");
      enrichedName = withCloser
        ? "Петли с доводчиком плавного закрывания"
        : "Петли мебельные";
      detail = cleanedOriginal;
    } else if (isRunner) {
      const isUndermount =
        nameLower.includes("скрыт") ||
        nameLower.includes("tandem") ||
        nameLower.includes("legrabox") ||
        nameLower.includes("movento") ||
        nameLower.includes("actro") ||
        nameLower.includes("quadro");
      enrichedName = isUndermount
        ? "Направляющие скрытого монтажа с доводчиком"
        : "Направляющие ящиков полного выдвижения";
      detail = cleanedOriginal;
    }

    return { enrichedName, detail };
  };

  useEffect(() => {
    if (!isBitrix24ModeActive()) return;
    const raf = requestAnimationFrame(() => resizeBitrix24WindowToContent(45));
    return () => {
      cancelAnimationFrame(raf);
      requestAnimationFrame(() => resizeBitrix24WindowToContent(45));
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !showLinkDealModal) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, showLinkDealModal]);

  const modalContent = (
    <div
      id="kp-modal-container"
      data-b24-fullscreen="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !showLinkDealModal) {
          onClose();
        }
      }}
      className="kp-print-portal fixed inset-0 bg-gray-900/45 backdrop-blur-sm z-[300] overflow-y-auto flex justify-center p-4 sm:p-6 font-sans print:bg-white print:p-0"
    >
      {/* Always-accessible floating close button so user is never trapped on long scroll / Bitrix24 */}
      <button
        type="button"
        onClick={onClose}
        aria-label="Закрыть коммерческое предложение"
        title="Закрыть (Esc)"
        className="kp-no-print fixed top-4 right-4 z-[310] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/95 hover:bg-rose-50 text-gray-700 hover:text-rose-700 border border-gray-200 shadow-lg text-xs font-bold transition-colors cursor-pointer print:hidden"
      >
        <X className="w-4 h-4" />
        <span className="hidden sm:inline">Закрыть</span>
      </button>
      
      {/* Dynamic styles injected specifically for cleaner browser printing */}
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          @page {
            size: A4 portrait;
            margin: 15mm 15mm 15mm 15mm;
          }

          /* Hide all page background overlays and shells */
          html, body {
            background: #ffffff !important;
            color: #1f2937 !important;
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
          }

          body > *:not(.kp-print-portal) {
            display: none !important;
          }

          .kp-no-print {
            display: none !important;
          }

          /* Only display our commercial proposal container */
          #kp-modal-container {
            visibility: visible !important;
            position: static !important;
            inset: auto !important;
            width: 100% !important;
            height: auto !important;
            min-height: 0 !important;
            background: #ffffff !important;
            overflow: visible !important;
            display: block !important;
            padding: 0 !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
          }

          #kp-modal-container * {
            visibility: visible !important;
          }

          #kp-sidebar {
            display: none !important;
            visibility: hidden !important;
            width: 0 !important;
            height: 0 !important;
            overflow: hidden !important;
            padding: 0 !important;
            margin: 0 !important;
          }

          #kp-printable-area {
            position: relative !important;
            display: block !important;
            width: 100% !important;
            max-width: none !important;
            min-height: 0 !important;
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 !important;
            background: #ffffff !important;
            overflow: visible !important;
          }

          /* REPEAT CP PREVIEW COLOR STYLES COMPLETELY IN PRINTER */
          #kp-printable-area, #kp-printable-area * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }

          /* Force crisp white text on the deep indigo summary card in Print / PDF */
          #kp-total-summary {
            background: #312e81 !important;
            background-color: #312e81 !important;
            color: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #kp-total-summary * {
            color: #ffffff !important;
          }
          #kp-total-summary [data-muted="true"] {
            color: #e0e7ff !important;
          }

          /* BREAK PAGES GRACEFULLY WITHOUT CUTTING CHARACTERS OR BADGES MIDDLE-ROW */
          .break-inside-avoid {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }

          img, p, span, h1, h2, h3, h4, th, td, tr, div {
            orphans: 4;
            widows: 4;
          }

          img {
            max-width: 100% !important;
            height: auto !important;
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }

          /* Specifically targets item breakdown cards and summaries to avoid chopping them */
          .bg-white.rounded-2xl {
            page-break-inside: avoid !important;
            break-inside: avoid !important;
          }
        }
      `}} />

      {/* ON-SCREEN CONTROL BAR */}
      <div className="w-full max-w-5xl flex flex-col lg:flex-row gap-6">
        
        {/* Real-time Document Customizer Sidebar */}
        <div id="kp-sidebar" className="w-full lg:w-80 bg-white rounded-3xl p-6 shadow-2xl h-fit border border-gray-100 flex-shrink-0 animate-in fade-in slide-in-from-left duration-300 print:hidden">
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-gray-900 text-base leading-tight">Настройка бланка</h2>
              <p className="text-[10px] text-gray-400">Индивидуальные опции КП</p>
            </div>
          </div>

          <div className="space-y-4 mb-6">
            <span className="text-[10px] uppercase font-black text-gray-400 tracking-wider block border-b pb-1">
              Отображение разделов
            </span>

            <label className="flex items-center gap-3 py-2 px-3 bg-gray-50 hover:bg-gray-100 rounded-xl cursor-pointer transition-all">
              <input
                type="checkbox"
                checked={showCustomIntro}
                onChange={(e) => setShowCustomIntro(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
              />
              <span className="text-xs font-bold text-gray-700">Вводный текст</span>
            </label>

            <label className="flex items-center gap-3 py-2 px-3 bg-gray-50 hover:bg-gray-100 rounded-xl cursor-pointer transition-all">
              <input
                type="checkbox"
                checked={showItemPrices}
                onChange={(e) => setShowItemPrices(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
              />
              <span className="text-xs font-bold text-gray-700">Цены за разделы</span>
            </label>

            <label className="flex items-center gap-3 py-2 px-3 bg-gray-50 hover:bg-gray-100 rounded-xl cursor-pointer transition-all">
              <input
                type="checkbox"
                checked={showDetailedMaterials}
                onChange={(e) => setShowDetailedMaterials(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
              />
              <span className="text-xs font-bold text-gray-700">Материалы изделий</span>
            </label>

            <label className="flex items-center gap-3 py-2 px-3 bg-gray-50 hover:bg-gray-100 rounded-xl cursor-pointer transition-all">
              <input
                type="checkbox"
                checked={showDetailedHardware}
                onChange={(e) => setShowDetailedHardware(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
              />
              <span className="text-xs font-bold text-gray-700">Фурнитура</span>
            </label>

            {showDetailedHardware && (
              <label className="flex items-center gap-3 py-2 px-3 bg-indigo-50/60 hover:bg-indigo-50 rounded-xl cursor-pointer transition-all ml-3 border border-indigo-100/70">
                <input
                  type="checkbox"
                  checked={showHardwarePrices}
                  onChange={(e) => setShowHardwarePrices(e.target.checked)}
                  className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
                />
                <span className="text-xs font-bold text-indigo-800">Цены на фурнитуру</span>
              </label>
            )}

            <label className="flex items-center gap-3 py-2 px-3 bg-gray-50 hover:bg-gray-100 rounded-xl cursor-pointer transition-all">
              <input
                type="checkbox"
                checked={showSketches}
                onChange={(e) => setShowSketches(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
              />
              <span className="text-xs font-bold text-gray-700">Эскизы и визуализация</span>
            </label>

            <label className="flex items-center gap-3 py-2 px-3 bg-gray-50 hover:bg-gray-100 rounded-xl cursor-pointer transition-all">
              <input
                type="checkbox"
                checked={showManagerCard}
                onChange={(e) => setShowManagerCard(e.target.checked)}
                className="w-4 h-4 rounded text-indigo-600 border-gray-300 focus:ring-indigo-500"
              />
              <span className="text-xs font-bold text-gray-700">Ваш менеджер</span>
            </label>
          </div>

          {pdfError && (
            <div className="mb-3 p-3 bg-rose-50 border border-rose-200 rounded-2xl text-[11px] text-rose-800 font-medium leading-snug">
              {pdfError}
            </div>
          )}

          <div className="space-y-2.5">
            {/* Download PDF file button */}
            <button
              type="button"
              onClick={handleDownloadPdfFile}
              disabled={isGeneratingPdf}
              className="w-full flex items-center justify-center gap-2 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-2xl transition-all shadow-md active:scale-[0.98] text-xs cursor-pointer disabled:opacity-50"
            >
              {isGeneratingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>{pdfStatus || "Скачать PDF файл"}</span>
            </button>

            {/* Attach PDF directly to Bitrix24 Deal Timeline */}
            <button
              type="button"
              onClick={handleAttachPdfToBitrix24}
              disabled={isGeneratingPdf}
              className="w-full flex items-center justify-center gap-2 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-2xl transition-all shadow-md active:scale-[0.98] text-xs cursor-pointer disabled:opacity-50"
            >
              {isGeneratingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <Paperclip className="w-4 h-4" />}
              <span>Прикрепить к сделке Битрикс24</span>
            </button>

            {/* Native browser print option */}
            <button
              type="button"
              onClick={handlePrint}
              className="w-full flex items-center justify-center gap-2 py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl transition-all text-xs cursor-pointer active:scale-[0.98]"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Печать через браузер</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 bg-gray-50 hover:bg-gray-100 text-gray-500 font-bold rounded-xl transition-all text-xs cursor-pointer active:scale-[0.98]"
            >
              Закрыть
            </button>
          </div>

          <div className="mt-8 pt-4 border-t border-gray-100 text-[11px] text-gray-400 space-y-1">
            <p>💡 <span className="font-bold">Совет:</span> Текст КП, логотип компании, контакты и активные ссылки на мессенджеры настраиваются администратором в разделе "Настройки КП" (закладка сверху).</p>
          </div>
        </div>

        {/* PRINTABLE PAGE WRAPPER */}
        <div id="kp-printable-area" className="flex-1 bg-white rounded-3xl p-8 sm:p-12 shadow-2xl border border-gray-100 h-fit max-w-[210mm] overflow-x-auto min-h-[297mm] animate-in fade-in zoom-in-95 duration-300 print:shadow-none print:border-none print:p-0">
          
          {/* THE CAPTURE TARGET */}
          <div id="kp-capture-root" ref={contentRef} className="text-gray-800 text-xs leading-relaxed max-w-[190mm] mx-auto bg-white" style={{ fontFamily: '"Inter", sans-serif' }}>
            
            {/* 1. HEADER HERO BANNER (Title left, Company logo right) */}
            <div className="flex items-center justify-between border-b pb-6 border-gray-100 gap-6">
              <div className="text-left space-y-2 max-w-[65%]">
                <h1 className="text-2xl font-black tracking-tight text-gray-950 uppercase">{config.title}</h1>
                <p className="text-gray-500 text-[11px] font-medium">
                  Код предложения: <span className="font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">{proposalNumber}</span> от {proposalDate}
                </p>
              </div>

              {/* LOGO ON THE RIGHT */}
              <div className="flex-shrink-0">
                {config.logo ? (
                  <img 
                    src={config.logo} 
                    alt="Company Logo" 
                    className="max-h-20 max-w-[200px] object-contain"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : (
                  <div className="flex items-center gap-2 p-2 bg-indigo-50 border border-indigo-100 rounded-2xl">
                    <span className="text-xs font-black tracking-widest text-indigo-700 uppercase px-2 py-0.5 bg-white rounded-lg shadow-sm">
                      Mebel
                    </span>
                    <span className="font-sans font-bold text-[10px] text-indigo-900 pr-2">PRO</span>
                  </div>
                )}
              </div>
            </div>

            {/* CONTACT & MESSENGER DETAILS WITH DYNAMIC HIGH-RES QR CODES */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 py-4 border-b border-gray-100 items-center justify-between">
              <div className="flex items-center gap-3 text-left bg-gray-50/50 p-3 rounded-2xl border border-gray-100">
                <div className="w-9 h-9 bg-indigo-50 text-indigo-600 rounded-xl flex items-center justify-center flex-shrink-0">
                  <Phone className="w-5 h-5" />
                </div>
                <div>
                  <span className="text-[10px] text-gray-400 font-bold block uppercase tracking-wider">Телефон для связи</span>
                  <span className="font-extrabold text-gray-900 text-sm">{config.phone}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-6 bg-gray-50/40 p-2.5 rounded-2xl border border-gray-100">
                <div className="text-right">
                  <span className="text-[10px] text-gray-400 font-bold block uppercase tracking-wider">Связаться в чате</span>
                  <span className="text-[9px] text-gray-400">Наведите камеру смартфона</span>
                </div>
                <div className="flex items-center gap-4">
                  {config.telegram && config.telegram !== "https://t.me/" && telegramQrDataUrl && (
                    <div className="flex flex-col items-center">
                      <div className="p-1.5 bg-white rounded-lg border border-gray-100 shadow-sm">
                        <img 
                          src={telegramQrDataUrl}
                          alt="Telegram Чат"
                          className="w-11 h-11"
                        />
                      </div>
                      <span className="text-[8px] font-extrabold text-[#229ED9] mt-1">Telegram</span>
                    </div>
                  )}

                  {config.maxLink && config.maxLink !== "https://max.com/" && maxQrDataUrl && (
                    <div className="flex flex-col items-center">
                      <div className="p-1.5 bg-white rounded-lg border border-gray-100 shadow-sm">
                        <img 
                          src={maxQrDataUrl}
                          alt="Чат Max"
                          className="w-11 h-11"
                        />
                      </div>
                      <span className="text-[8px] font-extrabold text-violet-600 mt-1">Чат Max</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 2. INTRODUCTORY GREETING */}
            {showCustomIntro && (
              <div className="mt-6 mb-8 p-5 bg-gradient-to-r from-indigo-50/50 to-purple-50/20 rounded-2xl border border-indigo-50/50">
                <p className="text-gray-700 text-xs italic leading-relaxed whitespace-pre-line text-left">
                  {config.intro}
                </p>
              </div>
            )}

            {/* 3. CORE VALUE PROPOSAL GRID (ITEMS BREAKDOWN) */}
            <div className="space-y-6">
              <div className="flex items-center justify-between mb-2">
                <span className="font-extrabold uppercase text-[10px] text-gray-400 tracking-wider">
                  Расчет изделий проекта
                </span>
                <span className="text-gray-400 text-[10px]">Валюта расчета: <span className="font-bold text-gray-700">RUB (₽)</span></span>
              </div>

              {projects.map((projectItem, pIdx) => {
                const subSummary =
                  Array.isArray(projectItem?.data?.summaryRows) && projectItem.data.summaryRows.length > 0
                    ? buildProjectsSummary([projectItem])
                    : projectItem.data?.summary || {};
                const localMat = subSummary.materials || [];
                const localHdw = subSummary.hardware || [];

                const compactMaterials = (() => {
                  const rows: Array<{
                    name: string;
                    meta: string[];
                    qty: string;
                    edges: string[];
                  }> = [];

                  localMat.forEach((m: any) => {
                    const name = String(m.name || "").trim();
                    if (!name) return;
                    const nameLower = name.toLowerCase();
                    const decor = cleanDecorValue(m.decor);
                    const sub = cleanDecorValue(m.subType || m.subtype || m.partType || m.sub);
                    const qty = String(m.qty || "").trim();
                    const isEdge =
                      m.type === "edge" ||
                      m.type === "product_edge" ||
                      nameLower.includes("кромка");

                    if (isEdge && rows.length > 0) {
                      const edgeDesc = [
                        name,
                        decor,
                        sub,
                        config.showQuantity && qty ? qty : "",
                      ]
                        .filter(Boolean)
                        .join(" ");
                      rows[rows.length - 1].edges.push(edgeDesc);
                    } else {
                      const meta = [decor, sub].filter(
                        (v, idx, arr) => v && v.toLowerCase() !== nameLower && arr.indexOf(v) === idx
                      );
                      rows.push({
                        name,
                        meta,
                        qty: config.showQuantity ? qty : "",
                        edges: [],
                      });
                    }
                  });

                  return rows;
                })();

                const validHardware = localHdw.filter((h: any) => h?.name);

                return (
                  <div key={pIdx} className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden p-5 space-y-4">
                    <div className="flex justify-between items-center bg-slate-50 px-3.5 py-2.5 rounded-xl break-inside-avoid">
                      <div className="text-left">
                        <h3 className="font-bold text-slate-900 text-sm">
                          Изделие: {projectItem.name}
                        </h3>
                        <p className="text-[10px] text-slate-500 mt-0.5">Габариты и чертеж согласованы с заказчиком</p>
                      </div>
                      
                      {showItemPrices && (
                        <div className="text-right">
                          <p className="text-[10px] text-slate-500 font-medium">Стоимость изделия</p>
                          <span className="text-sm font-black text-indigo-700 tabular-nums whitespace-nowrap">
                            {(getProjectItemPrice(projectItem) || 0).toLocaleString()} ₽
                          </span>
                        </div>
                      )}
                    </div>

                    {/* COMPACT MATERIALS LIST */}
                    {showDetailedMaterials && compactMaterials.length > 0 && (
                      <div className="text-left">
                        <div className="flex items-baseline justify-between pb-1.5 border-b border-slate-200">
                          <span className="font-bold text-[10.5px] text-slate-700 tracking-wide">
                            Материалы и фасады
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {compactMaterials.length} поз.
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {compactMaterials.map((mat, mIdx) => (
                            <div
                              key={mIdx}
                              className="py-1.5 flex items-baseline justify-between gap-4 text-[11px] leading-snug break-inside-avoid"
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-semibold text-slate-900">{mat.name}</span>
                                {mat.meta.length > 0 && (
                                  <span className="text-slate-500 font-normal">
                                    {" · "}
                                    {mat.meta.join(" · ")}
                                  </span>
                                )}
                                {mat.edges.length > 0 && (
                                  <span className="text-slate-400 text-[10px] font-normal">
                                    {" (+ "}
                                    {mat.edges.join(", ")}
                                    {")"}
                                  </span>
                                )}
                              </div>
                              {mat.qty && (
                                <span className="text-[10.5px] font-medium text-slate-600 whitespace-nowrap tabular-nums shrink-0">
                                  {mat.qty}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* COMPACT HARDWARE LIST */}
                    {showDetailedHardware && validHardware.length > 0 && (
                      <div className="text-left pt-1">
                        <div className="flex items-baseline justify-between pb-1.5 border-b border-slate-200">
                          <span className="font-bold text-[10.5px] text-slate-700 tracking-wide">
                            Фурнитура и комплектующие
                          </span>
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            {validHardware.length} поз.
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100">
                          {validHardware.map((h: any, hIdx: number) => {
                            const { enrichedName, detail } = formatHardwareName(h);
                            const decor = cleanDecorValue(h.decor);
                            const rawQty = String(h.qty || "").trim();
                            const qtyDisplay = rawQty
                              ? /шт|м|усл|л\.|к-т/i.test(rawQty)
                                ? rawQty
                                : `${rawQty} шт`
                              : "";

                            return (
                              <div
                                key={hIdx}
                                className="py-1.5 flex items-baseline justify-between gap-4 text-[11px] leading-snug break-inside-avoid"
                              >
                                <div className="min-w-0 flex-1 flex items-baseline gap-2">
                                  <span className="text-[10px] text-slate-400 tabular-nums w-4 shrink-0 text-right">
                                    {hIdx + 1}.
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <span className="font-medium text-slate-800">
                                      {enrichedName}
                                    </span>
                                    {detail && detail.toLowerCase() !== enrichedName.toLowerCase() && (
                                      <span className="text-slate-400 text-[10px] font-normal">
                                        {" — "}
                                        {detail}
                                      </span>
                                    )}
                                    {decor && (
                                      <span className="text-slate-500 text-[10px] font-normal">
                                        {" · "}
                                        {decor}
                                      </span>
                                    )}
                                  </div>
                                </div>
                                  <div className="flex items-baseline gap-3 shrink-0">
                                    {qtyDisplay && (
                                      <span className="text-[10.5px] font-medium text-slate-600 whitespace-nowrap tabular-nums">
                                        {qtyDisplay}
                                      </span>
                                    )}
                                    {showHardwarePrices && (Number(h.total || h.price || 0) > 0) && (
                                      <span className="text-[10.5px] font-bold text-slate-900 whitespace-nowrap tabular-nums">
                                        {Math.round(Number(h.total || (Number(h.price || 0) * (parseFloat(rawQty) || 1)))).toLocaleString("ru-RU")} ₽
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* LOGISTICS & SERVICE DETAILS CARD */}
            {((config.includes.delivery || finalDeliveryPrice > 0) || (config.includes.assembly || finalAssemblyPrice > 0)) ? (
              <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-4 break-inside-avoid">
                {(config.includes.delivery || finalDeliveryPrice > 0) && (
                  <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2 shadow-sm text-left">
                    <div className="flex justify-between items-center bg-gray-50/60 p-2 rounded-xl">
                      <span className="font-extrabold text-[10px] text-gray-500 uppercase tracking-widest">Доставка и логистика</span>
                      {!config.includes.delivery && (
                        <span className="text-xs font-black text-indigo-700">{(finalDeliveryPrice).toLocaleString()} ₽</span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 leading-relaxed font-sans px-1 pt-1">
                      Бережная транспортировка на специализированном мебельном автотранспорте в защитной упаковке прямо на адрес клиента.
                    </p>
                    <div className="px-1">
                      {config.includes.delivery ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 rounded-lg font-bold text-[10px] border border-emerald-100 shadow-sm">
                          <span className="w-1 h-1 rounded-full bg-emerald-600" />
                          Включено в стоимость проекта
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-50 text-amber-700 rounded-lg font-bold text-[10px] border border-amber-100">
                          Оплачивается отдельно
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {(config.includes.assembly || finalAssemblyPrice > 0) && (
                  <div className="bg-white rounded-2xl border border-gray-100 p-4 space-y-2 shadow-sm text-left">
                    <div className="flex justify-between items-center bg-gray-50/60 p-2 rounded-xl">
                      <span className="font-extrabold text-[10px] text-gray-500 uppercase tracking-widest">Сборка и монтаж</span>
                      {!config.includes.assembly && (
                        <span className="text-xs font-black text-indigo-700">{(finalAssemblyPrice).toLocaleString()} ₽</span>
                      )}
                    </div>
                    <p className="text-[11px] text-gray-500 leading-relaxed font-sans px-1 pt-1">
                      Профессиональная сборка, навес, стяжка модулей и точная регулировка мебельных фасадов и петель для долговечной эксплуатации.
                    </p>
                    <div className="px-1">
                      {config.includes.assembly ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-emerald-50 text-emerald-700 rounded-lg font-bold text-[10px] border border-emerald-100 shadow-sm">
                          <span className="w-1 h-1 rounded-full bg-emerald-600" />
                          Включено в стоимость проекта
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-amber-50 text-amber-700 rounded-lg font-bold text-[10px] border border-amber-100">
                          Оплачивается отдельно
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-8 bg-amber-50/50 rounded-2xl border border-amber-100 p-4 text-left break-inside-avoid shadow-sm flex items-start gap-3">
                <div className="w-7 h-7 rounded-lg bg-amber-100 text-amber-850 flex items-center justify-center flex-shrink-0 text-sm">ℹ️</div>
                <div>
                  <p className="text-xs font-bold text-amber-900 mb-0.5">Услуги доставки, подъема и сборки мебели не включены в данный расчет стоимости.</p>
                  <p className="text-[10.5px] text-amber-800 leading-relaxed font-sans">
                    Если вам потребуются логистика и монтажные услуги, обратитесь к вашему менеджеру проекта. Он сделает точный расчет стоимости с учетом дальности и всех особенностей помещения.
                  </p>
                </div>
              </div>
            )}

            {/* 5. TOTAL EXECUTIVES SUMMARY */}
            <div
              id="kp-total-summary"
              className="mt-8 rounded-3xl p-6 shadow-md flex justify-between items-center flex-wrap gap-4 break-inside-avoid"
              style={{ backgroundColor: "#312e81", color: "#ffffff" }}
            >
              <div className="space-y-1.5 text-left">
                <span data-muted="true" className="font-extrabold tracking-widest uppercase text-[10px]" style={{ color: "#e0e7ff" }}>
                  Общие итоги предложения
                </span>
                <p className="text-xl font-extrabold font-sans" style={{ color: "#ffffff" }}>
                  Итоговая стоимость проекта:
                </p>
                <div data-muted="true" className="text-[10px] flex flex-wrap gap-x-3 gap-y-1 font-medium pb-1.5" style={{ color: "#e0e7ff" }}>
                  <span data-muted="true">Материалы: {config.includes.materials ? "Включены" : "Отдельно"}</span>
                  <span data-muted="true">Фурнитура: {config.includes.hardware ? "Включены" : "Отдельно"}</span>
                  <span data-muted="true">Услуги: {config.includes.services ? "Включены" : "Отдельно"}</span>
                  <span data-muted="true">Сборка: {config.includes.assembly ? "Включена" : "Отдельно"}</span>
                  <span data-muted="true">Доставка: {config.includes.delivery ? "Включена" : "Отдельно"}</span>
                </div>
              </div>

              <div className="text-right">
                <span className="text-2xl font-black tracking-tight" style={{ color: "#ffffff" }}>
                  {(totalSum || 0).toLocaleString()} ₽
                </span>
                <p data-muted="true" className="text-[10px]" style={{ color: "#e0e7ff" }}>Действительно в течение 14 дней</p>
              </div>
            </div>

            {/* 6. SKETCHES AND VISUALS */}
            {showSketches && projects.some(p => p.sketches && p.sketches.length > 0) && (
              <div className="mt-8 space-y-4 break-inside-avoid text-left">
                <span className="font-extrabold uppercase text-[10px] text-gray-400 tracking-wider block">
                  📸 Эскизы и конструкторские 3D-модели:
                </span>
                <div className="grid grid-cols-1 gap-6 w-full">
                  {projects.flatMap((p: any) => p.sketches || []).map((url: string, index: number) => (
                    <div key={index} className="rounded-2xl overflow-hidden border border-gray-100 shadow-md bg-white p-2 relative flex flex-col items-center justify-center max-w-full">
                      <img 
                        src={url} 
                        alt={`Эскиз ${index + 1}`} 
                        className="w-full h-auto max-h-[520px] object-contain rounded-xl" 
                        referrerPolicy="no-referrer" 
                      />
                      <div className="absolute top-4 left-4 bg-black/60 text-white text-[10px] font-black px-3 py-1 rounded-lg uppercase tracking-widest">
                        Эскиз проекта {index + 1}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 7. PROJECT MANAGER SIGNATURE PROFILE */}
            {showManagerCard && managerDetails && (
              <div className="mt-8 pt-6 border-t border-gray-100 flex items-center justify-between flex-wrap gap-4 break-inside-avoid">
                <div className="flex items-center gap-4 text-left">
                  <div className="w-12 h-12 rounded-full bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white font-extrabold uppercase text-base shadow-sm">
                    {managerDetails.name.slice(0, 1)}
                  </div>
                  <div>
                    <p className="text-[10px] text-indigo-600 font-black uppercase tracking-wider">{managerDetails.role}</p>
                    <h4 className="font-bold text-gray-900 text-sm">{managerDetails.name}</h4>
                    <p className="text-[11px] text-gray-500 font-semibold font-sans mt-0.5">Телефон: {managerDetails.phone}</p>
                    <p className="text-[10px] text-gray-400 font-sans">Электронная почта: {managerDetails.email}</p>
                  </div>
                </div>

                <div className="text-right bg-gray-50 px-4 py-3 rounded-2xl border border-gray-100 max-w-xs">
                  <span className="text-[9px] uppercase font-bold text-gray-400 block mb-1">Согласование проекта</span>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <span className="text-[10px] text-emerald-800 font-bold">Параметры подтверждены</span>
                  </div>
                </div>
              </div>
            )}

          </div>
        </div>

      </div>

      {showLinkDealModal && projects?.[0] && (
        <Bitrix24Modal
          project={projects[0]}
          companyId={companyId || projects[0]?.companyId || specificationConfig?.companyId || ""}
          userId={userId}
          onClose={() => {
            setShowLinkDealModal(false);
            setPendingAttachAfterLink(false);
          }}
          showAlert={(title, msg) => {
            if (showAlert) showAlert(title, msg);
          }}
          onDealUpdated={(projId, newDealId) => {
            setLinkedDealIdOverride(newDealId || null);
            onProjectDealUpdated?.(projId, newDealId || null);
            if (newDealId && pendingAttachAfterLink) {
              setShowLinkDealModal(false);
              setPendingAttachAfterLink(false);
              setTimeout(() => {
                attachPdfWithDealId(newDealId);
              }, 150);
            }
          }}
        />
      )}

    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
