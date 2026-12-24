import React, { useEffect, useMemo, useState, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Sparkles,
  ChevronRight,
  ChevronLeft,
  X,
  CheckCircle2,
  Compass,
} from "lucide-react";

export interface OnboardingTourProps {
  isOpen: boolean;
  onClose: () => void;
  companyType?: string;
  hasConnectedProduction: boolean;
  isBitrix24Mode: boolean;
  isDealMode?: boolean;
  companyName?: string;
  onNavigateTab?: (tab: string) => void;
}

interface TourStep {
  id: string;
  title: string;
  description: string;
  tip?: string;
  selectors: string[];
  badge: string;
}

interface RectBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

function isProductionProfile(companyType?: string): boolean {
  const t = String(companyType || "").toLowerCase();
  return t.includes("производств");
}

function findVisibleTargetRect(selectors: string[]): RectBox | null {
  if (typeof document === "undefined") return null;
  for (const sel of selectors) {
    try {
      const els = Array.from(document.querySelectorAll(sel)) as HTMLElement[];
      for (const el of els) {
        const rect = el.getBoundingClientRect();
        if (rect.width > 4 && rect.height > 4) {
          const pad = 6;
          return {
            left: Math.max(4, rect.left - pad),
            top: Math.max(4, rect.top - pad),
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
          };
        }
      }
    } catch (_) {}
  }
  return null;
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  isOpen,
  onClose,
  companyType,
  hasConnectedProduction,
  isBitrix24Mode,
  isDealMode = false,
  companyName,
}) => {
  const isProd = isProductionProfile(companyType);

  const steps: TourStep[] = useMemo(() => {
    const crmOrWebStep: TourStep = isBitrix24Mode
      ? {
          id: "crm-web-access",
          badge: "Доступ на сайт",
          title: "Вход на сайт mebel-plan.ru с телефона и ПК",
          description:
            "Вы сейчас работаете внутри Битрикс24. Чтобы открывать проекты, калькулятор и 3D с телефона или любого браузера напрямую, укажите ваш e-mail в разделе «Настройки → Битрикс24» и получите пароль для входа на https://mebel-plan.ru.",
          tip: "Если аккаунт на сайте уже есть — там же его можно привязать в один клик, чтобы не терять пароль.",
          selectors: ['[data-tour="settings"]', '[data-tour="b24-banner"]'],
        }
      : {
          id: "connect-bitrix24",
          badge: "CRM Битрикс24",
          title: "Установите «Мебель План» из Маркетплейса Битрикс24",
          description:
            "Вы можете установить приложение «Мебель План» прямо из Маркетплейса Битрикс24, чтобы работать со сделками, проектами и чатами прямо внутри вашего портала.",
          selectors: ['[data-tour="settings"]'],
        };

    const markupsStep: TourStep = {
      id: "markups-setup",
      badge: "Обязательная настройка • Наценки",
      title: "Настройте раздел «Наценки» под вашу маржу",
      description: isProd
        ? "Перейдите в «Настройки → Наценки» — это главный финансовый раздел, где задаются отпускные коэффициенты и спеццены для розницы, дизайнеров и салонов-партнёров по ЛДСП, фасадам, фурнитуре, брендам и услугам цеха."
        : "Обязательно откройте «Настройки → Наценки» в начале работы. Это раздел ценообразования, где задаются ваши коэффициенты наценки для розничных клиентов, дизайнеров и опта по материалам, фасадам, фурнитуре, брендам и услугам.",
      tip: "После настройки «Наценок» калькулятор, итоговая смета и ИИ-бот будут автоматически считать финальную цену продажи и защищать вашу прибыль.",
      selectors: ['[data-tour="settings"]', '[data-tour="summary"]'],
    };

    const productsStep: TourStep = {
      id: "products-catalog",
      badge: "Каталог • Товары",
      title: "Раздел «Товары»: фурнитура, техника и чек-лист продаж",
      description:
        "Здесь собрана база комплектующих: петли, направляющие, сушилки, цоколи, столешницы, стеновые панели, мойки, смесители, фильтры и аксессуары. Работают фильтры по параметрам (бренды, размеры, типы), добавление своих товаров и категорий, а также модерация.",
      tip: "Добавляйте позиции сразу в текущий расчёт и используйте встроенный «Чек-лист продаж», чтобы ничего не забыть предложить клиенту.",
      selectors: ['[data-tour="products"]'],
    };

    const projectsStep: TourStep = {
      id: "projects-overview",
      badge: "Проекты расчётов",
      title: "Проекты для менеджеров и дизайнеров",
      description:
        "В разделе «Проекты» менеджеры и дизайнеры создают и ведут расчёты мебели: добавляют модули и корпуса (вручную, из Базис-Мебельщика или 3D-конструктора), выбирают ЛДСП, фасады, столешницы, фурнитуру, технику, доставку и сборку.",
      tip: "В каждом проекте можно сохранять несколько вариантов бюджета, печатать брендированное КП в PDF, выгружать позиции в сделку Битрикс24 и отправлять заказ на производство.",
      selectors: ['[data-tour="projects"]', '[data-tour="b24-dashboard"]', '[data-tour="calculator"]'],
    };

    const aiBotStep: TourStep = {
      id: "ai-bot-guide",
      badge: "Автоматизация • Бот ИИ",
      title: "ИИ-менеджер ВКонтакте: возможности и настройка",
      description:
        "В «Настройки → Бот ВКонтакте (ИИ)» подключается ваша группа ВК: бот сам уточнит у клиента детали (посудомойка, стиральная машина, техника, размеры), выдержит заданную паузу перед ответом и рассчитает смету, создав готовый проект и заявку в CRM.",
      tip: "В настройках бота задаётся шаблон по умолчанию (фасады, петли, направляющие, ЛДСП), время задержки ответа, промпт-правила и баланс с историей списаний.",
      selectors: ['[data-tour="settings"]'],
    };

    if (isProd) {
      return [
        {
          id: "welcome-prod",
          badge: "Старт • Производство",
          title: `Добро пожаловать${companyName ? `, ${companyName}` : ""}!`,
          description:
            "Профиль «Мебельное производство» объединяет приём заказов от салонов-партнёров, управление себестоимостью и ценами цеха, проекты, склад, ИИ-бота и выгрузку в сделки Битрикс24.",
          tip: "Пройдём короткий обзор по ключевым разделам, чтобы вы сразу настроили расчёты и работу с партнёрами.",
          selectors: [],
        },
        markupsStep,
        {
          id: "prod-partner-orders",
          badge: "B2B Заказы",
          title: "Заявки от салонов и анализ маржи",
          description:
            "В разделе «Заказы партнёров» появляются заказы от подключённых салонов и дизайнеров. Внутри «Анализа заказа» отображается ваша выручка от партнёра, внутренняя закупка и чистая прибыль цеха.",
          tip: "При создании сделки в Битрикс24 передаётся именно ваша цена для партнёра, а не розничная цена салона.",
          selectors: ['[data-tour="partner-orders"]', '[data-tour="projects"]'],
        },
        {
          id: "prod-prices",
          badge: "Прайс и цех",
          title: "База цен, производство и склад",
          description:
            "В «Базе цен» и «Производстве» настраиваются закупочные и отпускные цены на ЛДСП, МДФ, фурнитуру, распил и кромление, а в «Складе» контролируются остатки. Подключённые салоны считают проекты по вашему прайсу.",
          selectors: ['[data-tour="price"]', '[data-tour="production"]', '[data-tour="warehouse"]'],
        },
        productsStep,
        projectsStep,
        aiBotStep,
        crmOrWebStep,
      ];
    }

    if (hasConnectedProduction) {
      return [
        {
          id: "welcome-salon-linked",
          badge: "Старт • Салон с производством",
          title: `Добро пожаловать${companyName ? `, ${companyName}` : ""}!`,
          description:
            "Ваш аккаунт уже подключён к партнёрскому производству. Актуальные материалы, фурнитура и базовые стоимости подгружаются автоматически — можно сразу считать заказы и формировать КП.",
          selectors: [],
        },
        markupsStep,
        {
          id: "salon-calc",
          badge: "Калькулятор и смета",
          title: "Калькулятор, Базис, 3D и Итоговый расчёт",
          description:
            "Собирайте изделия в «Калькуляторе» (вручную, из отчёта Базиса или в 3D-сцене), а в «Итоговом расчёте» проверяйте детализацию по материалам, фурнитуре, услугам и итоговую стоимость для клиента.",
          selectors: ['[data-tour="calculator"]', '[data-tour="summary"]'],
        },
        productsStep,
        projectsStep,
        {
          id: "salon-transfer",
          badge: "Передача на фабрику",
          title: "Отправка заказа в производство и мессенджер",
          description:
            "Когда клиент согласовал расчёт, нажмите «Оформить и передать» — заказ уйдёт на подключённую фабрику. Переписка с технологами, общий чат с пересылкой сообщений и создание задач в Битрикс24 доступны в «Мессенджере».",
          selectors: ['[data-tour="messenger"]', '[data-tour="projects"]'],
        },
        aiBotStep,
        crmOrWebStep,
      ];
    }

    return [
      {
        id: "welcome-salon-solo",
        badge: "Старт • Салон / Дизайнер",
        title: `Добро пожаловать${companyName ? `, ${companyName}` : ""}!`,
        description:
          "Вы можете вести расчёты по собственной базе материалов и фурнитуры или в пару кликов подключить партнёрское мебельное производство для автоматической передачи заказов.",
        selectors: [],
      },
      markupsStep,
      {
        id: "solo-connect-prod",
        badge: "Партнёрство и прайс",
        title: "Подключите производство или свою базу цен",
        description:
          "Откройте «Выбор производства», чтобы подключиться к проверенной фабрике и считать по её прайсу, либо заполните свои материалы, фасады, фурнитуру и услуги в «Базе цен».",
        selectors: ['[data-tour="production"]', '[data-tour="price"]'],
      },
      {
        id: "solo-calc",
        badge: "Калькулятор и смета",
        title: "Быстрый расчёт мебели и сметы",
        description:
          "В «Калькуляторе» доступны расчёт корпусной мебели, импорт из Базиса и 3D-конструктор, а в «Итоговом расчёте» — подробная смета с автоматическим применением настроенных вами наценок.",
        selectors: ['[data-tour="calculator"]', '[data-tour="summary"]'],
      },
      productsStep,
      projectsStep,
      aiBotStep,
      crmOrWebStep,
    ];
  }, [isProd, hasConnectedProduction, isBitrix24Mode, isDealMode, companyName]);

  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== "undefined" ? window.innerWidth : 1200,
    h: typeof window !== "undefined" ? window.innerHeight : 800,
  }));
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [measuredCardHeight, setMeasuredCardHeight] = useState<number>(380);

  useEffect(() => {
    if (isOpen) {
      setStepIndex(0);
    }
  }, [isOpen]);

  const currentStep = steps[Math.min(stepIndex, Math.max(0, steps.length - 1))];

  const updateMeasurement = useCallback(() => {
    if (!isOpen || !currentStep) return;
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    setTargetRect(findVisibleTargetRect(currentStep.selectors));
    if (cardRef.current) {
      const h = cardRef.current.getBoundingClientRect().height;
      if (h > 40) setMeasuredCardHeight(Math.ceil(h));
    }
  }, [isOpen, currentStep]);

  useEffect(() => {
    if (!isOpen) return;
    updateMeasurement();
    const timer = setTimeout(updateMeasurement, 80);
    const raf = requestAnimationFrame(updateMeasurement);
    window.addEventListener("resize", updateMeasurement);
    window.addEventListener("scroll", updateMeasurement, true);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", updateMeasurement);
      window.removeEventListener("scroll", updateMeasurement, true);
    };
  }, [isOpen, stepIndex, updateMeasurement]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowRight") {
        if (stepIndex < steps.length - 1) setStepIndex((i) => i + 1);
        else onClose();
      } else if (e.key === "ArrowLeft") {
        if (stepIndex > 0) setStepIndex((i) => i - 1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, stepIndex, steps.length, onClose]);

  if (!isOpen || !currentStep) return null;

  const cardWidth = Math.min(390, Math.max(280, viewport.w - 24));
  const cardHeight = Math.min(measuredCardHeight || 380, Math.max(180, viewport.h - 24));

  let cardStyle: React.CSSProperties;
  if (!targetRect) {
    cardStyle = {
      left: Math.max(12, Math.round((viewport.w - cardWidth) / 2)),
      top: Math.max(12, Math.round((viewport.h - cardHeight) / 2)),
      width: cardWidth,
    };
  } else {
    const spaceRight = viewport.w - (targetRect.left + targetRect.width);
    const spaceBelow = viewport.h - (targetRect.top + targetRect.height);

    let left = targetRect.left;
    let top = targetRect.top + targetRect.height + 14;

    // Prefer side placement on wide desktop if target is in left sidebar
    if (targetRect.left < 280 && spaceRight >= cardWidth + 24) {
      left = targetRect.left + targetRect.width + 14;
      // Align with target if it fits, otherwise clamp strictly inside viewport
      top = Math.min(targetRect.top, viewport.h - cardHeight - 12);
    } else if (spaceBelow < cardHeight + 20 && targetRect.top > cardHeight + 20) {
      top = targetRect.top - cardHeight - 14;
    }

    left = Math.max(12, Math.min(left, viewport.w - cardWidth - 12));
    top = Math.max(12, Math.min(top, viewport.h - cardHeight - 12));

    cardStyle = { left, top, width: cardWidth };
  }

  const isLastStep = stepIndex >= steps.length - 1;

  const tourUi = (
    <div
      className="fixed inset-0 z-[450] select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Обучение по платформе Мебель План"
    >
      {/* Dimmed backdrop with crisp SVG spotlight cutout */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-auto"
        onClick={onClose}
      >
        <defs>
          <mask id="meb-tour-spotlight-mask">
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {targetRect && (
              <rect
                x={targetRect.left}
                y={targetRect.top}
                width={targetRect.width}
                height={targetRect.height}
                rx="10"
                ry="10"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(15, 23, 42, 0.62)"
          mask="url(#meb-tour-spotlight-mask)"
        />
      </svg>

      {/* Highlight ring around target UI control */}
      {targetRect && (
        <div
          className="fixed pointer-events-none rounded-[10px] ring-2 ring-blue-400 shadow-[0_0_0_4px_rgba(59,130,246,0.28)] transition-all duration-200"
          style={{
            left: targetRect.left,
            top: targetRect.top,
            width: targetRect.width,
            height: targetRect.height,
          }}
        />
      )}

      {/* Floating Tour Tooltip Card */}
      <div
        ref={cardRef}
        className="fixed bg-white rounded-2xl shadow-2xl border border-slate-200 p-5 text-left transition-all duration-200 pointer-events-auto max-h-[calc(100vh-24px)] overflow-y-auto"
        style={cardStyle}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 mb-2.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200/80 px-2.5 py-0.5 rounded-md">
            <Compass className="w-3.5 h-3.5 shrink-0" />
            <span>{currentStep.badge}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть обучение"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h3 className="text-[15px] font-extrabold text-slate-900 leading-snug mb-1.5">
          {currentStep.title}
        </h3>
        <p className="text-xs text-slate-600 leading-relaxed mb-3">
          {currentStep.description}
        </p>

        {currentStep.tip && (
          <div className="mb-3.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] text-slate-600 leading-relaxed flex items-start gap-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
            <span>{currentStep.tip}</span>
          </div>
        )}

        {/* Step progress bars */}
        <div className="flex items-center gap-1.5 mb-3.5">
          {steps.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStepIndex(idx)}
              aria-label={`Шаг ${idx + 1}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === stepIndex
                  ? "w-6 bg-blue-600"
                  : idx < stepIndex
                  ? "w-3 bg-blue-300"
                  : "w-2 bg-slate-200"
              }`}
            />
          ))}
          <span className="ml-auto text-[11px] font-bold text-slate-400 tabular-nums">
            {stepIndex + 1} / {steps.length}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer whitespace-nowrap"
          >
            Пропустить обучение
          </button>

          <div className="flex items-center gap-1.5">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Назад</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isLastStep) onClose();
                else setStepIndex((i) => i + 1);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              {isLastStep ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Завершить</span>
                </>
              ) : (
                <>
                  <span>Далее</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(tourUi, document.body);
  }
  return tourUi;
};
