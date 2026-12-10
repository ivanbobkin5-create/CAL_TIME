import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Loader2, Printer, X } from "lucide-react";
import { buildProjectsSummary } from "../../lib/projectSummary";
import { isBitrix24ModeActive, resizeBitrix24WindowToContent } from "../../services/bitrix24";

export const SpecificationPrintView = ({
  projects,
  setData,
  specificationConfig,
  onClose,
}: {
  projects: any[];
  setData: any;
  specificationConfig?: any;
  onClose: () => void;
}) => {
  const summary = useMemo(() => {
    const hasLiveRows =
      Array.isArray(projects) &&
      projects.some(
        (p) =>
          (Array.isArray(p?.data?.summaryRows) && p.data.summaryRows.length > 0) ||
          (Array.isArray(p?.summaryRows) && p.summaryRows.length > 0)
      );
    if (hasLiveRows) {
      return buildProjectsSummary(projects, {
        useSeparateDelivery: setData?.useSeparateDelivery,
      });
    }
    return setData?.summary || buildProjectsSummary(projects || []);
  }, [projects, setData]);

  const contentRef = useRef<HTMLDivElement>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  const includes = specificationConfig?.contractSumIncludes ?? {
    materials: true,
    hardware: true,
    services: true,
    delivery: false,
    assembly: false,
  };

  const totalProductionPrice =
    (summary.totalMaterialsPrice || 0) +
    (summary.totalFacadePrice || 0) +
    (summary.totalCustomFacadePrice || 0);

  const totalHardwarePrice = summary.totalHardwarePrice || 0;
  const totalServicesPrice = summary.totalServicesPrice || 0;
  const totalDeliveryPrice = summary.totalDeliveryPrice || 0;
  const totalAssemblyPrice = summary.totalAssemblyPrice || 0;

  const contractSum =
    (includes.materials ? totalProductionPrice : 0) +
    (includes.hardware ? totalHardwarePrice : 0) +
    (includes.services ? totalServicesPrice : 0) +
    (includes.delivery ? totalDeliveryPrice : 0) +
    (includes.assembly ? totalAssemblyPrice : 0);

  const overallSum =
    totalProductionPrice +
    totalHardwarePrice +
    totalServicesPrice +
    totalDeliveryPrice +
    totalAssemblyPrice;

  const separateItems: { name: string; val: number }[] = [];
  if (!includes.materials && totalProductionPrice > 0)
    separateItems.push({ name: "Продукция (материалы и фасады)", val: totalProductionPrice });
  if (!includes.hardware && totalHardwarePrice > 0)
    separateItems.push({ name: "Фурнитура и комплектующие", val: totalHardwarePrice });
  if (!includes.services && totalServicesPrice > 0)
    separateItems.push({ name: "Услуги производства", val: totalServicesPrice });
  if (!includes.delivery && totalDeliveryPrice > 0)
    separateItems.push({ name: "Доставка", val: totalDeliveryPrice });
  if (!includes.assembly && totalAssemblyPrice > 0)
    separateItems.push({ name: "Сборка", val: totalAssemblyPrice });

  const formatPrintDate = (dateVal: any, opts?: Intl.DateTimeFormatOptions) => {
    if (!dateVal) return "«___» ___________ 202_ г.";
    const d =
      typeof dateVal === "object" && (dateVal as any)?.seconds
        ? new Date((dateVal as any).seconds * 1000)
        : new Date(dateVal);
    if (isNaN(d.getTime()) || d.getFullYear() <= 1970) {
      return "«___» ___________ 202_ г.";
    }
    return d.toLocaleDateString("ru-RU", opts);
  };

  const formatMoney = (val: number) => `${Math.round(val || 0).toLocaleString("ru-RU")} ₽`;

  const handleSavePdf = async () => {
    if (!contentRef.current || isGeneratingPdf) return;
    setIsGeneratingPdf(true);

    const el = contentRef.current;
    el.classList.add("spec-pdf-exporting");

    try {
      await new Promise((r) => setTimeout(r, 80));
      const html2pdf = (await import("html2pdf.js")).default;
      const opt = {
        margin: [12, 14, 12, 14] as [number, number, number, number],
        filename: `Спецификация_${setData?.contractNumber || "Заказ"}.pdf`,
        image: { type: "jpeg" as const, quality: 0.98 },
        html2canvas: {
          scale: 2,
          useCORS: true,
          allowTaint: true,
          logging: false,
          scrollX: 0,
          scrollY: 0,
          backgroundColor: "#ffffff",
          onclone: (clonedDoc: Document) => {
            clonedDoc.documentElement.style.background = "#ffffff";
            clonedDoc.documentElement.style.color = "#0f172a";
            clonedDoc.body.style.background = "#ffffff";
            clonedDoc.body.style.color = "#0f172a";
          },
        },
        jsPDF: {
          unit: "mm" as const,
          format: "a4" as const,
          orientation: "portrait" as const,
        },
        pagebreak: {
          mode: ["css", "legacy"],
          before: ".spec-page-break",
          avoid: ["tr", ".spec-keep-together"],
        },
      };

      const pdf = html2pdf().from(el).set(opt);
      await Promise.race([
        pdf.save(),
        new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout")), 30000)),
      ]);
    } catch (err) {
      console.error("PDF generation error:", err);
      window.print();
    } finally {
      el.classList.remove("spec-pdf-exporting");
      setIsGeneratingPdf(false);
    }
  };

  const groupedMaterials = useMemo(() => {
    const groups: Record<string, { body: string[]; back: string[]; facades: string[] }> = {};
    (projects || []).forEach((p) => {
      if (p?.name) {
        groups[p.name] = { body: [], back: [], facades: [] };
      }
    });

    let lastCategory: "body" | "facades" | "back" | null = null;
    const showQty = specificationConfig?.showMaterialQuantity !== false;

    (summary.materials || []).forEach((m: any) => {
      const proj = m.projectName || projects?.[0]?.name || "Изделие";
      if (!groups[proj]) {
        groups[proj] = { body: [], back: [], facades: [] };
      }
      const name = (m.name || "").toLowerCase();
      const decor = m.decor || m.brand || "Не указан";
      const sub = m.sub || "";
      const qty = m.qty || "";

      if (m.type === "product_edge" || m.type === "edge" || name.includes("кромка")) {
        const edgeStr =
          showQty && qty
            ? `${m.name}${decor !== "Не указан" ? ` ${decor}` : ""} — ${qty}`
            : `${m.name}${decor !== "Не указан" ? ` ${decor}` : ""}`;
        let targetArr = groups[proj].body;
        if (lastCategory && groups[proj][lastCategory]) {
          targetArr = groups[proj][lastCategory];
        }
        if (targetArr.length > 0) {
          targetArr[targetArr.length - 1] += ` (+ ${edgeStr.trim()})`;
        } else {
          groups[proj].body.push(edgeStr.trim());
        }
      } else {
        const itemStr =
          showQty && qty
            ? `${m.name}${decor !== "Не указан" ? ` ${decor}` : ""}${sub ? ` (${sub})` : ""} — ${qty}`
            : `${m.name}${decor !== "Не указан" ? ` ${decor}` : ""}${sub ? ` (${sub})` : ""}`;
        if (m.type === "facade" || name.includes("фасад")) {
          groups[proj].facades.push(itemStr);
          lastCategory = "facades";
        } else if (
          name.includes("хдф") ||
          name.includes("двп") ||
          (m.sub || "").toLowerCase().includes("задняя")
        ) {
          groups[proj].back.push(itemStr);
          lastCategory = "back";
        } else {
          groups[proj].body.push(itemStr);
          lastCategory = "body";
        }
      }
    });

    return Object.entries(groups).filter(
      ([, items]) => items.body.length > 0 || items.back.length > 0 || items.facades.length > 0
    );
  }, [projects, summary.materials, specificationConfig?.showMaterialQuantity]);

  const hardwareItems = useMemo(
    () => (summary.hardware || []).filter((item: any) => item?.name),
    [summary.hardware]
  );

  const hardwareProjectNames = useMemo(
    () => Array.from(new Set(hardwareItems.map((h: any) => h.projectName || projects?.[0]?.name || "Общее"))),
    [hardwareItems, projects]
  );

  const serviceItems = useMemo(
    () => (summary.services || []).filter((item: any) => item?.name),
    [summary.services]
  );

  const serviceProjectNames = useMemo(
    () => Array.from(new Set(serviceItems.map((s: any) => s.projectName || projects?.[0]?.name || "Общее"))),
    [serviceItems, projects]
  );

  const hasSeparateDeliveryRow =
    !serviceItems.some((s: any) => (s.name || "").toLowerCase().includes("доставк")) &&
    totalDeliveryPrice > 0;
  const hasSeparateAssemblyRow =
    !serviceItems.some((s: any) => {
      const n = (s.name || "").toLowerCase();
      return n.includes("сборк") || n.includes("монтаж");
    }) && totalAssemblyPrice > 0;

  const hasServicesSection =
    serviceItems.length > 0 || hasSeparateDeliveryRow || hasSeparateAssemblyRow;

  const servicesSectionSum =
    serviceItems.reduce(
      (acc: number, item: any) =>
        acc + (item.netPaid ?? item.total ?? (item.price || 0) * (parseFloat(item.qty) || 1)),
      0
    ) +
    (hasSeparateDeliveryRow ? totalDeliveryPrice : 0) +
    (hasSeparateAssemblyRow ? totalAssemblyPrice : 0);

  const sketches: string[] = Array.isArray(setData?.sketches) ? setData.sketches : [];

  useEffect(() => {
    if (!isBitrix24ModeActive()) return;
    const raf = requestAnimationFrame(() => resizeBitrix24WindowToContent(45));
    return () => {
      cancelAnimationFrame(raf);
      requestAnimationFrame(() => resizeBitrix24WindowToContent(45));
    };
  }, []);

  const modalContent = (
    <div
      data-b24-fullscreen="true"
      className="spec-print-portal fixed inset-0 z-[200] bg-slate-700/95 overflow-y-auto flex flex-col"
    >
      {/* Sticky Preview Header Bar (hidden in print) */}
      <div className="spec-no-print sticky top-0 z-20 w-full bg-slate-900/95 backdrop-blur border-b border-slate-700 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 shadow-md">
        <div className="text-white">
          <div className="text-sm font-bold leading-tight">
            Спецификация к договору № {setData?.contractNumber || "—"}
          </div>
          <div className="text-[11px] text-slate-400">
            Формат A4 • Готово к печати и скачиванию PDF
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSavePdf}
            disabled={isGeneratingPdf}
            className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white text-sm rounded-lg font-semibold hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer"
          >
            {isGeneratingPdf ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>{isGeneratingPdf ? "Создание PDF..." : "Скачать PDF"}</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm rounded-lg font-semibold hover:bg-blue-700 transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>Печать</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-700 text-slate-100 text-sm rounded-lg font-semibold hover:bg-slate-600 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span>Закрыть</span>
          </button>
        </div>
      </div>

      {/* Centered A4 Preview Area */}
      <div className="spec-preview-stage flex-1 py-6 px-3 sm:px-6 overflow-x-auto">
        <div
          ref={contentRef}
          className="spec-print-sheet w-[210mm] max-w-full mx-auto bg-[#ffffff] text-[#0f172a] shadow-2xl rounded-[2px] px-[14mm] py-[12mm] box-border text-[11px] leading-[1.45]"
        >
          {/* PAGE 1: SKETCHES (if any) */}
          {sketches.length > 0 && (
            <div className="spec-sketches-section mb-10">
              <div className="border-b-2 border-[#0f172a] pb-3 mb-5 flex items-baseline justify-between gap-4">
                <h1 className="text-[16px] font-bold uppercase tracking-tight text-[#0f172a]">
                  Эскизы к договору № {setData?.contractNumber || "___"} от{" "}
                  {formatPrintDate(setData?.contractDate)}
                </h1>
              </div>

              <div className="space-y-5">
                {sketches.map((url: string, idx: number) => (
                  <div
                    key={idx}
                    className="spec-keep-together border border-[#cbd5e1] rounded-[6px] p-3 bg-[#ffffff]"
                  >
                    <div className="text-[11px] font-bold text-[#334155] mb-2">
                      Эскиз {idx + 1}
                    </div>
                    <div className="flex justify-center items-center">
                      <img
                        src={url}
                        alt={`Эскиз ${idx + 1}`}
                        className="max-w-full w-auto max-h-[175mm] h-auto object-contain block mx-auto"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="spec-keep-together mt-5 p-3.5 bg-[#f8fafc] border border-[#e2e8f0] rounded-[6px] text-[10px] text-[#475569] space-y-2 leading-relaxed">
                <p className="whitespace-pre-line">
                  {specificationConfig?.colorNoticeText ||
                    "Заказчик уведомлен, что отображение цветов на мониторах и мобильных устройствах может отличаться от выбранного декора. Цвет декора соответствует исключительно представленному образцу."}
                </p>
                <p className="whitespace-pre-line">
                  {specificationConfig?.sketchesAgreementText ||
                    "Заказчик подтверждает и согласен с эскизами и размерами, указанными на нем, а также с информацией, указывающей на технические особенности элементов продукции."}
                </p>
              </div>
            </div>
          )}

          {/* SPECIFICATION MAIN SECTION */}
          <div className={sketches.length > 0 ? "spec-page-break" : ""}>
            {/* Document Header */}
            <div className="border-b-2 border-[#0f172a] pb-3 mb-5 flex items-baseline justify-between gap-4">
              <h1 className="text-[16px] font-bold uppercase tracking-tight text-[#0f172a]">
                Спецификация к договору № {setData?.contractNumber || "___"} от{" "}
                {formatPrintDate(setData?.contractDate)}
              </h1>
            </div>

            {/* Summary 2-Column Grid */}
            <div className="spec-keep-together mb-5 p-4 bg-[#f8fafc] border border-[#cbd5e1] rounded-[6px] grid grid-cols-2 gap-6 items-start">
              {/* Left column: Contract Sum & Ready Date */}
              <div className="space-y-3">
                <div>
                  <div className="text-[10px] uppercase tracking-wider font-semibold text-[#64748b]">
                    Сумма по договору
                  </div>
                  <div className="text-[20px] font-bold text-[#0f172a] tabular-nums leading-tight mt-0.5">
                    {formatMoney(contractSum)}
                  </div>
                </div>

                {separateItems.length > 0 && (
                  <div className="pt-2.5 border-t border-dashed border-[#cbd5e1] space-y-1 text-[10.5px]">
                    <div className="font-bold text-[#334155] mb-1">Оплачивается отдельно:</div>
                    {separateItems.map((item, idx) => (
                      <div key={idx} className="flex items-baseline justify-between gap-3">
                        <span className="text-[#475569]">— {item.name}:</span>
                        <span className="font-semibold text-[#0f172a] whitespace-nowrap tabular-nums">
                          {formatMoney(item.val)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {setData?.readyDate && !setData?.useSeparateDates && (
                  <div className="pt-2.5 border-t border-[#e2e8f0]">
                    <div className="text-[10px] uppercase tracking-wider font-semibold text-[#64748b]">
                      Дата готовности
                    </div>
                    <div className="text-[13px] font-bold text-[#0f172a] mt-0.5">
                      {formatPrintDate(setData.readyDate, {
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Right column: Price Breakdown */}
              <div className="border-l border-[#e2e8f0] pl-5">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-[#64748b] mb-2">
                  Расшифровка стоимости
                </div>
                <div className="divide-y divide-[#e2e8f0] text-[11px]">
                  <div className="py-1.5 flex items-baseline justify-between gap-3">
                    <span className="text-[#475569]">Продукция (материалы и фасады):</span>
                    <span className="font-semibold text-[#0f172a] whitespace-nowrap tabular-nums">
                      {formatMoney(totalProductionPrice)}
                    </span>
                  </div>
                  <div className="py-1.5 flex items-baseline justify-between gap-3">
                    <span className="text-[#475569]">Фурнитура и комплектующие:</span>
                    <span className="font-semibold text-[#0f172a] whitespace-nowrap tabular-nums">
                      {formatMoney(totalHardwarePrice)}
                    </span>
                  </div>
                  <div className="py-1.5 flex items-baseline justify-between gap-3">
                    <span className="text-[#475569]">Услуги производства:</span>
                    <span className="font-semibold text-[#0f172a] whitespace-nowrap tabular-nums">
                      {formatMoney(totalServicesPrice)}
                    </span>
                  </div>
                  {totalDeliveryPrice > 0 && (
                    <div className="py-1.5 flex items-baseline justify-between gap-3">
                      <span className="text-[#475569]">Доставка:</span>
                      <span className="font-semibold text-[#0f172a] whitespace-nowrap tabular-nums">
                        {formatMoney(totalDeliveryPrice)}
                      </span>
                    </div>
                  )}
                  {totalAssemblyPrice > 0 && (
                    <div className="py-1.5 flex items-baseline justify-between gap-3">
                      <span className="text-[#475569]">Сборка / монтаж:</span>
                      <span className="font-semibold text-[#0f172a] whitespace-nowrap tabular-nums">
                        {formatMoney(totalAssemblyPrice)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Projects Breakdown */}
            {projects.length > 0 && (
              <div className="spec-keep-together mb-4 border border-[#cbd5e1] rounded-[6px] overflow-hidden bg-[#ffffff]">
                <div className="bg-[#f1f5f9] border-b border-[#cbd5e1] px-3 py-2 text-[11px] font-bold text-[#1e293b] uppercase tracking-wide">
                  Состав комплекта
                </div>
                <div className="divide-y divide-[#e2e8f0]">
                  {projects.map((p: any, idx: number) => {
                    let projSum = p.totalPrice || 0;
                    if (projSum === 0 && p.data?.summaryRows) {
                      projSum = p.data.summaryRows.reduce(
                        (acc: number, row: any) => acc + (row.netPaid ?? row.total ?? 0),
                        0
                      );
                    }
                    if (projSum === 0 && p.data?.results) {
                      projSum = Object.values(p.data.results).reduce(
                        (acc: number, r: any) => acc + (r.totalPrice || 0),
                        0
                      );
                    }
                    const projReadyDate =
                      setData?.useSeparateDates && setData?.perProjectDates?.[p.id]
                        ? formatPrintDate(setData.perProjectDates[p.id], {
                            day: "numeric",
                            month: "long",
                            year: "numeric",
                          })
                        : null;

                    return (
                      <div
                        key={p.id || idx}
                        className="px-3 py-2 flex items-center justify-between gap-4"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[#0f172a] text-[11.5px]">
                            {idx + 1}. {p.name || `Проект ${idx + 1}`}
                          </div>
                          {projReadyDate && (
                            <div className="text-[10px] text-[#64748b] mt-0.5">
                              Готовность: {projReadyDate}
                            </div>
                          )}
                        </div>
                        <div className="font-bold text-[#0f172a] text-[12px] whitespace-nowrap tabular-nums">
                          {formatMoney(projSum)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Total Summary Highlight Bar */}
            <div className="spec-keep-together mb-5 px-4 py-3 bg-[#fffbeb] border border-[#fcd34d] rounded-[6px] text-[#0f172a]">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <span className="text-[12px] font-bold uppercase tracking-wide">
                    Общая сумма заказа
                  </span>
                  <span className="text-[10.5px] text-[#475569] ml-2">
                    (изделия, фурнитура и услуги)
                  </span>
                </div>
                <span className="text-[16px] font-bold whitespace-nowrap tabular-nums">
                  {formatMoney(overallSum)}
                </span>
              </div>
              {(totalDeliveryPrice > 0 || totalAssemblyPrice > 0) &&
                (!includes.delivery || !includes.assembly) && (
                  <div className="text-[10px] text-[#475569] mt-1">
                    * Доставка и сборка оплачиваются отдельно согласно условиям договора
                  </div>
                )}
            </div>

            {/* Materials Block */}
            {groupedMaterials.length > 0 && (
              <div className="mb-5 border border-[#cbd5e1] rounded-[6px] overflow-hidden bg-[#ffffff]">
                <div className="bg-[#eff6ff] border-b border-[#cbd5e1] px-3 py-2 text-[11px] font-bold text-[#0f172a] uppercase tracking-wide flex items-center gap-2">
                  <span className="inline-block w-1.5 h-3.5 bg-[#2563eb] rounded-[2px]" />
                  <span>Материалы, кромка и фасады</span>
                </div>
                <div className="p-3.5 space-y-3.5 text-[11px]">
                  {groupedMaterials.map(([projName, items]) => (
                    <div key={projName} className="spec-keep-together space-y-2">
                      {projects.length > 1 && (
                        <div className="font-bold text-[#0f172a] border-b border-[#e2e8f0] pb-1">
                          {projName}
                        </div>
                      )}
                      <div className="space-y-2">
                        {items.body.length > 0 && (
                          <div>
                            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#1e3a8a] mb-0.5">
                              Корпус и материалы:
                            </div>
                            <ul className="list-disc pl-5 space-y-0.5 text-[#1e293b]">
                              {items.body.map((s, i) => (
                                <li key={i}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {items.back.length > 0 && (
                          <div>
                            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#475569] mb-0.5">
                              Задняя стенка:
                            </div>
                            <ul className="list-disc pl-5 space-y-0.5 text-[#1e293b]">
                              {items.back.map((s, i) => (
                                <li key={i}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        {items.facades.length > 0 && (
                          <div>
                            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#1e3a8a] mb-0.5">
                              Фасады:
                            </div>
                            <ul className="list-disc pl-5 space-y-0.5 text-[#1e293b]">
                              {items.facades.map((s, i) => (
                                <li key={i}>{s}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Hardware & Products Table */}
            {hardwareItems.length > 0 && (
              <div className="mb-5 border border-[#cbd5e1] rounded-[6px] overflow-hidden bg-[#ffffff]">
                <div className="bg-[#eef2ff] border-b border-[#cbd5e1] px-3 py-2 text-[11px] font-bold text-[#0f172a] uppercase tracking-wide flex items-center gap-2">
                  <span className="inline-block w-1.5 h-3.5 bg-[#4f46e5] rounded-[2px]" />
                  <span>Товары и комплектующие</span>
                </div>
                <table className="spec-table w-full table-fixed border-collapse text-[10.5px]">
                  <colgroup>
                    <col className="w-[56%]" />
                    <col className="w-[12%]" />
                    <col className="w-[16%]" />
                    <col className="w-[16%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#f1f5f9] text-[#334155] uppercase text-[9.5px] tracking-wider">
                      <th className="text-left px-3 py-2 font-bold border-b border-r border-[#cbd5e1]">
                        Наименование
                      </th>
                      <th className="text-center px-2 py-2 font-bold border-b border-r border-[#cbd5e1]">
                        Кол-во
                      </th>
                      <th className="text-right px-2.5 py-2 font-bold border-b border-r border-[#cbd5e1]">
                        Цена
                      </th>
                      <th className="text-right px-3 py-2 font-bold border-b border-[#cbd5e1]">
                        Сумма
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {hardwareProjectNames.map((projectName: any, pIdx: number) => {
                      const projectHardware = hardwareItems.filter(
                        (item: any) => (item.projectName || projects?.[0]?.name || "Общее") === projectName
                      );
                      if (projectHardware.length === 0) return null;
                      return (
                        <React.Fragment key={pIdx}>
                          {hardwareProjectNames.length > 1 && (
                            <tr>
                              <td
                                colSpan={4}
                                className="px-3 py-1.5 bg-[#eef2ff] font-bold text-[#1e1b4b] border-b border-[#cbd5e1] text-[10.5px]"
                              >
                                {projectName}
                              </td>
                            </tr>
                          )}
                          {projectHardware.map((item: any, idx: number) => {
                            const parsedQty = parseFloat(item.qty);
                            const qtyNum = isNaN(parsedQty) ? 1 : parsedQty;
                            const unitStr = /шт|м|усл|л\.|к-т/i.test(String(item.qty || ""))
                              ? String(item.qty).trim()
                              : `${qtyNum} ${item.unit || "шт"}`;
                            const rowSum =
                              item.netPaid !== undefined
                                ? item.netPaid
                                : item.total !== undefined
                                  ? item.total
                                  : (item.price || 0) * qtyNum;

                            return (
                              <tr key={`${pIdx}-${idx}`} className="border-b border-[#e2e8f0] last:border-b-0">
                                <td className="px-3 py-1.5 border-r border-[#e2e8f0] text-left align-middle text-[#0f172a] break-words">
                                  {item.name}
                                </td>
                                <td className="px-2 py-1.5 border-r border-[#e2e8f0] text-center align-middle whitespace-nowrap tabular-nums text-[#1e293b]">
                                  {unitStr}
                                </td>
                                <td className="px-2.5 py-1.5 border-r border-[#e2e8f0] text-right align-middle whitespace-nowrap tabular-nums text-[#475569]">
                                  {formatMoney(item.price || 0)}
                                </td>
                                <td className="px-3 py-1.5 text-right align-middle whitespace-nowrap tabular-nums font-semibold text-[#0f172a]">
                                  {formatMoney(rowSum)}
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#f8fafc] border-t border-[#cbd5e1]">
                      <td
                        colSpan={3}
                        className="px-3 py-2 text-right font-bold text-[#334155] border-r border-[#e2e8f0]"
                      >
                        Итого по товарам и комплектующим:
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-[#0f172a] whitespace-nowrap tabular-nums">
                        {formatMoney(totalHardwarePrice)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {/* Services Table */}
            {hasServicesSection && (
              <div className="mb-5 border border-[#cbd5e1] rounded-[6px] overflow-hidden bg-[#ffffff]">
                <div className="bg-[#fff7ed] border-b border-[#cbd5e1] px-3 py-2 text-[11px] font-bold text-[#0f172a] uppercase tracking-wide flex items-center gap-2">
                  <span className="inline-block w-1.5 h-3.5 bg-[#f97316] rounded-[2px]" />
                  <span>Услуги, доставка и сборка</span>
                </div>
                <table className="spec-table w-full table-fixed border-collapse text-[10.5px]">
                  <colgroup>
                    <col className="w-[56%]" />
                    <col className="w-[12%]" />
                    <col className="w-[16%]" />
                    <col className="w-[16%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-[#f1f5f9] text-[#334155] uppercase text-[9.5px] tracking-wider">
                      <th className="text-left px-3 py-2 font-bold border-b border-r border-[#cbd5e1]">
                        Наименование услуги
                      </th>
                      <th className="text-center px-2 py-2 font-bold border-b border-r border-[#cbd5e1]">
                        Кол-во
                      </th>
                      <th className="text-right px-2.5 py-2 font-bold border-b border-r border-[#cbd5e1]">
                        Цена
                      </th>
                      <th className="text-right px-3 py-2 font-bold border-b border-[#cbd5e1]">
                        Сумма
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {serviceProjectNames.map((projectName: any, pIdx: number) => {
                      const projectServices = serviceItems.filter(
                        (item: any) => (item.projectName || projects?.[0]?.name || "Общее") === projectName
                      );
                      if (projectServices.length === 0) return null;
                      return (
                        <React.Fragment key={pIdx}>
                          {serviceProjectNames.length > 1 && (
                            <tr>
                              <td
                                colSpan={4}
                                className="px-3 py-1.5 bg-[#fff7ed] font-bold text-[#431407] border-b border-[#cbd5e1] text-[10.5px]"
                              >
                                {projectName}
                              </td>
                            </tr>
                          )}
                          {projectServices.map((item: any, idx: number) => {
                            const parsedQty = parseFloat(item.qty);
                            const qtyNum = isNaN(parsedQty) ? 1 : parsedQty;
                            const unitStr = /шт|м|усл|л\./i.test(String(item.qty || ""))
                              ? String(item.qty).trim()
                              : `${qtyNum} ${item.unit || "усл"}`;
                            const rowSum =
                              item.netPaid !== undefined
                                ? item.netPaid
                                : item.total !== undefined
                                  ? item.total
                                  : (item.price || 0) * qtyNum;

                            return (
                              <tr key={`${pIdx}-${idx}`} className="border-b border-[#e2e8f0]">
                                <td className="px-3 py-1.5 border-r border-[#e2e8f0] text-left align-middle text-[#0f172a] break-words">
                                  {item.name}
                                </td>
                                <td className="px-2 py-1.5 border-r border-[#e2e8f0] text-center align-middle whitespace-nowrap tabular-nums text-[#1e293b]">
                                  {unitStr}
                                </td>
                                <td className="px-2.5 py-1.5 border-r border-[#e2e8f0] text-right align-middle whitespace-nowrap tabular-nums text-[#475569]">
                                  {formatMoney(item.price || 0)}
                                </td>
                                <td className="px-3 py-1.5 text-right align-middle whitespace-nowrap tabular-nums font-semibold text-[#0f172a]">
                                  {formatMoney(rowSum)}
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                    {hasSeparateDeliveryRow && (
                      <tr className="border-b border-[#e2e8f0]">
                        <td className="px-3 py-1.5 border-r border-[#e2e8f0] text-left align-middle text-[#0f172a]">
                          Доставка
                        </td>
                        <td className="px-2 py-1.5 border-r border-[#e2e8f0] text-center align-middle whitespace-nowrap tabular-nums text-[#1e293b]">
                          1 усл
                        </td>
                        <td className="px-2.5 py-1.5 border-r border-[#e2e8f0] text-right align-middle whitespace-nowrap tabular-nums text-[#475569]">
                          {formatMoney(totalDeliveryPrice)}
                        </td>
                        <td className="px-3 py-1.5 text-right align-middle whitespace-nowrap tabular-nums font-semibold text-[#0f172a]">
                          {formatMoney(totalDeliveryPrice)}
                        </td>
                      </tr>
                    )}
                    {hasSeparateAssemblyRow && (
                      <tr className="border-b border-[#e2e8f0]">
                        <td className="px-3 py-1.5 border-r border-[#e2e8f0] text-left align-middle text-[#0f172a]">
                          Сборка / монтаж
                        </td>
                        <td className="px-2 py-1.5 border-r border-[#e2e8f0] text-center align-middle whitespace-nowrap tabular-nums text-[#1e293b]">
                          1 усл
                        </td>
                        <td className="px-2.5 py-1.5 border-r border-[#e2e8f0] text-right align-middle whitespace-nowrap tabular-nums text-[#475569]">
                          {formatMoney(totalAssemblyPrice)}
                        </td>
                        <td className="px-3 py-1.5 text-right align-middle whitespace-nowrap tabular-nums font-semibold text-[#0f172a]">
                          {formatMoney(totalAssemblyPrice)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#f8fafc] border-t border-[#cbd5e1]">
                      <td
                        colSpan={3}
                        className="px-3 py-2 text-right font-bold text-[#334155] border-r border-[#e2e8f0]"
                      >
                        Итого по услугам:
                      </td>
                      <td className="px-3 py-2 text-right font-bold text-[#0f172a] whitespace-nowrap tabular-nums">
                        {formatMoney(servicesSectionSum)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}

            {/* Approval Notice & Signatures */}
            <div className="spec-keep-together mt-6 pt-4 border-t border-[#cbd5e1] space-y-5">
              <div className="p-3.5 bg-[#f8fafc] border border-[#e2e8f0] rounded-[6px] text-[10.5px] text-[#334155]">
                <div className="font-bold text-[#0f172a] mb-1">Согласование спецификации</div>
                <p className="whitespace-pre-line leading-relaxed">
                  {specificationConfig?.approvalText ||
                    "Заказчик подтверждает и согласен со Спецификацией к заказу. Внесенные изменения после подписания могут повлечь изменение стоимости и сроков."}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-10 pt-2 text-[11px] text-[#1e293b]">
                <div>
                  <div className="font-bold mb-6">Исполнитель:</div>
                  <div className="border-b border-[#334155] w-full mb-1" />
                  <div className="flex justify-between text-[9.5px] text-[#64748b]">
                    <span>подпись / расшифровка</span>
                    <span>М.П.</span>
                  </div>
                </div>
                <div>
                  <div className="font-bold mb-6">Заказчик:</div>
                  <div className="border-b border-[#334155] w-full mb-1" />
                  <div className="flex justify-between text-[9.5px] text-[#64748b]">
                    <span>подпись / расшифровка</span>
                    <span>дата</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated, conflict-free A4 Print & PDF Export styles */}
      <style
        dangerouslySetInnerHTML={{
          __html: `
            .spec-pdf-exporting {
              width: 182mm !important;
              max-width: 182mm !important;
              min-height: 0 !important;
              margin: 0 !important;
              padding: 0 !important;
              box-shadow: none !important;
              border-radius: 0 !important;
            }
            .spec-page-break {
              page-break-before: always;
              break-before: page;
            }
            .spec-keep-together {
              page-break-inside: avoid;
              break-inside: avoid;
            }
            .spec-table thead {
              display: table-header-group;
            }
            .spec-table tfoot {
              display: table-row-group;
            }
            .spec-table tr {
              page-break-inside: avoid;
              break-inside: avoid;
            }

            @media print {
              @page {
                size: A4 portrait;
                margin: 12mm 14mm;
              }

              html, body {
                margin: 0 !important;
                padding: 0 !important;
                width: 100% !important;
                height: auto !important;
                background: #ffffff !important;
                overflow: visible !important;
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }

              /* Completely remove the rest of the app from print layout so no ghost pages or offsets occur */
              body > *:not(.spec-print-portal) {
                display: none !important;
              }

              .spec-print-portal {
                display: block !important;
                position: static !important;
                inset: auto !important;
                width: 100% !important;
                max-width: none !important;
                height: auto !important;
                margin: 0 !important;
                padding: 0 !important;
                background: #ffffff !important;
                overflow: visible !important;
              }

              .spec-no-print {
                display: none !important;
              }

              .spec-preview-stage {
                display: block !important;
                padding: 0 !important;
                margin: 0 !important;
                overflow: visible !important;
              }

              .spec-print-sheet {
                width: 100% !important;
                max-width: none !important;
                min-height: 0 !important;
                margin: 0 !important;
                padding: 0 !important;
                box-shadow: none !important;
                border: none !important;
                border-radius: 0 !important;
                background: #ffffff !important;
              }

              /* Override overly aggressive global table borders from index.css */
              .spec-print-portal .spec-table {
                border-collapse: collapse !important;
                border: none !important;
              }
              .spec-print-portal .spec-table th {
                border: none !important;
                border-bottom: 1px solid #94a3b8 !important;
                border-right: 1px solid #cbd5e1 !important;
                background-color: #f1f5f9 !important;
              }
              .spec-print-portal .spec-table th:last-child,
              .spec-print-portal .spec-table td:last-child {
                border-right: none !important;
              }
              .spec-print-portal .spec-table td {
                border: none !important;
                border-bottom: 1px solid #e2e8f0 !important;
                border-right: 1px solid #e2e8f0 !important;
              }
              .spec-print-portal .spec-table tbody tr:last-child td {
                border-bottom: none !important;
              }
              .spec-print-portal .spec-table tfoot td {
                border-top: 1px solid #94a3b8 !important;
                border-bottom: none !important;
                background-color: #f8fafc !important;
              }
            }
          `,
        }}
      />
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
};
