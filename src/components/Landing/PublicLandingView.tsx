import { useState, useEffect, useMemo } from "react";
import { 
  ShoppingCart, 
  Plus, 
  Minus, 
  Trash2, 
  Phone, 
  Mail, 
  MapPin, 
  Search, 
  Check, 
  CheckCircle2,
  Loader2, 
  X, 
  ImageIcon, 
  Eye, 
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Sparkles,
  Link2,
  Flame,
  Home,
  Layers,
  Box,
  Settings,
  Wrench,
  Sparkle,
  Tag,
  Droplet,
  Lightbulb,
  Percent,
  Compass,
  Grid,
  Sliders,
  Maximize,
  ShoppingBag,
  FolderHeart,
  HardDrive,
  ArrowLeftRight
} from "lucide-react";

import { transliterate } from "../../lib/utils";
import {
  type CategorySchemasMap,
  resolveProductCustomParamValue,
  formatCustomParamValue,
} from "../Products/CategorySchemaModal";

interface PublicLandingViewProps {
  aliasOrId: string;
  initialSubPath?: string;
}

const GRADIENT_CLASSES: Record<string, string> = {
  "blue-indigo": "from-blue-600 to-indigo-700",
  "emerald-teal": "from-emerald-600 to-teal-700",
  "slate-gray": "from-slate-700 to-slate-900",
  "orange-rose": "from-orange-500 to-rose-600",
  "purple-violet": "from-purple-600 to-violet-800",
};

function resolveCategoryFromSubpath(cats: string[], subPath?: string, storefrontAlias?: string): string {
  let actualSubpath = subPath || "";
  if (storefrontAlias && actualSubpath.startsWith(storefrontAlias)) {
    const withoutStore = actualSubpath.substring(storefrontAlias.length);
    if (withoutStore.startsWith("/")) {
      actualSubpath = withoutStore.substring(1);
    } else {
      actualSubpath = "";
    }
  }

  const norm = actualSubpath.toLowerCase().trim();
  if (norm === "" || norm === "catalog" || norm === "all" || norm === "vse") return ""; // Show all products
  
  if (norm === "moduli" || norm === "modules") {
    const matched = cats.find(c => c.toLowerCase().includes("модули") || c.toLowerCase().includes("модуль"));
    if (matched) return matched;
  }
  if (norm === "kuhni" || norm === "kitchens" || norm === "sets") {
    const matched = cats.find(c => c.toLowerCase().includes("гарнитур") || c.toLowerCase().includes("кухни"));
    if (matched) return matched;
  }
  const directMatch = cats.find(c => c.toLowerCase() === norm || transliterate(c) === norm);
  if (directMatch) return directMatch;
  return cats[0] || "";
}

function categoryToSubpath(category: string): string {
  if (!category) return "catalog";
  const norm = category.toLowerCase();
  if (norm.includes("модули") || norm.includes("модуль")) return "moduli";
  if (norm.includes("гарнитур") || norm.includes("кухни")) return "kuhni";
  if (norm.includes("фасад")) return "fasady";
  if (norm.includes("столешн")) return "stoleshnicy";
  if (norm.includes("петл")) return "petli";
  if (norm.includes("сушител") || norm.includes("посуд")) return "posudosushiteli";
  return transliterate(category) || "catalog";
}

function updateUrlSubpath(category: string, companySlug: string, storefrontAlias?: string) {
  if (!companySlug) return;
  const sub = categoryToSubpath(category);
  const hostname = window.location.hostname;
  const isCustomDomain = hostname !== 'localhost' && hostname !== '127.0.0.1' && !hostname.includes('.run.app') && !hostname.includes('mebel-plan.ru');
  const isCPath = window.location.pathname.startsWith("/c/");
  
  let newPath = "";
  if (isCustomDomain) {
    newPath = `/${sub && sub !== "catalog" ? sub : ""}`;
  } else {
    newPath = isCPath ? `/c/${companySlug}` : `/${companySlug}`;
    if (storefrontAlias) {
      newPath += `/${storefrontAlias}`;
    }
    if (sub && sub !== "catalog") {
      newPath += `/${sub}`;
    }
  }
  
  if (window.location.pathname !== newPath) {
    window.history.pushState({ category }, "", newPath);
  }
}

function getCategoryIcon(cat: string, className = "w-4 h-4") {
  const norm = cat.toLowerCase();
  if (norm.includes("модул")) return <Layers className={className} />;
  if (norm.includes("гарнитур") || norm.includes("кухни")) return <Home className={className} />;
  if (norm.includes("петл")) return <Settings className={className} />;
  if (norm.includes("выдвиж") || norm.includes("системы")) return <Sliders className={className} />;
  if (norm.includes("освещ") || norm.includes("свет")) return <Lightbulb className={className} />;
  if (norm.includes("крепеж") || norm.includes("цокол")) return <Wrench className={className} />;
  if (norm.includes("оснащ") || norm.includes("шкаф")) return <FolderHeart className={className} />;
  if (norm.includes("корзин")) return <ShoppingBag className={className} />;
  if (norm.includes("столешн") || norm.includes("стеновы")) return <Maximize className={className} />;
  if (norm.includes("мойк") || norm.includes("смесител") || norm.includes("фильтр")) return <Droplet className={className} />;
  if (norm.includes("ручк") || norm.includes("крючк")) return <Compass className={className} />;
  if (norm.includes("сушител") || norm.includes("посуд")) return <Grid className={className} />;
  if (norm.includes("акци") || norm.includes("промо") || norm.includes("скид")) return <Flame className={`${className} text-amber-500 fill-amber-500 animate-pulse`} />;
  return <Tag className={className} />;
}

export function PublicLandingView({ aliasOrId, initialSubPath }: PublicLandingViewProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [company, setCompany] = useState<any>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [componentProducts, setComponentProducts] = useState<any[]>([]);
  const [categorySchemas, setCategorySchemas] = useState<CategorySchemasMap>({});
  const [generalSettings, setGeneralSettings] = useState<any>(null);
  const [prices, setPrices] = useState<Record<string, number>>({});
  
  // Shopping Cart state
  const [cart, setCart] = useState<Record<string, { product: any; qty: number; price: number; variationId?: string; equipmentOverrides?: Record<string, string> }>>({});
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [expandedAnalogKey, setExpandedAnalogKey] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("");
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [priceRange, setPriceRange] = useState<{ min: string, max: string }>({ min: "", max: "" });
  const [categoryParamFilters, setCategoryParamFilters] = useState<Record<string, string>>({});
  const [customParamFilters, setCustomParamFilters] = useState<Record<string, string>>({});
  const [selectedProductDetail, setSelectedProductDetail] = useState<any | null>(null);
  const [selectedVariationId, setSelectedVariationId] = useState<string | null>(null);
  const [selectedCompanionIds, setSelectedCompanionIds] = useState<Set<string>>(new Set());
  
  // Checkout Form state
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerComment, setCustomerComment] = useState("");
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<string | null>(null);

  // Fetch public data on load
  useEffect(() => {
    // Try to load from cache first for instant render
    const cacheKey = `meb_public_cache:${aliasOrId}`;
    const cached = localStorage.getItem(cacheKey);
    if (cached) {
      try {
        const data = JSON.parse(cached);
        if (data.company) {
          setCompany(data.company);
          setProducts(data.products || []);
          setComponentProducts(data.componentProducts || []);
          setCategorySchemas(data.categorySchemas || {});
          setGeneralSettings(data.generalSettings);
          setPrices(data.prices || {});
          
          const cats = Array.from(new Set((data.products || []).map((p: any) => p.category))) as string[];
          if (cats.length > 0) {
            const storefrontAlias = data?.generalSettings?.landingPage?.alias || "";
            const resolvedCat = resolveCategoryFromSubpath(cats, initialSubPath, storefrontAlias);
            setSelectedCategory(resolvedCat);
            if (!initialSubPath && storefrontAlias) {
               updateUrlSubpath(resolvedCat, aliasOrId, storefrontAlias);
            }
          }
          setLoading(false); // Instant load
        }
      } catch (_) {}
    }

    async function loadPublicData() {
      try {
        if (!cached) setLoading(true);
        setError(null);
        const res = await fetch(`/api/public/company/${aliasOrId}`);
        if (!res.ok) {
          if (res.status === 404) {
            throw new Error("Компания или страница каталога не найдена");
          }
          throw new Error("Не удалось загрузить каталог товаров");
        }
        const data = await res.json();
        
        // Save to cache for next time
        try {
          localStorage.setItem(cacheKey, JSON.stringify(data));
        } catch (e) {
          console.warn("Failed to save public landing cache:", e);
          if (e instanceof Error && e.name === 'QuotaExceededError') {
             Object.keys(localStorage).forEach(key => {
               if (key.startsWith('meb_public_cache:')) {
                 localStorage.removeItem(key);
               }
             });
          }
        }
        
        setCompany(data.company);
        setProducts(data.products || []);
        setComponentProducts(data.componentProducts || []);
        setCategorySchemas(data.categorySchemas || {});
        setGeneralSettings(data.generalSettings);
        setPrices(data.prices || {});
        
        const cats = Array.from(new Set((data.products || []).map((p: any) => p.category))) as string[];
        if (cats.length > 0) {
          const storefrontAlias = data?.generalSettings?.landingPage?.alias || "";
          const resolvedCat = resolveCategoryFromSubpath(cats, initialSubPath, storefrontAlias);
          setSelectedCategory(resolvedCat);
          
          if (!initialSubPath && storefrontAlias) {
             updateUrlSubpath(resolvedCat, aliasOrId, storefrontAlias);
          }
        }
      } catch (err: any) {
        if (!cached) setError(err.message || "Ошибка соединения с сервером");
      } finally {
        setLoading(false);
      }
    }
    loadPublicData();
  }, [aliasOrId, initialSubPath]);

  // Combined lookup map including hidden component/companion/analog items returned separately from API
  const allProductsById = useMemo(() => {
    const map = new Map<string, any>();
    for (const p of componentProducts) {
      if (p?.id) map.set(String(p.id), p);
    }
    for (const p of products) {
      if (p?.id) map.set(String(p.id), p);
    }
    return map;
  }, [products, componentProducts]);

  const findProductById = (id: any) => {
    if (id === null || id === undefined) return undefined;
    return allProductsById.get(String(id));
  };

  // Compute standard retail coefficient
  const getProductCoefficient = (product: any): number => {
    if (!generalSettings) return 1.5; // fallback
    
    // Resolve brand coefficients
    const brand = product.brand || "";
    const categoryId = `cat_${product.category}`;
    
    // If custom coeffs are used
    if (product.useCustomCoeffs) {
      if (product.customCoeffRetail !== undefined && product.customCoeffRetail > 0) {
        return product.customCoeffRetail;
      }
    }
    
    // Fallback to resolve brand coefficient in generalSettings
    const bCoeffs = generalSettings.coefficients?.retail || {};
    const catCoeffs = bCoeffs[categoryId];
    
    if (catCoeffs) {
      if (typeof catCoeffs === "object") {
        return catCoeffs[brand] || catCoeffs["standard"] || 1.5;
      }
      return parseFloat(catCoeffs) || 1.5;
    }
    
    return 1.5;
  };

  // Calculate retail price for a product
  const getProductRetailPrice = (product: any, variationId?: string | null, includedCompanionIds?: Set<string>): number => {
    const coeff = getProductCoefficient(product);
    
    let basePrice = product.purchasePrice !== undefined ? product.purchasePrice : (product.price || 0);
    
    if (variationId && product.variations) {
      const variation = product.variations.find((v: any) => v.id === variationId);
      if (variation) {
        basePrice = variation.purchasePrice;
      }
    }
    
    let mainPrice = Math.round(basePrice * coeff);

    // If there are required companion products, add only SELECTED ones
    if (product.requiredProducts && product.requiredProducts.length > 0) {
      let companionTotal = 0;
      product.requiredProducts.forEach((rp: any) => {
        // If includedCompanionIds is provided, check if this companion is selected
        // If NOT provided (e.g. in grid view), we show price with ALL companions by default or as defined
        const isSelected = includedCompanionIds ? includedCompanionIds.has(String(rp.id)) : true;
        
        if (isSelected) {
          const cp = findProductById(rp.id);
          if (cp) {
            const cpCoeff = getProductCoefficient(cp);
            const cpBasePrice = cp.purchasePrice !== undefined ? cp.purchasePrice : (cp.price || 0);
            companionTotal += rp.qty * Math.round(cpBasePrice * cpCoeff);
          }
        }
      });
      mainPrice += companionTotal;
    }

    return mainPrice;
  };

  // Get categories and brands list
  const categories = useMemo(() => {
    const landing = company?.landingPage || {};
    const baseCategories = Array.from(new Set(products.map(p => p.category))) as string[];
    const visibleSet = landing.visibleCategories && landing.visibleCategories.length > 0
      ? new Set(landing.visibleCategories.map((c: string) => c.trim().toLowerCase()))
      : null;
    
    return baseCategories.filter(cat => {
      if (cat === "Акционные товары") {
        return landing.showPromoSection && landing.promoDisplayType === "category";
      }
      if (visibleSet) {
        return visibleSet.has(cat.trim().toLowerCase());
      }
      return true;
    });
  }, [products, company]);

  const promoProducts = useMemo(() => {
    const landing = company?.landingPage || {};
    const hiddenIds = new Set(landing.hiddenProductIds || []);
    return products.filter(p => p.category === "Акционные товары" && !hiddenIds.has(String(p.id)));
  }, [products, company]);

  const [activePromoIndex, setActivePromoIndex] = useState(0);

  useEffect(() => {
    if (promoProducts.length > 1) {
      const interval = setInterval(() => {
        setActivePromoIndex(prev => (prev + 1) % promoProducts.length);
      }, 5000);
      return () => clearInterval(interval);
    }
  }, [promoProducts]);

  const availableBrands = useMemo(() => {
    const brands = products
      .filter(p => !selectedCategory || p.category === selectedCategory)
      .map(p => p.brand)
      .filter(Boolean);
    return Array.from(new Set(brands)) as string[];
  }, [products, selectedCategory]);
  
  // Reset category-specific and custom filters when switching category
  useEffect(() => {
    setCategoryParamFilters({});
    setCustomParamFilters({});
  }, [selectedCategory]);

  // Built-in category filter definitions matching ERP catalog structure
  const builtInCategoryFilters = useMemo(() => {
    if (!selectedCategory) return [];
    const catNorm = selectedCategory.trim().toLowerCase();
    const catProducts = products.filter(
      (p) => (p.category || "").trim().toLowerCase() === catNorm
    );
    if (catProducts.length === 0) return [];

    type FilterDef = {
      key: string;
      label: string;
      kind: "pills" | "select";
      unit?: string;
      numeric?: boolean;
      preferredOrder?: string[];
      extract: (p: any) => string;
    };

    const strVal = (v: any) => (v === null || v === undefined ? "" : String(v).trim());

    let defs: FilterDef[] = [];
    if (catNorm === "кухонные модули") {
      defs = [
        {
          key: "moduleGroup",
          label: "Группа",
          kind: "pills",
          preferredOrder: ["Нижние", "Верхние", "Антресоли", "Пеналы"],
          extract: (p) => strVal(p.moduleGroup),
        },
        { key: "moduleHeight", label: "Высота", kind: "select", unit: "мм", numeric: true, extract: (p) => strVal(p.moduleHeight) },
        { key: "moduleType", label: "Тип", kind: "select", extract: (p) => strVal(p.moduleType) },
        { key: "moduleDepth", label: "Глубина", kind: "select", unit: "мм", numeric: true, extract: (p) => strVal(p.moduleDepth) },
        { key: "moduleWidth", label: "Ширина", kind: "select", unit: "мм", numeric: true, extract: (p) => strVal(p.moduleWidth) },
      ];
    } else if (catNorm === "петли") {
      defs = [
        {
          key: "hingeType",
          label: "Тип петли",
          kind: "pills",
          preferredOrder: ["Накладная", "Полунакладная", "Вкладная"],
          extract: (p) => strVal(p.hingeType),
        },
        { key: "hingeDamping", label: "Доводчик", kind: "select", extract: (p) => strVal(p.hingeDamping) },
        { key: "manufacturer", label: "Бренд", kind: "select", extract: (p) => strVal(p.manufacturer || p.brand) },
      ];
    } else if (catNorm === "системы выдвижения") {
      defs = [
        {
          key: "drawerSubCategory",
          label: "Тип",
          kind: "pills",
          extract: (p) => strVal(p.drawerSubCategory),
        },
        { key: "runnerType", label: "Механизм", kind: "select", extract: (p) => strVal(p.runnerType) },
        { key: "manufacturer", label: "Бренд", kind: "select", extract: (p) => strVal(p.manufacturer || p.brand) },
        { key: "depth", label: "Глубина", kind: "select", unit: "мм", numeric: true, extract: (p) => strVal(p.depth) },
      ];
    } else if (catNorm === "кухонные гарнитуры") {
      defs = [
        { key: "kitchenType", label: "Вид", kind: "pills", extract: (p) => strVal(p.kitchenType) },
        { key: "kitchenStyle", label: "Стиль", kind: "pills", extract: (p) => strVal(p.kitchenStyle) },
      ];
    } else if (catNorm.includes("сушител")) {
      defs = [
        { key: "dryerWidth", label: "Ширина базы", kind: "select", unit: "мм", numeric: true, extract: (p) => strVal(p.dryerWidth) },
        { key: "dryerBase", label: "Размещение", kind: "select", extract: (p) => strVal(p.dryerBase) },
        { key: "manufacturer", label: "Бренд", kind: "select", extract: (p) => strVal(p.manufacturer || p.brand) },
      ];
    } else if (catNorm === "освещение") {
      defs = [
        {
          key: "lightingType",
          label: "Тип",
          kind: "pills",
          extract: (p) => {
            if (p.lightingType) return strVal(p.lightingType);
            const t = `${p.name || ""} ${p.description || ""}`.toLowerCase();
            if (t.includes("блок") || t.includes("трансформатор")) return "Блоки питания";
            if (t.includes("профиль")) return "Профили";
            if (t.includes("лента")) return "Светодиодные ленты";
            if (t.includes("кнопка") || t.includes("выключатель") || t.includes("сенсор")) return "Кнопки";
            return "";
          },
        },
      ];
    } else if (catNorm === "крепежные элементы и цоколь") {
      defs = [
        { key: "fastenerGroup", label: "Группа", kind: "pills", extract: (p) => strVal(p.fastenerGroup) },
        { key: "fastenerBrand", label: "Бренд", kind: "select", extract: (p) => strVal(p.fastenerBrand || p.brand || p.manufacturer) },
        { key: "fastenerUsage", label: "Назначение", kind: "select", extract: (p) => strVal(p.fastenerUsage) },
        { key: "fastenerPlinthHeight", label: "Высота", kind: "select", extract: (p) => strVal(p.fastenerPlinthHeight) },
        { key: "fastenerPlinthColor", label: "Цвет", kind: "select", extract: (p) => strVal(p.fastenerPlinthColor || p.color) },
        { key: "fastenerPlinthMaterial", label: "Материал", kind: "select", extract: (p) => strVal(p.fastenerPlinthMaterial || p.material) },
      ];
    } else if (catNorm === "выдвижные корзины") {
      defs = [
        { key: "basketType", label: "Тип", kind: "select", extract: (p) => strVal(p.basketType) },
        { key: "basketBrand", label: "Бренд", kind: "select", extract: (p) => strVal(p.manufacturer || p.brand) },
        { key: "basketRunnerType", label: "Направляющие", kind: "select", extract: (p) => strVal(p.basketRunnerType) },
        { key: "basketWidth", label: "Ширина", kind: "select", extract: (p) => strVal(p.basketWidth) },
        { key: "basketColor", label: "Цвет", kind: "select", extract: (p) => strVal(p.color) },
      ];
    } else if (catNorm === "столешницы и стеновые") {
      defs = [
        { key: "wtGroup", label: "Группа", kind: "pills", extract: (p) => strVal(p.wtGroup) },
        { key: "wtType", label: "Тип", kind: "select", extract: (p) => strVal(p.wtType) },
        { key: "wtManufacturer", label: "Бренд", kind: "select", extract: (p) => strVal(p.wtManufacturer || p.manufacturer) },
        { key: "wtLength", label: "Длина", kind: "select", unit: "мм", numeric: true, extract: (p) => strVal(p.wtLength) },
        { key: "wtDepth", label: "Глубина", kind: "select", unit: "мм", numeric: true, extract: (p) => strVal(p.wtDepth) },
        { key: "wtThickness", label: "Толщина", kind: "select", unit: "мм", numeric: true, extract: (p) => strVal(p.wtThickness) },
        { key: "wtEdge", label: "Завал", kind: "select", extract: (p) => strVal(p.wtEdge || p.wtSlope) },
      ];
    } else if (catNorm === "оснащение шкафов") {
      defs = [
        { key: "wardrobeGroup", label: "Группа", kind: "select", extract: (p) => strVal(p.wardrobeGroup) },
        { key: "wardrobeUsage", label: "Применение", kind: "select", extract: (p) => strVal(p.wardrobeUsage) },
        { key: "wardrobeBrand", label: "Бренд", kind: "select", extract: (p) => strVal(p.wardrobeBrand || p.manufacturer || p.brand) },
        { key: "wardrobeColor", label: "Цвет", kind: "select", extract: (p) => strVal(p.color) },
      ];
    } else if (catNorm === "ручки и крючки") {
      defs = [
        { key: "handleType", label: "Тип", kind: "pills", extract: (p) => strVal(p.handleType || p.hookType) },
        { key: "handleLength", label: "Длина", kind: "select", extract: (p) => strVal(p.handleLength) },
        { key: "handleColor", label: "Цвет", kind: "select", extract: (p) => strVal(p.handleColor || p.color) },
        { key: "handleMaterial", label: "Материал", kind: "select", extract: (p) => strVal(p.handleMaterial || p.material) },
        { key: "manufacturer", label: "Бренд", kind: "select", extract: (p) => strVal(p.manufacturer || p.brand) },
      ];
    } else if (catNorm === "мойки и аксессуары") {
      defs = [
        { key: "sinkGroup", label: "Группа", kind: "pills", preferredOrder: ["Мойки", "Смесители", "Фильтры", "Дозаторы", "Аксессуары"], extract: (p) => strVal(p.sinkGroup || "Мойки") },
        { key: "sinkBrand", label: "Бренд", kind: "select", extract: (p) => strVal(p.sinkBrand || p.faucetBrand || p.filterBrand || p.manufacturer || p.brand) },
        { key: "sinkMaterial", label: "Материал", kind: "select", extract: (p) => strVal(p.sinkMaterial || p.faucetMaterial || p.material) },
        { key: "sinkInstallType", label: "Монтаж", kind: "select", extract: (p) => strVal(p.sinkInstallType) },
        { key: "sinkWidth", label: "Ширина", kind: "select", extract: (p) => strVal(p.sinkWidth) },
        { key: "sinkShape", label: "Форма", kind: "select", extract: (p) => strVal(p.sinkShape) },
        { key: "sinkColor", label: "Цвет", kind: "select", extract: (p) => strVal(p.color) },
      ];
    }

    return defs
      .map((def) => {
        const optionMap = new Map<string, string>();
        for (const p of catProducts) {
          const val = def.extract(p);
          if (val && !optionMap.has(val.toLowerCase())) {
            optionMap.set(val.toLowerCase(), val);
          }
        }
        const options = Array.from(optionMap.values()).sort((a, b) => {
          if (def.preferredOrder) {
            const ia = def.preferredOrder.findIndex((o) => o.toLowerCase() === a.toLowerCase());
            const ib = def.preferredOrder.findIndex((o) => o.toLowerCase() === b.toLowerCase());
            if (ia !== -1 && ib !== -1) return ia - ib;
            if (ia !== -1) return -1;
            if (ib !== -1) return 1;
          }
          if (def.numeric) {
            const na = parseFloat(a.replace(",", "."));
            const nb = parseFloat(b.replace(",", "."));
            if (!isNaN(na) && !isNaN(nb)) return na - nb;
          }
          return a.localeCompare(b, "ru");
        });
        return { ...def, options };
      })
      .filter((def) => def.options.length > 0);
  }, [products, selectedCategory]);

  // Custom category schema filters created in ERP ("Параметры категории")
  const customCategoryFilters = useMemo(() => {
    if (!selectedCategory) return [];
    const schemaParams = categorySchemas?.[selectedCategory] || [];
    const filterParams = schemaParams.filter((p) => p.useAsFilter !== false);
    if (filterParams.length === 0) return [];
    const catNorm = selectedCategory.trim().toLowerCase();
    const catProducts = products.filter(
      (p) => (p.category || "").trim().toLowerCase() === catNorm
    );

    return filterParams.map((param) => {
      const optionMap = new Map<string, string>();
      (param.options || []).forEach((opt) => {
        const trimmed = String(opt || "").trim();
        if (trimmed && !optionMap.has(trimmed.toLowerCase())) {
          optionMap.set(trimmed.toLowerCase(), trimmed);
        }
      });
      catProducts.forEach((p) => {
        const rawVal = resolveProductCustomParamValue(p, param);
        if (rawVal && !optionMap.has(rawVal.toLowerCase())) {
          optionMap.set(rawVal.toLowerCase(), rawVal);
        }
      });
      const options = Array.from(optionMap.values()).sort((a, b) => {
        if (param.type === "number") {
          const na = parseFloat(a.replace(",", "."));
          const nb = parseFloat(b.replace(",", "."));
          if (!isNaN(na) && !isNaN(nb)) return na - nb;
        }
        return a.localeCompare(b, "ru");
      });
      return { param, options };
    });
  }, [categorySchemas, products, selectedCategory]);

  // Filter products matching category, search, brands, price, built-in category filters and custom params
  const filteredProducts = useMemo(() => {
    const landing = company?.landingPage || {};
    const visibleSet = landing.visibleCategories && landing.visibleCategories.length > 0
      ? new Set(landing.visibleCategories.map((c: string) => c.trim().toLowerCase()))
      : null;
    const hiddenIds = new Set(landing.hiddenProductIds || []);
    const activeBuiltInFilters = Object.entries(categoryParamFilters).filter(([, v]) => String(v || "").trim() !== "");
    const activeCustomFilters = Object.entries(customParamFilters).filter(([, v]) => String(v || "").trim() !== "");

    return products.filter(p => {
      if (hiddenIds.has(String(p.id))) return false;

      // If promo section is disabled, hide all promo products from main grid
      if (p.category === "Акционные товары" && !landing.showPromoSection) {
        return false;
      }

      // Hide products from categories that are not selected in visibleCategories
      if (visibleSet && p.category !== "Акционные товары" && !visibleSet.has(p.category.trim().toLowerCase())) {
        return false;
      }
      
      const matchesCategory = !selectedCategory || p.category.trim().toLowerCase() === selectedCategory.trim().toLowerCase();
      
      const searchLower = search.toLowerCase();
      const matchesSearch = !search || 
        p.name.toLowerCase().includes(searchLower) || 
        (p.article && p.article.toLowerCase().includes(searchLower)) ||
        (p.description && p.description.toLowerCase().includes(searchLower)) ||
        (p.variations && Array.isArray(p.variations) && p.variations.some((v: any) => 
          v.name.toLowerCase().includes(searchLower) || 
          (v.article && v.article.toLowerCase().includes(searchLower))
        ));
        
      const matchesBrand = selectedBrands.length === 0 || selectedBrands.includes(p.brand);
      
      const retailPrice = getProductRetailPrice(p);
      const matchesMinPrice = !priceRange.min || retailPrice >= parseFloat(priceRange.min);
      const matchesMaxPrice = !priceRange.max || retailPrice <= parseFloat(priceRange.max);

      let matchesBuiltIn = true;
      if (matchesCategory && activeBuiltInFilters.length > 0) {
        matchesBuiltIn = activeBuiltInFilters.every(([fKey, fVal]) => {
          const def = builtInCategoryFilters.find((d) => d.key === fKey);
          if (!def) return true;
          const actual = def.extract(p);
          return actual.trim().toLowerCase() === String(fVal).trim().toLowerCase();
        });
      }

      let matchesCustom = true;
      if (matchesCategory && activeCustomFilters.length > 0) {
        matchesCustom = activeCustomFilters.every(([paramId, fVal]) => {
          const entry = customCategoryFilters.find((c) => c.param.id === paramId);
          const rawVal = entry
            ? resolveProductCustomParamValue(p, entry.param)
            : String(p.customParams?.[paramId] || "").trim();
          if (!rawVal) return false;
          const cleanFilter = String(fVal).trim().toLowerCase();
          const cleanProd = rawVal.toLowerCase();
          if (cleanProd === cleanFilter) return true;
          if (entry?.param.type === "number") {
            const nProd = parseFloat(cleanProd.replace(",", "."));
            const nFilt = parseFloat(cleanFilter.replace(",", "."));
            if (!isNaN(nProd) && !isNaN(nFilt)) return nProd === nFilt;
          }
          if (!entry?.param.options?.length && entry?.param.type === "text") {
            return cleanProd.includes(cleanFilter);
          }
          return false;
        });
      }

      return matchesCategory && matchesSearch && matchesBrand && matchesMinPrice && matchesMaxPrice && matchesBuiltIn && matchesCustom;
    });
  }, [
    products,
    company,
    selectedCategory,
    search,
    selectedBrands,
    priceRange,
    categoryParamFilters,
    customParamFilters,
    builtInCategoryFilters,
    customCategoryFilters,
    getProductRetailPrice,
  ]);

  // Cart operations
  const addToCart = (product: any, variationId?: string | null, companionIds?: Set<string>) => {
    const price = getProductRetailPrice(product, variationId, companionIds);
    const cartKey = variationId ? `${product.id}_${variationId}` : product.id;
    
    setCart(prev => {
      const newCart = { ...prev };
      
      // 1. Add Main Product
      const existing = newCart[cartKey];
      newCart[cartKey] = {
        product,
        variationId: variationId || undefined,
        qty: (existing?.qty || 0) + 1,
        price: getProductRetailPrice(product, variationId, new Set()) // Base price without companions for cart display
      };

      // 2. Add selected companion products as separate items
      if (product.requiredProducts && product.requiredProducts.length > 0) {
        product.requiredProducts.forEach((rp: any) => {
          const isSelected = companionIds ? companionIds.has(String(rp.id)) : true;
          if (isSelected) {
            const cp = findProductById(rp.id);
            if (cp) {
              const cpKey = String(cp.id);
              const cpPrice = getProductRetailPrice(cp, null, new Set());
              const existingCp = newCart[cpKey];
              newCart[cpKey] = {
                product: cp,
                qty: (existingCp?.qty || 0) + (rp.qty || 1),
                price: cpPrice
              };
            }
          }
        });
      }

      return newCart;
    });
  };

  const removeFromCart = (productId: string, variationId?: string | null) => {
    const cartKey = variationId ? `${productId}_${variationId}` : productId;
    setCart(prev => {
      const existing = prev[cartKey];
      if (!existing) return prev;
      
      const next = { ...prev };
      if (existing.qty <= 1) {
        delete next[cartKey];
      } else {
        next[cartKey] = {
          ...existing,
          qty: existing.qty - 1
        };
      }
      return next;
    });
  };

  const deleteFromCart = (cartKey: string) => {
    setCart(prev => {
      const next = { ...prev };
      delete next[cartKey];
      return next;
    });
  };

  const updateCartQty = (cartKey: string, val: number) => {
    if (val <= 0) {
      deleteFromCart(cartKey);
      return;
    }
    setCart(prev => {
      const existing = prev[cartKey];
      if (!existing) return prev;
      return {
        ...prev,
        [cartKey]: {
          ...existing,
          qty: val
        }
      };
    });
  };

  const getQtyInCartForProduct = (productId: string) => {
    return Object.values(cart).reduce((sum: number, item: any) => {
      if (String(item.product?.id) === String(productId)) {
        return sum + item.qty;
      }
      return sum;
    }, 0);
  };

  const addRequiredToCart = (productToAdd: any, countToAdd: number) => {
    if (!productToAdd || countToAdd <= 0) return;
    const cartKey = String(productToAdd.id);
    const price = getProductRetailPrice(productToAdd, null, new Set());
    setCart(prev => {
      const existing = prev[cartKey];
      return {
        ...prev,
        [cartKey]: {
          product: productToAdd,
          qty: (existing?.qty || 0) + countToAdd,
          price
        }
      };
    });
  };

  // Resolve unit retail price for a standalone hardware/component item (without recursive companions)
  const getSimpleProductRetailPrice = (prod: any): number => {
    if (!prod) return 0;
    const coeff = getProductCoefficient(prod);
    const base = prod.purchasePrice !== undefined ? prod.purchasePrice : (prod.price || 0);
    return Math.round(Number(base || 0) * coeff);
  };

  // Resolve available analog products for any product (including component/bundle items)
  const getProductAnalogs = (prod: any): any[] => {
    if (!prod || !Array.isArray(prod.analogs) || prod.analogs.length === 0) return [];
    const seen = new Set<string>([String(prod.id)]);
    const out: any[] = [];
    for (const rawId of prod.analogs) {
      const aid = rawId && typeof rawId === "object" ? String(rawId.id || "") : String(rawId || "");
      if (!aid || seen.has(aid)) continue;
      const found = findProductById(aid);
      if (found) {
        seen.add(aid);
        out.push(found);
      }
    }
    return out;
  };

  // Swap a standard equipment item inside a cart bundle for one of its analogs (or reset to original)
  const setEquipmentOverride = (cartKey: string, originalEqId: string, selectedAnalogId: string | null) => {
    setCart(prev => {
      const existing = prev[cartKey];
      if (!existing) return prev;
      const nextOverrides = { ...(existing.equipmentOverrides || {}) };
      if (!selectedAnalogId || String(selectedAnalogId) === String(originalEqId)) {
        delete nextOverrides[String(originalEqId)];
      } else {
        nextOverrides[String(originalEqId)] = String(selectedAnalogId);
      }
      return {
        ...prev,
        [cartKey]: {
          ...existing,
          equipmentOverrides: nextOverrides,
        }
      };
    });
    setExpandedAnalogKey(null);
  };

  // Swap a standalone cart product for one of its analogs
  const replaceCartItemWithAnalog = (oldCartKey: string, analogProd: any) => {
    if (!analogProd?.id) return;
    const newCartKey = String(analogProd.id);
    const newPrice = getProductRetailPrice(analogProd, null, new Set());
    setCart(prev => {
      const oldItem = prev[oldCartKey];
      if (!oldItem) return prev;
      const next = { ...prev };
      delete next[oldCartKey];
      const existingTarget = next[newCartKey];
      next[newCartKey] = {
        product: analogProd,
        qty: (existingTarget?.qty || 0) + oldItem.qty,
        price: newPrice,
      };
      return next;
    });
    setExpandedAnalogKey(null);
  };

  // Calculate effective per-unit price of a cart item including analog replacements in standard equipment
  const getCartItemUnitPrice = (item: any): number => {
    let unitPrice = Number(item?.price || 0);
    const overrides = item?.equipmentOverrides;
    const stdList = item?.product?.moduleStandardEquipment;
    if (overrides && Array.isArray(stdList)) {
      for (const se of stdList) {
        if (!se || !se.id) continue;
        const origId = String(se.id);
        const overrideId = overrides[origId];
        if (!overrideId || String(overrideId) === origId) continue;
        const origProd = findProductById(origId);
        const newProd = findProductById(overrideId);
        if (origProd && newProd) {
          const unitDelta = getSimpleProductRetailPrice(newProd) - getSimpleProductRetailPrice(origProd);
          unitPrice += unitDelta * (Number(se.qty) || 1);
        }
      }
    }
    return Math.max(0, Math.round(unitPrice));
  };

  // Totals calculations
  const totalCartCount = Object.values(cart).reduce((acc, item) => acc + item.qty, 0);
  const totalCartPrice = Object.values(cart).reduce((acc, item) => acc + (item.qty * getCartItemUnitPrice(item)), 0);

  // Submit Order to backend
  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName || !customerPhone) return;

    try {
      setSubmittingOrder(true);
      
      // Map cart items for backend saving
      const cartItems = Object.values(cart).map((item: any) => {
        const variation = item.variationId ? item.product.variations?.find((v: any) => v.id === item.variationId) : null;
        const overrides = item.equipmentOverrides || {};
        const selectedEquipment = Array.isArray(item.product.moduleStandardEquipment)
          ? item.product.moduleStandardEquipment.map((se: any) => {
              const origProd = findProductById(se.id);
              const overrideId = overrides[String(se.id)];
              const activeProd = overrideId ? (findProductById(overrideId) || origProd) : origProd;
              const isReplaced = Boolean(overrideId && String(overrideId) !== String(se.id) && activeProd);
              const eqUnit = activeProd?.unit || se.unit || origProd?.unit || "шт.";
              const eqName = activeProd?.name || se.name || se.title || se.productName || "Комплектующее";
              const totalEqQty = (Number(se.qty) || 1) * item.qty;
              return {
                id: activeProd?.id || se.id,
                originalId: se.id,
                name: eqName,
                originalName: origProd?.name || se.name || "",
                qty: totalEqQty,
                unit: eqUnit,
                replacedWithAnalog: isReplaced,
              };
            })
          : [];
        const equipmentNote = selectedEquipment.length > 0
          ? selectedEquipment
              .map((eq: any) => `${eq.name} — ${eq.qty} ${eq.unit}${eq.replacedWithAnalog ? ` (аналог вместо: ${eq.originalName || eq.originalId})` : ""}`)
              .join("; ")
          : "";
        const unitPrice = getCartItemUnitPrice(item);

        return {
          id: item.product.id,
          name: variation ? `${item.product.name} (${variation.name})` : item.product.name,
          article: variation?.article || item.product.article || "",
          category: item.product.category,
          quantity: item.qty,
          price: unitPrice,
          purchasePrice: variation ? variation.purchasePrice : (item.product.purchasePrice || item.product.price || 0),
          brand: item.product.brand || "",
          images: item.product.images || [],
          variationId: item.variationId || null,
          ...(selectedEquipment.length > 0 ? { selectedEquipment, equipmentNote } : {}),
        };
      });

      const res = await fetch(`/api/public/company/${company.id}/order`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerPhone,
          customerEmail,
          customerComment,
          cartItems,
          totalPrice: totalCartPrice
        })
      });

      if (!res.ok) throw new Error("Не удалось отправить заказ");
      const result = await res.json();
      
      setOrderSuccess(result.orderId);
      setCart({}); // clear cart
      setExpandedAnalogKey(null);
      setCustomerName("");
      setCustomerPhone("");
      setCustomerEmail("");
      setCustomerComment("");
      setIsCartOpen(false);
    } catch (err) {
      alert("Не удалось отправить заказ. Пожалуйста, попробуйте еще раз или свяжитесь с нами напрямую по телефону.");
    } finally {
      setSubmittingOrder(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-6 select-none">
        <Loader2 className="w-12 h-12 text-blue-600 animate-spin mb-4" />
        <div className="font-extrabold text-gray-800 text-lg">Загрузка онлайн-витрины...</div>
        <p className="text-sm text-gray-400 mt-2">Пожалуйста, подождите, мы собираем актуальные товары</p>
      </div>
    );
  }

  if (error || !company) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-gray-50 p-6">
        <div className="bg-white p-8 rounded-3xl border border-gray-100 shadow-xl max-w-md text-center">
          <div className="w-16 h-16 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-6">
            <X className="w-8 h-8" strokeWidth={2.5} />
          </div>
          <h2 className="text-xl font-black text-gray-900 mb-2">Каталог не найден</h2>
          <p className="text-sm text-gray-500 mb-6 leading-relaxed">
            {error || "Запрошенная страница витрины компании в данный момент не настроена или недоступна."}
          </p>
          <button 
            onClick={() => window.location.reload()}
            className="w-full py-3 bg-gray-900 text-white font-bold rounded-2xl hover:bg-gray-800 transition-colors"
          >
            Обновить страницу
          </button>
        </div>
      </div>
    );
  }

  const landing = company.landingPage || {};
  const hasLandingConfig = Object.keys(landing).length > 0;
  
  // Custom theme colors
  const heroGradClass = GRADIENT_CLASSES[landing.heroBackground] || GRADIENT_CLASSES["blue-indigo"];
  const displayTitle = landing.title || `Каталог товаров ${company.name}`;
  const displayDesc = landing.description || "Выбирайте готовые модули, формируйте комплект и моментально оформляйте запрос розничного расчета.";
  const displayWelcome = landing.welcomeText || "";

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans text-gray-800 selection:bg-blue-600 selection:text-white relative">
      {/* Top Floating Contact Header */}
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-lg border-b border-gray-100/80 shadow-sm transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {generalSettings?.specificationConfig?.companyLogo ? (
              <img 
                src={generalSettings.specificationConfig.companyLogo} 
                alt={company.name} 
                className="w-10 h-10 rounded-xl object-contain bg-white shadow-sm border border-gray-100"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 flex items-center justify-center text-white font-black text-lg shadow-md shadow-blue-500/20">
                {company.name ? company.name[0].toUpperCase() : "C"}
              </div>
            )}
            <div>
              <h1 className="font-black text-base text-gray-900 tracking-tight leading-tight">{company.name}</h1>
              {company.city && (
                <span className="text-[10px] uppercase font-black text-gray-400 tracking-wider flex items-center gap-1 mt-0.5">
                  <MapPin className="w-3 h-3 text-gray-300" /> {company.city}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-4 sm:gap-6">
            {landing.phone && (
              <a 
                href={`tel:${landing.phone}`} 
                className="hidden sm:flex items-center gap-2 text-sm font-bold text-gray-900 hover:text-blue-600 transition-colors"
              >
                <Phone className="w-4 h-4 text-blue-500" />
                {landing.phone}
              </a>
            )}

            {/* Quick Messengers */}
            <div className="flex items-center gap-2">
              {landing.whatsapp && (
                <a 
                  href={`https://wa.me/${landing.whatsapp.replace(/[^0-9]/g, "")}`} 
                  target="_blank" 
                  rel="noreferrer" 
                  className="p-2 bg-green-50 hover:bg-green-100 text-green-600 rounded-xl transition-all hover:scale-105 active:scale-95"
                  title="Написать в WhatsApp"
                >
                  <MessageSquare className="w-4.5 h-4.5 fill-current" />
                </a>
              )}
              {landing.telegram && (
                <a 
                  href={`https://t.me/${landing.telegram}`} 
                  target="_blank" 
                  rel="noreferrer" 
                  className="p-2 bg-sky-50 hover:bg-sky-100 text-sky-600 rounded-xl transition-all hover:scale-105 active:scale-95"
                  title="Написать в Telegram"
                >
                  <Link2 className="w-4.5 h-4.5" />
                </a>
              )}
            </div>

            {/* Cart Button */}
            <button
              onClick={() => setIsCartOpen(true)}
              className="relative p-2.5 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors flex items-center gap-2 shadow-lg shadow-blue-500/15 hover:scale-105 active:scale-95"
            >
              <ShoppingCart className="w-5 h-5" />
              {totalCartCount > 0 && (
                <span className="bg-red-500 text-white text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded-full leading-none min-w-[18px] flex items-center justify-center">
                  {totalCartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Banner Area */}
      <section className={`bg-gradient-to-r ${heroGradClass} text-white py-8 md:py-10 px-4 select-none relative overflow-hidden rounded-b-[2rem] md:rounded-b-[2.5rem] shadow-lg`}>
        {/* Architectural Tech Blueprint Grid Pattern */}
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.06)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.06)_1px,transparent_1px)] bg-[size:3.5rem_3.5rem] pointer-events-none" />
        
        {/* Subtle dot matrix */}
        <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.12)_1px,transparent_1px)] [background-size:16px_16px] pointer-events-none" />

        {/* Ambient glows */}
        <div className="absolute top-1/2 left-1/4 -translate-y-1/2 w-80 h-80 bg-blue-500/20 rounded-full blur-[100px] pointer-events-none" />
        <div className="absolute top-1/3 right-1/4 -translate-y-1/2 w-96 h-96 bg-indigo-500/25 rounded-full blur-[120px] pointer-events-none" />

        <div className="absolute inset-0 bg-black/15 mix-blend-multiply pointer-events-none" />
        
        <div className="max-w-7xl mx-auto text-center relative z-10 space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 backdrop-blur rounded-full text-[10px] font-black uppercase tracking-wider text-blue-50 border border-white/10">
            <Sparkles className="w-3.5 h-3.5 text-amber-300 fill-amber-300" />
            Официальная онлайн-витрина
          </div>
          <h2 className="text-2xl md:text-4xl font-black tracking-tight leading-tight max-w-4xl mx-auto drop-shadow-sm">
            {displayTitle}
          </h2>
          <p className="text-xs md:text-sm text-blue-100/90 max-w-2xl mx-auto leading-relaxed font-medium drop-shadow-sm">
            {displayDesc}
          </p>
        </div>
      </section>

      {/* Main Content Workspace */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10 flex-1 flex flex-col md:flex-row gap-8">
        
        {/* Left Side: Dynamic Categories & Search */}
        <aside className="w-full md:w-64 flex-shrink-0 space-y-6">
          {/* Promo Slider in Sidebar */}
          {landing.showPromoSection && landing.promoDisplayType === "slider" && promoProducts.length > 0 && (
            <div className="bg-gradient-to-br from-amber-500 to-orange-600 rounded-3xl p-0.5 shadow-lg shadow-amber-500/20 overflow-hidden group">
              <div className="bg-white rounded-[22px] overflow-hidden">
                <div className="p-3 bg-amber-50 border-b border-amber-100 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 fill-amber-600" />
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-800">Акция дня</span>
                  </div>
                  <div className="flex gap-1">
                    <button 
                      onClick={() => setActivePromoIndex(prev => (prev - 1 + promoProducts.length) % promoProducts.length)}
                      className="p-1 hover:bg-amber-100 rounded-lg text-amber-600 transition-colors"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <button 
                      onClick={() => setActivePromoIndex(prev => (prev + 1) % promoProducts.length)}
                      className="p-1 hover:bg-amber-100 rounded-lg text-amber-600 transition-colors"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="relative aspect-square cursor-pointer overflow-hidden" onClick={() => {
                  const p = promoProducts[activePromoIndex];
                  setSelectedProductDetail(p);
                  if (p.requiredProducts && p.requiredProducts.length > 0) {
                    setSelectedCompanionIds(new Set(p.requiredProducts.map((rp: any) => String(rp.id))));
                  } else {
                    setSelectedCompanionIds(new Set());
                  }
                }}>
                  {promoProducts[activePromoIndex].images?.[0] ? (
                    <img 
                      src={promoProducts[activePromoIndex].images[0]} 
                      alt={promoProducts[activePromoIndex].name}
                      className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
                    />
                  ) : (
                    <div className="w-full h-full bg-gray-50 flex items-center justify-center">
                      <ImageIcon className="w-8 h-8 text-gray-200" />
                    </div>
                  )}
                  <div className="absolute top-2 right-2 bg-red-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full shadow-sm">
                    -{Math.round(Math.random() * 20 + 10)}%
                  </div>
                </div>

                <div className="p-4 space-y-2">
                  <h4 className="font-bold text-xs text-gray-900 line-clamp-1">{promoProducts[activePromoIndex].name}</h4>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-col">
                      <span className="text-[14px] font-black text-gray-900">
                        {getProductRetailPrice(promoProducts[activePromoIndex]).toLocaleString()} ₽
                      </span>
                    </div>
                    <button 
                      onClick={(e) => {
                        e.stopPropagation();
                        addToCart(promoProducts[activePromoIndex]);
                      }}
                      className="p-2 bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow-md shadow-amber-500/20 transition-all active:scale-90"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="bg-white p-5 rounded-3xl border border-gray-100 shadow-sm space-y-5">
            <div className="space-y-1">
              <h3 className="font-bold text-gray-900 text-sm uppercase tracking-wider">Поиск по каталогу</h3>
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-3.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Название или артикул..."
                  className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border-0 focus:bg-white focus:ring-2 focus:ring-blue-500 rounded-xl text-sm"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-bold text-gray-900 text-sm uppercase tracking-wider">Разделы каталога</h3>
                {selectedCategory && (
                  <button 
                    onClick={() => {
                      setSelectedCategory("");
                      setSelectedBrands([]);
                      updateUrlSubpath("", aliasOrId, generalSettings?.landingPage?.alias || "");
                    }}
                    className="text-[10px] text-blue-600 font-bold hover:underline"
                  >
                    Показать все
                  </button>
                )}
              </div>
              <div className="flex flex-wrap md:flex-col gap-1.5">
                <button
                  onClick={() => {
                    setSelectedCategory("");
                    setSelectedBrands([]);
                    updateUrlSubpath("", aliasOrId, generalSettings?.landingPage?.alias || "");
                  }}
                  className={`px-3 py-2.5 rounded-xl text-left font-bold text-xs transition-all flex items-center justify-between gap-2 whitespace-nowrap md:whitespace-normal w-full border ${
                    selectedCategory === ""
                      ? "bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/10 hover:bg-blue-700"
                      : "bg-white text-gray-600 hover:text-gray-900 hover:bg-gray-50 border-gray-100"
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`flex-shrink-0 p-1 rounded-lg ${selectedCategory === "" ? "bg-white/15 text-white" : "bg-gray-50 text-gray-400"}`}>
                      <Grid className="w-3.5 h-3.5" />
                    </div>
                    <span className="truncate">Все категории</span>
                  </div>
                  <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black ${
                    selectedCategory === "" ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
                  }`}>
                    {products.length}
                  </span>
                </button>

                {categories.map(cat => (
                  <button
                    key={cat}
                    onClick={() => {
                      setSelectedCategory(cat);
                      setSelectedBrands([]); // Сброс брендов при смене категории
                      updateUrlSubpath(cat, aliasOrId, generalSettings?.landingPage?.alias || "");
                    }}
                    className={`px-3 py-2.5 rounded-xl text-left font-bold text-xs transition-all flex items-center justify-between gap-2 whitespace-nowrap md:whitespace-normal w-full border ${
                      selectedCategory === cat
                        ? "bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-500/10 hover:bg-blue-700"
                        : "bg-white text-gray-600 hover:text-gray-900 hover:bg-gray-50 border-gray-100"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className={`flex-shrink-0 p-1 rounded-lg ${selectedCategory === cat ? "bg-white/15 text-white" : "bg-gray-50 text-gray-400"}`}>
                        {getCategoryIcon(cat, "w-3.5 h-3.5")}
                      </div>
                      <span className="truncate">{cat}</span>
                    </div>
                    <span className={`px-1.5 py-0.5 rounded-md text-[9px] font-black ${
                      selectedCategory === cat ? "bg-white/20 text-white" : "bg-gray-100 text-gray-500"
                    }`}>
                      {products.filter(p => p.category === cat).length}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5 pt-2 border-t border-gray-50">
              <h3 className="font-bold text-gray-900 text-sm uppercase tracking-wider mb-2">Цена</h3>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={priceRange.min}
                  onChange={(e) => setPriceRange(prev => ({ ...prev, min: e.target.value }))}
                  placeholder="От"
                  className="w-full px-3 py-2 bg-gray-50 border-0 focus:bg-white focus:ring-2 focus:ring-blue-500 rounded-xl text-[10px] font-bold"
                />
                <span className="text-gray-300">—</span>
                <input
                  type="number"
                  value={priceRange.max}
                  onChange={(e) => setPriceRange(prev => ({ ...prev, max: e.target.value }))}
                  placeholder="До"
                  className="w-full px-3 py-2 bg-gray-50 border-0 focus:bg-white focus:ring-2 focus:ring-blue-500 rounded-xl text-[10px] font-bold"
                />
              </div>
            </div>

            {availableBrands.length > 0 && (
              <div className="space-y-1.5 pt-2 border-t border-gray-50">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-bold text-gray-900 text-sm uppercase tracking-wider">
                    {selectedCategory ? `Бренды (${selectedCategory})` : "Бренды"}
                  </h3>
                  <span className="text-[10px] text-gray-400 font-bold">{availableBrands.length}</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {availableBrands.map(brand => {
                    const isSelected = selectedBrands.includes(brand);
                    return (
                      <button
                        key={brand}
                        onClick={() => {
                          setSelectedBrands(prev => 
                            isSelected ? prev.filter(b => b !== brand) : [...prev, brand]
                          );
                        }}
                        className={`px-3 py-1.5 rounded-lg text-[10px] font-bold transition-all border ${
                          isSelected
                            ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                            : "bg-white text-gray-500 border-gray-100 hover:border-gray-200"
                        }`}
                      >
                        {brand}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            
            {(selectedBrands.length > 0 || priceRange.min || priceRange.max || search) && (
              <button
                onClick={() => {
                  setSelectedBrands([]);
                  setPriceRange({ min: "", max: "" });
                  setSearch("");
                }}
                className="w-full py-2 text-[10px] font-black uppercase tracking-widest text-gray-400 hover:text-red-500 transition-colors pt-2 border-t border-gray-50"
              >
                Сбросить фильтры
              </button>
            )}
          </div>
        </aside>

        {/* Right Side: Products Grid & Welcome Text */}
        <section className="flex-1 min-w-0 space-y-6">
          {displayWelcome && (
            <div className="bg-blue-50/50 border border-blue-100/50 p-6 rounded-3xl text-sm text-blue-900 leading-relaxed space-y-2">
              <div className="font-black flex items-center gap-1.5 uppercase text-xs tracking-wider text-blue-800">
                <Sparkles className="w-4 h-4 text-blue-500 fill-blue-500" /> Вводная информация
              </div>
              <p>{displayWelcome}</p>
            </div>
          )}

          {/* Grid Container */}
          <div>

            <div className="flex items-center justify-between gap-4 mb-4">
              <h3 className="text-xl font-black text-gray-900 tracking-tight">
                {selectedCategory || "Все товары"}
                <span className="text-sm text-gray-400 font-medium ml-2">({filteredProducts.length} позиций)</span>
              </h3>
            </div>

            {/* Created Category Filters (Built-in + Custom Category Schema Parameters) */}
            {selectedCategory && (builtInCategoryFilters.length > 0 || customCategoryFilters.length > 0) && (() => {
              const hasActiveCatFilter =
                Object.values(categoryParamFilters).some((v) => String(v || "").trim() !== "") ||
                Object.values(customParamFilters).some((v) => String(v || "").trim() !== "");

              const pillFilters = builtInCategoryFilters.filter((f) => f.kind === "pills");
              const selectFilters = builtInCategoryFilters.filter((f) => f.kind === "select");

              return (
                <div className="mb-6 p-3.5 sm:p-4 bg-white rounded-2xl border border-gray-100 shadow-sm space-y-3">
                  {/* Pill-style primary filters (e.g. Группа модулей: Нижние / Верхние / Антресоли / Пеналы) */}
                  {pillFilters.map((f) => {
                    const currentVal = categoryParamFilters[f.key] || "";
                    return (
                      <div key={f.key} className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-black text-gray-400 uppercase tracking-wider mr-1">
                          {f.label}:
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setCategoryParamFilters((prev) => {
                              const next = { ...prev };
                              delete next[f.key];
                              return next;
                            })
                          }
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                            !currentVal
                              ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                              : "bg-gray-50 text-gray-600 border-gray-100 hover:border-blue-200 hover:text-blue-600"
                          }`}
                        >
                          Все
                        </button>
                        {f.options.map((opt) => {
                          const isActive = currentVal.toLowerCase() === opt.toLowerCase();
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() =>
                                setCategoryParamFilters((prev) => ({
                                  ...prev,
                                  [f.key]: isActive ? "" : opt,
                                }))
                              }
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                                isActive
                                  ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                                  : "bg-gray-50 text-gray-600 border-gray-100 hover:border-blue-200 hover:text-blue-600"
                              }`}
                            >
                              {opt}
                              {f.unit && !opt.toLowerCase().endsWith(f.unit.toLowerCase()) ? ` ${f.unit}` : ""}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}

                  {/* Select & custom parameter filters */}
                  {(selectFilters.length > 0 || customCategoryFilters.length > 0 || hasActiveCatFilter) && (
                    <div className="flex flex-wrap items-center gap-2.5">
                      {selectFilters.map((f) => {
                        const currentVal = categoryParamFilters[f.key] || "";
                        return (
                          <div key={f.key} className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold text-gray-500 whitespace-nowrap">
                              {f.label}:
                            </span>
                            <select
                              value={currentVal}
                              onChange={(e) =>
                                setCategoryParamFilters((prev) => ({
                                  ...prev,
                                  [f.key]: e.target.value,
                                }))
                              }
                              className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer transition-colors ${
                                currentVal
                                  ? "bg-blue-50 border-blue-300 text-blue-800"
                                  : "bg-gray-50 border-gray-200 text-gray-700 hover:border-gray-300"
                              }`}
                            >
                              <option value="">Все</option>
                              {f.options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                  {f.unit && !opt.toLowerCase().endsWith(f.unit.toLowerCase()) ? ` ${f.unit}` : ""}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}

                      {customCategoryFilters.map(({ param, options }) => {
                        const currentVal = customParamFilters[param.id] || "";
                        return (
                          <div key={param.id} className="flex items-center gap-1.5">
                            <span className="text-[11px] font-bold text-gray-500 whitespace-nowrap">
                              {param.label}
                              {param.unit ? ` (${param.unit})` : ""}:
                            </span>
                            {options.length > 0 ? (
                              <select
                                value={currentVal}
                                onChange={(e) =>
                                  setCustomParamFilters((prev) => ({
                                    ...prev,
                                    [param.id]: e.target.value,
                                  }))
                                }
                                className={`px-2.5 py-1.5 rounded-xl border text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500 cursor-pointer transition-colors ${
                                  currentVal
                                    ? "bg-blue-50 border-blue-300 text-blue-800"
                                    : "bg-gray-50 border-gray-200 text-gray-700 hover:border-gray-300"
                                }`}
                              >
                                <option value="">Все</option>
                                {options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {formatCustomParamValue(opt, param)}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={param.type === "number" ? "number" : "text"}
                                value={currentVal}
                                onChange={(e) =>
                                  setCustomParamFilters((prev) => ({
                                    ...prev,
                                    [param.id]: e.target.value,
                                  }))
                                }
                                placeholder="Любое..."
                                className="w-28 px-2.5 py-1.5 rounded-xl border border-gray-200 bg-gray-50 text-xs font-bold text-gray-700 outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                              />
                            )}
                          </div>
                        );
                      })}

                      {hasActiveCatFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setCategoryParamFilters({});
                            setCustomParamFilters({});
                          }}
                          className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-gray-100 hover:bg-red-50 text-gray-500 hover:text-red-600 text-[11px] font-bold transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Сбросить</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {filteredProducts.length === 0 ? (
              <div className="bg-white p-16 rounded-3xl border border-gray-100 shadow-sm text-center">
                <div className="w-16 h-16 rounded-full bg-gray-50 flex items-center justify-center mx-auto mb-4 text-gray-300">
                  <Search className="w-8 h-8" />
                </div>
                <h4 className="font-bold text-gray-800 mb-1">Ничего не найдено</h4>
                <p className="text-sm text-gray-400">Попробуйте изменить поисковый запрос или выбрать другой раздел</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 animate-in fade-in duration-300">
                {filteredProducts.map((product) => {
                  const displayImage = product.images?.[0] || product.image;
                  const itemPrice = getProductRetailPrice(product);
                  const isBlocked = product.saleBlocked;
                  const cartItem = cart[product.id];

                  return (
                    <div
                      key={product.id}
                      className="bg-white rounded-3xl border border-gray-100 shadow-sm overflow-hidden group hover:shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col relative"
                    >
                      {/* Image Frame */}
                      <div
                        onClick={() => {
                          setSelectedProductDetail(product);
                          if (product.requiredProducts && product.requiredProducts.length > 0) {
                            setSelectedCompanionIds(new Set(product.requiredProducts.map((rp: any) => String(rp.id))));
                          } else {
                            setSelectedCompanionIds(new Set());
                          }
                        }}
                        className="relative h-48 bg-gray-50 flex items-center justify-center cursor-pointer overflow-hidden select-none"
                      >
                        {displayImage ? (
                          <img
                            src={displayImage}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center text-gray-400">
                            <ImageIcon className="w-10 h-10 text-gray-200 mb-2" />
                            <span className="text-[9px] uppercase font-black tracking-wider text-gray-300">Нет фото</span>
                          </div>
                        )}

                        <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                          <span className="px-3.5 py-1.5 bg-white/95 backdrop-blur font-bold text-xs text-blue-600 rounded-xl shadow-md flex items-center gap-1.5">
                            <Eye className="w-4 h-4" /> Смотреть детали
                          </span>
                        </div>
                      </div>

                      {/* Info block */}
                      <div className="p-5 flex-1 flex flex-col">
                        <div className="flex-1 space-y-2">
                          <div className="flex justify-between items-start gap-2">
                            <h4 className="font-bold text-sm text-gray-900 group-hover:text-blue-600 transition-colors line-clamp-2 leading-snug">
                              {product.name}
                            </h4>
                          </div>
                          {product.article && (
                            <span className="inline-block px-1.5 py-0.5 bg-gray-100 border border-gray-200 text-gray-500 text-[10px] font-bold rounded">
                              Арт: {product.article}
                            </span>
                          )}
                          {product.description && (
                            <p className="text-xs text-gray-400 line-clamp-2 leading-relaxed">
                              {product.description}
                            </p>
                          )}
                          
                          {/* Dimensions & specific metadata */}
                          {product.category === "Кухонные модули" && (product.moduleHeight || product.moduleWidth) && (
                            <div className="flex flex-wrap gap-1 mt-2">
                              {product.moduleHeight && (
                                <span className="px-1.5 py-0.5 bg-gray-100 text-gray-600 text-[10px] font-bold rounded">
                                  {product.moduleWidth}x{product.moduleHeight}x{product.moduleDepth} мм
                                </span>
                              )}
                              {product.moduleGroup && (
                                <span className="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-bold rounded">
                                  {product.moduleGroup}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Card Footer pricing and buy button */}
                        <div className="mt-5 pt-4 border-t border-gray-50 flex items-center justify-between gap-2">
                          <div className="flex flex-col">
                            <span className="text-[10px] uppercase font-black text-gray-400 tracking-wider">Розничная цена</span>
                            <span className="text-lg font-black text-gray-900">{itemPrice.toLocaleString()} ₽</span>
                          </div>

                          {isBlocked ? (
                            <span className="text-xs font-bold text-amber-600 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-100">Заблокировано</span>
                          ) : cartItem ? (
                            <div className="flex items-center bg-blue-50 rounded-xl p-1 border border-blue-100">
                              <button
                                onClick={() => removeFromCart(product.id)}
                                className="p-1 text-blue-600 hover:bg-blue-100 rounded-lg transition-all"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="px-2.5 font-bold text-sm text-blue-700">{cartItem.qty}</span>
                              <button
                                onClick={() => addToCart(product)}
                                className="p-1 text-blue-600 hover:bg-blue-100 rounded-lg transition-all"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <button
                              onClick={() => addToCart(product)}
                              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-md shadow-blue-500/10 transition-all hover:-translate-y-0.5 active:scale-95"
                            >
                              В корзину
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Floating Checkout Button (Bottom Panel) */}
      {totalCartCount > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-gray-900/90 backdrop-blur text-white px-6 py-4 rounded-3xl shadow-2xl flex items-center gap-6 max-w-lg w-[calc(100%-2rem)] animate-in slide-in-from-bottom-8">
          <div className="flex flex-col select-none">
            <span className="text-[9px] uppercase font-black text-gray-400 tracking-wider">Ваша корзина</span>
            <span className="text-base font-black">
              {totalCartCount} шт. • {totalCartPrice.toLocaleString()} ₽
            </span>
          </div>
          <button
            onClick={() => setIsCartOpen(true)}
            className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl shadow-lg shadow-blue-600/30 transition-all active:scale-95 text-center text-sm"
          >
            Оформить заказ
          </button>
        </div>
      )}

      {/* Footer information */}
      <footer className="bg-gray-900 text-gray-400 py-12 mt-16 border-t border-gray-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-3">
            <div className="flex items-center gap-3 text-white">
              {generalSettings?.specificationConfig?.companyLogo ? (
                <img 
                  src={generalSettings.specificationConfig.companyLogo} 
                  alt={company.name} 
                  className="w-10 h-10 rounded-xl object-contain bg-white shadow-sm border border-gray-700"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 flex items-center justify-center text-white font-black text-lg shadow-md shadow-blue-500/20">
                  {company.name ? company.name[0].toUpperCase() : "C"}
                </div>
              )}
              <span className="font-black text-lg tracking-tight">{company.name}</span>
            </div>
            <p className="text-xs leading-relaxed text-gray-500">
              Цены указаны с учетом рекомендованных розничных коэффициентов компании. Оформление заявки не является публичной офертой и служит для формирования предварительного запроса цен и согласования спецификации.
            </p>
          </div>

          <div className="space-y-4">
            <h4 className="font-bold text-white text-sm uppercase tracking-wider">Контакты</h4>
            <div className="space-y-2.5 text-xs text-gray-400">
              {landing.phone && <div className="flex items-center gap-2"><Phone className="w-4 h-4 text-blue-500" /> {landing.phone}</div>}
              {landing.email && <div className="flex items-center gap-2"><Mail className="w-4 h-4 text-blue-500" /> {landing.email}</div>}
              {landing.address && <div className="flex items-center gap-2"><MapPin className="w-4 h-4 text-blue-500" /> {landing.address}</div>}
            </div>
          </div>

          <div className="space-y-4">
            <h4 className="font-bold text-white text-sm uppercase tracking-wider">Быстрый заказ</h4>
            <p className="text-xs leading-relaxed text-gray-500">
              Вы можете добавить нужные кухонные или другие мебельные модули в корзину и отправить заявку. Мы сразу же свяжемся с вами для составления проекта.
            </p>
          </div>
        </div>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 pt-8 border-t border-gray-800 text-center text-xs text-gray-600">
          © {new Date().getFullYear()} {company.name}. Все права защищены.
        </div>
      </footer>

      {/* Cart Modal (Full-screen native sheet on mobile, 2-column dialog on desktop) */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm sm:p-4">
          <div
            className="absolute inset-0"
            onClick={() => setIsCartOpen(false)}
          />

          <div className="relative w-full max-w-4xl bg-white h-[100dvh] sm:h-[92dvh] md:h-auto md:max-h-[90vh] rounded-none sm:rounded-[28px] md:rounded-[32px] shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 md:zoom-in-95 duration-200">
            {/* Mobile Sticky Top Header */}
            <div className="md:hidden shrink-0 px-4 py-3.5 bg-white border-b border-gray-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
                  <ShoppingCart className="w-4.5 h-4.5" />
                </div>
                <div>
                  <h3 className="font-black text-gray-900 text-base leading-tight">Ваша корзина</h3>
                  <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">
                    Товаров: {totalCartCount} шт.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="p-2 text-gray-400 hover:text-gray-800 hover:bg-gray-100 rounded-xl transition-colors"
                aria-label="Закрыть корзину"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Unified Scroll Body on Mobile / Side-by-Side Two Columns on Desktop */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain md:overflow-hidden md:flex md:flex-row">
              {/* Left: Cart Items List */}
              <div className="md:flex-[1.5] flex flex-col min-h-0 bg-white">
                <div className="hidden md:flex shrink-0 p-6 border-b border-gray-100 items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600">
                      <ShoppingCart className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-black text-gray-900 text-xl tracking-tight">Корзина заказа</h3>
                      <p className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">Всего товаров: {totalCartCount}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsCartOpen(false)}
                    className="p-2 text-gray-400 hover:text-gray-900 hover:bg-gray-100 rounded-xl transition-all"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="md:flex-1 md:overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5">
                  {Object.keys(cart).length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-full text-center text-gray-400 space-y-4 py-12">
                      <div className="w-20 h-20 bg-gray-50 rounded-3xl flex items-center justify-center">
                        <ShoppingCart className="w-10 h-10 text-gray-200" />
                      </div>
                      <div className="font-bold text-lg text-gray-900">Ваша корзина пуста</div>
                      <p className="text-sm text-gray-400 max-w-xs leading-relaxed">Выберите понравившиеся модули и комплектующие в каталоге, чтобы отправить запрос на расчет.</p>
                    </div>
                  ) : (
                    Object.entries(cart).map(([cartKey, item]: [string, any]) => {
                      const product = item.product;
                      const unitPrice = getCartItemUnitPrice(item);
                      const selfAnalogs = getProductAnalogs(product);
                      const selfAnalogToggleKey = `${cartKey}::self`;
                      const isSelfAnalogOpen = expandedAnalogKey === selfAnalogToggleKey;

                      return (
                        <div
                          key={cartKey}
                          className="flex flex-col gap-3.5 p-3.5 sm:p-5 bg-gray-50/60 rounded-2xl sm:rounded-[24px] border border-gray-100 relative transition-all md:hover:bg-white md:hover:shadow-xl md:hover:shadow-blue-500/5 md:hover:border-blue-100"
                        >
                          <div className="flex gap-3 sm:gap-4">
                            <div className="w-16 h-16 sm:w-20 sm:h-20 bg-white rounded-2xl overflow-hidden border border-gray-200 flex-shrink-0 flex items-center justify-center shadow-sm">
                              {(product.images?.[0] || product.image) ? (
                                <img
                                  src={product.images?.[0] || product.image}
                                  alt={product.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <ImageIcon className="w-7 h-7 text-gray-200" />
                              )}
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <h4 className="font-black text-sm text-gray-900 leading-snug break-words mb-0.5">
                                    {product.name}
                                  </h4>
                                  {item.variationId && (
                                    <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-blue-50 text-blue-600 rounded-md text-[10px] font-black uppercase tracking-wider mb-1">
                                      Вариант: {product.variations?.find((v: any) => v.id === item.variationId)?.name || item.variationId}
                                    </div>
                                  )}
                                  <p className="text-[10px] text-gray-400 font-black uppercase tracking-wider">{product.category}</p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => deleteFromCart(cartKey)}
                                  className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-xl transition-all shrink-0"
                                  title="Удалить из корзины"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>

                              <div className="flex items-center justify-between gap-2 mt-3 flex-wrap">
                                <div className="flex flex-col">
                                  <span className="text-base sm:text-lg font-black text-gray-900 leading-none">
                                    {(unitPrice * item.qty).toLocaleString()} ₽
                                  </span>
                                  <span className="text-[10px] text-gray-400 font-bold mt-1">
                                    {unitPrice.toLocaleString()} ₽ за ед.
                                  </span>
                                </div>

                                <div className="flex items-center bg-white rounded-xl p-1 border border-gray-200 shadow-sm">
                                  <button
                                    type="button"
                                    onClick={() => removeFromCart(product.id, item.variationId)}
                                    className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="px-2.5 sm:px-3 font-black text-sm text-gray-900">{item.qty}</span>
                                  <button
                                    type="button"
                                    onClick={() => addToCart(product, item.variationId)}
                                    className="p-1.5 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Standalone cart item analog selector */}
                          {selfAnalogs.length > 0 && (
                            <div className="pt-2.5 border-t border-gray-100 space-y-2">
                              <button
                                type="button"
                                onClick={() => setExpandedAnalogKey(isSelfAnalogOpen ? null : selfAnalogToggleKey)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold transition-colors"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5 text-amber-600" />
                                <span>{isSelfAnalogOpen ? "Скрыть аналоги" : `Заменить на аналог (${selfAnalogs.length})`}</span>
                              </button>
                              {isSelfAnalogOpen && (
                                <div className="space-y-1.5 bg-white p-2.5 rounded-2xl border border-amber-200/80 shadow-sm">
                                  {selfAnalogs.map((analog: any) => {
                                    const analogPrice = getProductRetailPrice(analog, null, new Set());
                                    const diff = analogPrice - unitPrice;
                                    return (
                                      <button
                                        key={analog.id}
                                        type="button"
                                        onClick={() => replaceCartItemWithAnalog(cartKey, analog)}
                                        className="w-full text-left flex items-center justify-between gap-2 p-2 rounded-xl border border-gray-100 hover:border-amber-300 hover:bg-amber-50/50 transition-all"
                                      >
                                        <div className="flex items-center gap-2 min-w-0">
                                          <div className="w-8 h-8 rounded-lg bg-gray-50 border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center">
                                            {(analog.images?.[0] || analog.image) ? (
                                              <img src={analog.images?.[0] || analog.image} alt={analog.name} className="w-full h-full object-cover" />
                                            ) : (
                                              <ImageIcon className="w-3.5 h-3.5 text-gray-300" />
                                            )}
                                          </div>
                                          <div className="min-w-0">
                                            <div className="text-[11px] font-bold text-gray-900 leading-tight break-words">{analog.name}</div>
                                            <div className="text-[10px] font-bold text-gray-500">
                                              {analogPrice.toLocaleString()} ₽{" "}
                                              <span className={diff > 0 ? "text-amber-700" : diff < 0 ? "text-emerald-700" : "text-gray-400"}>
                                                ({diff > 0 ? `+${diff.toLocaleString()} ₽` : diff < 0 ? `${diff.toLocaleString()} ₽` : "та же цена"})
                                              </span>
                                            </div>
                                          </div>
                                        </div>
                                        <span className="shrink-0 text-[10px] font-black text-blue-600 bg-blue-50 px-2 py-1 rounded-lg">
                                          Выбрать
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Standard equipment (included in price) with real names & 1-click analog switching */}
                          {(() => {
                            const overrides = item.equipmentOverrides || {};
                            const stdEquip = (product.moduleStandardEquipment || []).map((se: any) => {
                              const origId = String(se?.id || "");
                              const origProd = findProductById(origId);
                              const overrideId = overrides[origId];
                              const activeProd = overrideId ? (findProductById(overrideId) || origProd) : origProd;
                              const isReplaced = Boolean(overrideId && String(overrideId) !== origId && activeProd);
                              const fallbackName = se.name || se.title || se.productName || origProd?.name || "Комплектующее";
                              const displayName = activeProd?.name || fallbackName;
                              const unit = activeProd?.unit || se.unit || origProd?.unit || "шт.";
                              const analogs = getProductAnalogs(origProd);
                              const origPrice = getSimpleProductRetailPrice(origProd);
                              const activePrice = getSimpleProductRetailPrice(activeProd);
                              const unitDelta = isReplaced ? activePrice - origPrice : 0;
                              return {
                                origId,
                                activeId: activeProd?.id ? String(activeProd.id) : origId,
                                name: displayName,
                                origName: origProd?.name || fallbackName,
                                qty: Number(se.qty) || 1,
                                unit,
                                image: activeProd?.images?.[0] || activeProd?.image || "",
                                origImage: origProd?.images?.[0] || origProd?.image || "",
                                origProd,
                                analogs,
                                origPrice,
                                isReplaced,
                                unitDelta,
                              };
                            });

                            if (stdEquip.length === 0) return null;

                            return (
                              <div className="pt-3 border-t border-gray-100 space-y-2">
                                <div className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-800 bg-emerald-50/80 px-2.5 py-1 rounded-lg border border-emerald-100/80 w-fit">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span>Входит в стандартную комплектацию:</span>
                                </div>
                                <div className="space-y-2">
                                  {stdEquip.map((st: any, idx: number) => {
                                    const eqTotalQty = st.qty * item.qty;
                                    const totalDeltaForLine = st.unitDelta * eqTotalQty;
                                    const toggleKey = `${cartKey}::std::${st.origId || idx}`;
                                    const isPickerOpen = expandedAnalogKey === toggleKey;
                                    const hasAnalogs = st.analogs.length > 0;

                                    return (
                                      <div
                                        key={`${st.origId}_${idx}`}
                                        className={`bg-white rounded-2xl border p-2.5 transition-all ${
                                          st.isReplaced
                                            ? "border-amber-300 bg-amber-50/20"
                                            : "border-gray-200"
                                        }`}
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="flex items-start gap-2 min-w-0">
                                            {st.image ? (
                                              <img
                                                src={st.image}
                                                alt={st.name}
                                                referrerPolicy="no-referrer"
                                                className="w-8 h-8 rounded-lg object-cover border border-gray-200 shrink-0 mt-0.5"
                                              />
                                            ) : (
                                              <div className="w-6 h-6 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center shrink-0 mt-0.5">
                                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                              </div>
                                            )}
                                            <div className="min-w-0">
                                              <div className="text-[11px] sm:text-xs font-bold text-gray-900 leading-snug break-words">
                                                {st.name}
                                              </div>
                                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                                <span className="font-black text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100">
                                                  {eqTotalQty} {st.unit}
                                                </span>
                                                {st.isReplaced && (
                                                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                                    Аналог{" "}
                                                    {totalDeltaForLine > 0
                                                      ? `+${totalDeltaForLine.toLocaleString()} ₽`
                                                      : totalDeltaForLine < 0
                                                      ? `${totalDeltaForLine.toLocaleString()} ₽`
                                                      : "без доплаты"}
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                          </div>

                                          {hasAnalogs && (
                                            <button
                                              type="button"
                                              onClick={() => setExpandedAnalogKey(isPickerOpen ? null : toggleKey)}
                                              className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-black transition-colors"
                                            >
                                              <ArrowLeftRight className="w-3 h-3 text-amber-600" />
                                              <span>{isPickerOpen ? "Закрыть" : "Заменить"}</span>
                                            </button>
                                          )}
                                        </div>

                                        {isPickerOpen && hasAnalogs && (
                                          <div className="mt-2.5 pt-2.5 border-t border-gray-100 space-y-1.5">
                                            <div className="text-[10px] font-black uppercase tracking-wider text-gray-400 px-1">
                                              Выберите вариант комплектации:
                                            </div>

                                            {/* Original standard item */}
                                            <button
                                              type="button"
                                              onClick={() => setEquipmentOverride(cartKey, st.origId, null)}
                                              className={`w-full text-left flex items-center justify-between gap-2 p-2 rounded-xl border transition-all ${
                                                !st.isReplaced
                                                  ? "border-emerald-300 bg-emerald-50/70"
                                                  : "border-gray-100 bg-gray-50/50 hover:border-gray-300"
                                              }`}
                                            >
                                              <div className="flex items-center gap-2 min-w-0">
                                                {st.origImage ? (
                                                  <img src={st.origImage} alt={st.origName} className="w-7 h-7 rounded-lg object-cover border border-gray-200 shrink-0" />
                                                ) : (
                                                  <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                                )}
                                                <div className="min-w-0">
                                                  <div className="text-[11px] font-bold text-gray-900 leading-tight break-words">
                                                    {st.origName}
                                                  </div>
                                                  <div className="text-[10px] font-semibold text-emerald-700">Стандарт (включено в цену)</div>
                                                </div>
                                              </div>
                                              {!st.isReplaced && (
                                                <span className="shrink-0 text-[10px] font-black text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md">
                                                  Выбрано
                                                </span>
                                              )}
                                            </button>

                                            {/* Analog options */}
                                            {st.analogs.map((analog: any) => {
                                              const isSelected = String(analog.id) === st.activeId;
                                              const analogPrice = getSimpleProductRetailPrice(analog);
                                              const deltaPerUnit = analogPrice - st.origPrice;
                                              const deltaTotal = deltaPerUnit * eqTotalQty;
                                              return (
                                                <button
                                                  key={analog.id}
                                                  type="button"
                                                  onClick={() => setEquipmentOverride(cartKey, st.origId, String(analog.id))}
                                                  className={`w-full text-left flex items-center justify-between gap-2 p-2 rounded-xl border transition-all ${
                                                    isSelected
                                                      ? "border-amber-400 bg-amber-50/80"
                                                      : "border-gray-100 bg-white hover:border-amber-300 hover:bg-amber-50/40"
                                                  }`}
                                                >
                                                  <div className="flex items-center gap-2 min-w-0">
                                                    {(analog.images?.[0] || analog.image) ? (
                                                      <img src={analog.images?.[0] || analog.image} alt={analog.name} className="w-7 h-7 rounded-lg object-cover border border-gray-200 shrink-0" />
                                                    ) : (
                                                      <ArrowLeftRight className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                                    )}
                                                    <div className="min-w-0">
                                                      <div className="text-[11px] font-bold text-gray-900 leading-tight break-words">
                                                        {analog.name}
                                                      </div>
                                                      <div className={`text-[10px] font-bold ${deltaTotal > 0 ? "text-amber-700" : deltaTotal < 0 ? "text-emerald-700" : "text-gray-500"}`}>
                                                        {deltaTotal > 0
                                                          ? `+${deltaTotal.toLocaleString()} ₽ за ${eqTotalQty} ${st.unit}`
                                                          : deltaTotal < 0
                                                          ? `${deltaTotal.toLocaleString()} ₽ за ${eqTotalQty} ${st.unit}`
                                                          : "Без доплаты"}
                                                      </div>
                                                    </div>
                                                  </div>
                                                  <span className={`shrink-0 text-[10px] font-black px-2 py-0.5 rounded-md ${
                                                    isSelected ? "bg-amber-200 text-amber-900" : "bg-blue-50 text-blue-600"
                                                  }`}>
                                                    {isSelected ? "Выбрано" : "Выбрать"}
                                                  </span>
                                                </button>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}

                          {/* Completing Hardware / Required Companions Verification */}
                          {(() => {
                            const reqProds = (product.requiredProducts || []).map((rp: any) => {
                              const found = findProductById(rp.id);
                              return found ? { ...found, requiredQty: rp.qty } : null;
                            }).filter(Boolean);

                            if (reqProds.length === 0) return null;

                            return (
                              <div className="pt-3 border-t border-gray-100 space-y-2.5">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <div className="flex items-center gap-1.5 text-[11px] font-black text-amber-900 uppercase tracking-tight">
                                    <Sparkles className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                                    <span>Комплектуемая фурнитура:</span>
                                  </div>
                                  <span className="text-[10px] font-extrabold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded-md">
                                    Сопутка
                                  </span>
                                </div>

                                <div className="space-y-2">
                                  {reqProds.map((reqP: any) => {
                                    const neededQty = (reqP.requiredQty || 1) * item.qty;
                                    const currentInCart = getQtyInCartForProduct(reqP.id);
                                    const reqAnalogs = getProductAnalogs(reqP);
                                    const analogInCartQty = reqAnalogs.reduce((sum: number, a: any) => sum + getQtyInCartForProduct(a.id), 0);
                                    const isFulfilled = currentInCart + analogInCartQty >= neededQty;
                                    const reqPrice = getProductRetailPrice(reqP, null, new Set());
                                    const reqToggleKey = `${cartKey}::req::${reqP.id}`;
                                    const isReqAnalogOpen = expandedAnalogKey === reqToggleKey;

                                    return (
                                      <div
                                        key={reqP.id}
                                        className={`p-2.5 rounded-2xl border transition-all space-y-2 ${
                                          isFulfilled
                                            ? "bg-emerald-50/40 border-emerald-200/80 text-emerald-950"
                                            : "bg-amber-50/70 border-amber-300 shadow-2xs text-gray-900"
                                        }`}
                                      >
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                          <div className="flex items-center gap-2.5 min-w-0">
                                            <div className={`w-9 h-9 rounded-xl overflow-hidden shrink-0 border flex items-center justify-center font-bold text-xs ${
                                              isFulfilled ? "bg-emerald-100 border-emerald-200 text-emerald-700" : "bg-amber-100 border-amber-200 text-amber-800"
                                            }`}>
                                              {(reqP.images?.[0] || reqP.image) ? (
                                                <img src={reqP.images?.[0] || reqP.image} alt={reqP.name} className="w-full h-full object-cover" />
                                              ) : (
                                                isFulfilled ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />
                                              )}
                                            </div>

                                            <div className="min-w-0">
                                              <div className="flex items-center gap-1.5 flex-wrap">
                                                <span className="text-xs font-extrabold text-gray-900 leading-tight break-words">{reqP.name}</span>
                                                <span className="text-[10px] text-gray-500 font-bold">
                                                  {reqPrice > 0 ? `${reqPrice.toLocaleString()} ₽/шт` : 'Бесплатно'}
                                                </span>
                                              </div>
                                              <div className="text-[11px] font-bold mt-0.5">
                                                {isFulfilled ? (
                                                  <span className="text-emerald-700 flex items-center gap-1">
                                                    <Check className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                                                    Добавлено: {currentInCart + analogInCartQty} из {neededQty} {reqP.unit || "шт."}
                                                  </span>
                                                ) : (
                                                  <span className="text-amber-900">
                                                    Нужно {neededQty} {reqP.unit || "шт."} <span className="text-amber-700 font-medium">(в корзине: {currentInCart + analogInCartQty})</span>
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                          </div>

                                          <div className="shrink-0 flex items-center gap-1.5 self-end sm:self-auto flex-wrap">
                                            {reqAnalogs.length > 0 && (
                                              <button
                                                type="button"
                                                onClick={() => setExpandedAnalogKey(isReqAnalogOpen ? null : reqToggleKey)}
                                                className="px-2 py-1.5 bg-white hover:bg-amber-100 border border-amber-200 text-amber-800 font-black text-[10px] rounded-xl transition-all flex items-center gap-1"
                                              >
                                                <ArrowLeftRight className="w-3 h-3" />
                                                <span>Аналоги</span>
                                              </button>
                                            )}
                                            {!isFulfilled ? (
                                              <button
                                                type="button"
                                                onClick={() => addRequiredToCart(reqP, neededQty - (currentInCart + analogInCartQty))}
                                                className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white font-black text-xs rounded-xl transition-all flex items-center gap-1 shadow-sm"
                                              >
                                                <Plus className="w-3.5 h-3.5" />
                                                <span>Добавить ({neededQty - (currentInCart + analogInCartQty)})</span>
                                              </button>
                                            ) : (
                                              <div className="flex items-center gap-1 text-[10px] font-black text-emerald-700 bg-emerald-100/90 px-2.5 py-1 rounded-lg border border-emerald-200/60">
                                                <Check className="w-3 h-3" /> OK
                                              </div>
                                            )}
                                          </div>
                                        </div>

                                        {isReqAnalogOpen && reqAnalogs.length > 0 && (
                                          <div className="pt-2 border-t border-amber-200/60 space-y-1.5">
                                            {reqAnalogs.map((analog: any) => {
                                              const aPrice = getProductRetailPrice(analog, null, new Set());
                                              const aDiff = aPrice - reqPrice;
                                              const missing = Math.max(1, neededQty - (currentInCart + analogInCartQty));
                                              return (
                                                <div key={analog.id} className="flex items-center justify-between gap-2 p-2 bg-white rounded-xl border border-gray-100">
                                                  <div className="min-w-0">
                                                    <div className="text-[11px] font-bold text-gray-900 break-words">{analog.name}</div>
                                                    <div className="text-[10px] font-bold text-gray-500">
                                                      {aPrice.toLocaleString()} ₽{" "}
                                                      <span className={aDiff > 0 ? "text-amber-700" : aDiff < 0 ? "text-emerald-700" : ""}>
                                                        ({aDiff > 0 ? `+${aDiff.toLocaleString()} ₽` : aDiff < 0 ? `${aDiff.toLocaleString()} ₽` : "та же цена"})
                                                      </span>
                                                    </div>
                                                  </div>
                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      addRequiredToCart(analog, missing);
                                                      setExpandedAnalogKey(null);
                                                    }}
                                                    className="shrink-0 px-2.5 py-1 bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black rounded-lg"
                                                  >
                                                    Добавить аналог
                                                  </button>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right (Desktop) / Below Items (Mobile): Checkout Form */}
              {Object.keys(cart).length > 0 && (
                <div className="md:flex-1 bg-gray-50 border-t md:border-t-0 md:border-l border-gray-200/70 flex flex-col min-h-0">
                  <div className="p-4 sm:p-6 md:p-7 border-b border-gray-200/50 bg-white/70">
                    <h3 className="font-black text-gray-900 text-base sm:text-lg uppercase tracking-tight mb-3 sm:mb-5">
                      Оформление заказа
                    </h3>

                    <div className="space-y-3">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-bold text-gray-500">Сумма заказа:</span>
                        <span className="text-xl sm:text-2xl font-black text-gray-900 tracking-tighter">
                          {totalCartPrice.toLocaleString()} ₽
                        </span>
                      </div>
                      <div className="p-3 sm:p-3.5 bg-blue-50 rounded-2xl border border-blue-100/70">
                        <p className="text-[11px] leading-relaxed text-blue-700 font-medium">
                          * Менеджер свяжется с вами для уточнения деталей проекта, согласования материалов и расчета стоимости доставки.
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="md:flex-1 md:overflow-y-auto p-4 sm:p-6 md:p-7 pb-6">
                    <form id="storefront-checkout-form" onSubmit={handleCheckoutSubmit} className="space-y-4 sm:space-y-5">
                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-black uppercase text-gray-500 tracking-widest ml-1">Ваше Имя *</label>
                        <input
                          type="text"
                          required
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Как к вам обращаться?"
                          className="w-full px-4 py-3.5 bg-white border border-gray-200 rounded-2xl text-base md:text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all shadow-sm"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-black uppercase text-gray-500 tracking-widest ml-1">Контактный телефон *</label>
                        <input
                          type="tel"
                          required
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="+7 (___) ___-__-__"
                          className="w-full px-4 py-3.5 bg-white border border-gray-200 rounded-2xl text-base md:text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all shadow-sm"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[11px] font-black uppercase text-gray-500 tracking-widest ml-1">Комментарий</label>
                        <textarea
                          rows={2}
                          value={customerComment}
                          onChange={(e) => setCustomerComment(e.target.value)}
                          placeholder="Пожелания или особенности заказа..."
                          className="w-full px-4 py-3 bg-white border border-gray-200 rounded-2xl text-base md:text-sm focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all shadow-sm resize-none"
                        />
                      </div>

                      {/* Desktop Submit Button */}
                      <button
                        type="submit"
                        disabled={submittingOrder}
                        className="hidden md:flex w-full py-4.5 bg-blue-600 hover:bg-blue-700 text-white font-black rounded-[20px] shadow-xl shadow-blue-500/30 transition-all items-center justify-center gap-3 text-sm active:scale-95 disabled:opacity-50 group mt-2 uppercase tracking-widest"
                      >
                        {submittingOrder ? (
                          <>
                            <Loader2 className="w-5 h-5 animate-spin" />
                            Обработка...
                          </>
                        ) : (
                          <>
                            Отправить заявку
                            <ChevronRight className="w-5 h-5 group-hover:translate-x-1 transition-transform" />
                          </>
                        )}
                      </button>
                      <p className="text-[10px] text-center text-gray-400 font-medium px-2">
                        Нажимая «Отправить заявку», вы соглашаетесь с обработкой персональных данных
                      </p>
                    </form>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Sticky Bottom Checkout Bar (Always visible above Safari chrome) */}
            {Object.keys(cart).length > 0 && (
              <div className="md:hidden shrink-0 bg-white border-t border-gray-200 px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-8px_rgba(15,23,42,0.12)] flex items-center gap-3">
                <div className="flex flex-col shrink-0">
                  <span className="text-[10px] font-bold uppercase text-gray-400 leading-none">Итого</span>
                  <span className="text-lg font-black text-gray-900 leading-tight mt-0.5">
                    {totalCartPrice.toLocaleString()} ₽
                  </span>
                </div>
                <button
                  type="submit"
                  form="storefront-checkout-form"
                  disabled={submittingOrder}
                  className="flex-1 py-3.5 px-4 bg-blue-600 hover:bg-blue-700 active:scale-[0.98] text-white font-black rounded-2xl shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 text-xs sm:text-sm uppercase tracking-wider disabled:opacity-50"
                >
                  {submittingOrder ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Отправка...</span>
                    </>
                  ) : (
                    <>
                      <span>Отправить заявку</span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </>
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Product Detail Modal */}
      {selectedProductDetail && (() => {
        const product = selectedProductDetail;
        const displayImage = product.images?.[0] || product.image;
        const itemPrice = getProductRetailPrice(product, selectedVariationId);
        
        const cartKey = selectedVariationId ? `${product.id}_${selectedVariationId}` : product.id;
        const inCartItem = cart[cartKey];
        
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs select-none">
            <div className="absolute inset-0" onClick={() => {
              setSelectedProductDetail(null);
              setSelectedVariationId(null);
            }} />
            
            <div className="relative w-full max-w-2xl bg-white rounded-3xl overflow-hidden shadow-2xl flex flex-col md:flex-row max-h-[90vh] md:max-h-none animate-in scale-in duration-300">
              
              {/* Left Column: Image Frame */}
              <div className="w-full md:w-1/2 bg-gray-50 flex items-center justify-center relative min-h-[250px] md:min-h-none">
                {displayImage ? (
                  <img
                    src={displayImage}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover absolute inset-0"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-gray-400">
                    <ImageIcon className="w-12 h-12 text-gray-200 mb-2" />
                    <span className="text-xs uppercase font-black text-gray-300 tracking-wider">Нет фото</span>
                  </div>
                )}
                
                {/* Category Badge */}
                <span className="absolute top-4 left-4 px-2.5 py-1 bg-white/95 backdrop-blur font-bold text-[10px] uppercase tracking-wider text-blue-600 rounded-lg shadow-sm">
                  {product.category}
                </span>
              </div>

              {/* Right Column: Info and Buying panel */}
              <div className="w-full md:w-1/2 p-6 flex flex-col justify-between overflow-y-auto">
                <div>
                  <div className="flex justify-between items-start gap-4 mb-4">
                    <h3 className="font-bold text-gray-950 text-lg md:text-xl leading-snug">{product.name}</h3>
                    <button 
                      onClick={() => {
                        setSelectedProductDetail(null);
                        setSelectedVariationId(null);
                      }}
                      className="p-1 hover:bg-gray-100 rounded-xl text-gray-400 hover:text-gray-900 transition-colors"
                    >
                      <X className="w-5 h-5" />
                    </button>
                  </div>

                  <div className="space-y-4 pr-1">
                    {product.article && (
                      <span className="inline-block px-2 py-1 bg-gray-100 text-gray-600 text-xs font-bold rounded">
                        Арт: {product.article}
                      </span>
                    )}

                    {product.description && (
                      <div>
                        <h5 className="text-[10px] font-black text-gray-400 uppercase tracking-wider mb-1">Описание</h5>
                        <p className="text-xs text-gray-600 leading-relaxed">{product.description}</p>
                      </div>
                    )}

                    {/* Variations Selection */}
                    {product.variations && product.variations.length > 0 && (
                      <div className="space-y-2">
                        <h5 className="text-[10px] font-black text-gray-400 uppercase tracking-wider mb-2">Выберите вариант / размер</h5>
                        <div className="flex flex-wrap gap-2">
                          <button
                            onClick={() => setSelectedVariationId(null)}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                              selectedVariationId === null 
                                ? "bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-200" 
                                : "bg-white border-gray-200 text-gray-600 hover:border-blue-300"
                            }`}
                          >
                            Стандарт
                          </button>
                          {product.variations.map((v: any) => (
                            <button
                              key={v.id}
                              onClick={() => setSelectedVariationId(v.id)}
                              className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-all ${
                                selectedVariationId === v.id 
                                  ? "bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-200" 
                                  : "bg-white border-gray-200 text-gray-600 hover:border-blue-300"
                              }`}
                            >
                              {v.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Specifications lists */}
                    <div className="space-y-2 pt-2">
                      <h5 className="text-[10px] font-black text-gray-400 uppercase tracking-wider mb-2">Технические характеристики</h5>
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        {product.brand && (
                          <div className="p-2.5 bg-gray-50 rounded-xl border border-gray-100">
                            <span className="text-[10px] text-gray-400 block mb-0.5">Бренд</span>
                            <span className="font-bold text-gray-800">{product.brand}</span>
                          </div>
                        )}
                        {product.moduleWidth && (
                          <div className="p-2.5 bg-gray-50 rounded-xl border border-gray-100">
                            <span className="text-[10px] text-gray-400 block mb-0.5">Габариты</span>
                            <span className="font-bold text-gray-800">
                              {product.moduleWidth}х{product.moduleHeight || "-"}х{product.moduleDepth || "-"} мм
                            </span>
                          </div>
                        )}
                        {product.color && (
                          <div className="p-2.5 bg-gray-50 rounded-xl border border-gray-100">
                            <span className="text-[10px] text-gray-400 block mb-0.5">Цвет / Декор</span>
                            <span className="font-bold text-gray-800">{product.color}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Companion products set details with checkboxes */}
                    {(() => {
                      const currentVar = selectedVariationId ? product.variations?.find((v: any) => v.id === selectedVariationId) : null;
                      const reqList = (currentVar?.requiredProducts && currentVar.requiredProducts.length > 0)
                        ? currentVar.requiredProducts
                        : (product.requiredProducts || []);

                      if (!reqList || reqList.length === 0) return null;

                      return (
                        <div className="p-4 bg-blue-50/50 rounded-2xl border border-blue-100/30 space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-black uppercase text-blue-700 tracking-wider flex items-center gap-1.5 leading-none">
                              <Sparkles className="w-3 h-3 text-blue-600" /> Сопутствующие товары:
                            </span>
                            <span className="text-[9px] font-bold text-blue-500 bg-blue-100/50 px-2 py-0.5 rounded-full">
                              Рекомендуем
                            </span>
                          </div>
                          
                          <div className="space-y-2">
                            {reqList.map((rp: any, idx: number) => {
                              const rpId = typeof rp === "object" ? rp.id : rp;
                              const cp = findProductById(rpId);
                              if (!cp) return null;

                              // Exclude edge banding / кромочные материалы from companion products display
                              const catLower = (cp.category || "").toLowerCase();
                              const nameLower = (cp.name || "").toLowerCase();
                              if (catLower.includes("кромк") || catLower.includes("кромочн") || nameLower.includes("кромк") || nameLower.includes("кромочн")) {
                                return null;
                              }
                              
                              const isChecked = selectedCompanionIds.has(String(rpId));
                              const cpCoeff = getProductCoefficient(cp);
                              const cpBasePrice = cp.purchasePrice !== undefined ? cp.purchasePrice : (cp.price || 0);
                              const cpRetailPrice = Math.round(cpBasePrice * cpCoeff);

                              return (
                                <label 
                                  key={idx} 
                                  className={`flex items-center justify-between p-2.5 rounded-xl border transition-all cursor-pointer ${
                                    isChecked 
                                      ? "bg-white border-blue-200 shadow-sm" 
                                      : "bg-transparent border-transparent opacity-60 grayscale"
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={isChecked}
                                      onChange={(e) => {
                                        const newSet = new Set(selectedCompanionIds);
                                        if (e.target.checked) {
                                          newSet.add(String(rpId));
                                        } else {
                                          newSet.delete(String(rpId));
                                        }
                                        setSelectedCompanionIds(newSet);
                                      }}
                                      className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500 cursor-pointer shrink-0"
                                    />
                                    <span className="text-xs font-bold text-gray-800 truncate">{cp.name}</span>
                                  </div>
                                  <span className="text-xs font-extrabold text-blue-900 shrink-0 ml-2">
                                    +{cpRetailPrice.toLocaleString()} ₽
                                  </span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* Buying section in detailed modal */}
                <div className="mt-8 pt-4 border-t border-gray-100 flex items-center justify-between gap-4">
                  <div className="flex flex-col">
                    <span className="text-[10px] uppercase font-black text-gray-400 tracking-wider">Итоговая стоимость</span>
                    <span className="text-xl font-black text-gray-950">
                      {getProductRetailPrice(product, selectedVariationId, selectedCompanionIds).toLocaleString()} ₽
                    </span>
                  </div>

                  {product.saleBlocked ? (
                    <span className="px-4 py-2 bg-amber-50 text-amber-600 border border-amber-100 rounded-xl font-bold text-sm">Продажа временно закрыта</span>
                  ) : (
                    <button
                      onClick={() => {
                        addToCart(product, selectedVariationId, selectedCompanionIds);
                        setSelectedProductDetail(null);
                        setSelectedVariationId(null);
                        // Open cart automatically to show feedback
                        setIsCartOpen(true);
                      }}
                      className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-2xl text-xs shadow-lg shadow-blue-500/20 transition-all hover:-translate-y-0.5 active:scale-95"
                    >
                      Добавить комплект
                    </button>
                  )}
                </div>

              </div>
            </div>
          </div>
        );
      })()}

      {/* Success Order Dialog */}
      {orderSuccess && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs select-none">
          <div className="bg-white p-8 rounded-[32px] shadow-2xl max-w-sm text-center border border-gray-100 animate-in scale-in duration-300">
            <div className="w-16 h-16 rounded-3xl bg-green-50 text-green-600 flex items-center justify-center mx-auto mb-6">
              <Check className="w-8 h-8" strokeWidth={3} />
            </div>
            <h3 className="text-xl font-black text-gray-900 mb-2">Заявка успешно создана!</h3>
            <p className="text-xs text-gray-500 leading-relaxed mb-6">
              Ваш заказ зарегистрирован в нашей системе под номером <span className="font-extrabold text-blue-600">#{orderSuccess.split("_")[1]}</span>. Дизайнеры и менеджеры {company.name} свяжутся с вами в ближайшее время по указанному номеру телефона для уточнения деталей. Спасибо за выбор нашей компании!
            </p>
            <button
              onClick={() => setOrderSuccess(null)}
              className="w-full py-3 bg-gray-900 hover:bg-gray-800 text-white font-bold rounded-2xl transition-colors"
            >
              Отлично
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
