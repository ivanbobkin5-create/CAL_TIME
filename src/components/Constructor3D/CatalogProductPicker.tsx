import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, Check, X, ChevronDown, Package, AlertTriangle } from 'lucide-react';

export interface CatalogProductOption {
  id: string;
  name: string;
  category?: string;
  article?: string;
  vendorArticle?: string;
  sku?: string;
  brand?: string;
  price?: number;
  purchasePrice?: number;
  unit?: string;
}

interface CatalogProductPickerProps {
  label: string;
  catalogProducts: CatalogProductOption[];
  selectedProductId?: string;
  selectedProductName?: string;
  preferredCategories?: string[];
  preferredKeywords?: string[];
  placeholder?: string;
  onSelect: (product: { id?: string; name: string } | null) => void;
}

const normalize = (s: string) =>
  String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .trim();

export const CatalogProductPicker: React.FC<CatalogProductPickerProps> = ({
  label,
  catalogProducts = [],
  selectedProductId,
  selectedProductName,
  preferredCategories = [],
  preferredKeywords = [],
  placeholder = 'Выберите товар из каталога...',
  onSelect,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [showAllCatalog, setShowAllCatalog] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setSearch('');
    }
  }, [isOpen]);

  const matchedProduct = useMemo(() => {
    if (!Array.isArray(catalogProducts) || catalogProducts.length === 0) return null;
    if (selectedProductId) {
      const byId = catalogProducts.find((p) => String(p.id) === String(selectedProductId));
      if (byId) return byId;
    }
    if (selectedProductName) {
      const normName = normalize(selectedProductName);
      if (normName) {
        const byExact = catalogProducts.find((p) => normalize(p.name) === normName);
        if (byExact) return byExact;
      }
    }
    return null;
  }, [catalogProducts, selectedProductId, selectedProductName]);

  const recommendedProducts = useMemo(() => {
    if (!Array.isArray(catalogProducts)) return [];
    const normCats = preferredCategories.map(normalize).filter(Boolean);
    const normKeys = preferredKeywords.map(normalize).filter(Boolean);
    if (normCats.length === 0 && normKeys.length === 0) return catalogProducts;

    return catalogProducts.filter((p) => {
      const pCat = normalize(p.category || '');
      const pName = normalize(p.name || '');
      const pBrand = normalize(p.brand || '');
      if (normCats.some((c) => pCat === c || pCat.includes(c))) return true;
      if (normKeys.some((k) => pName.includes(k) || pBrand.includes(k))) return true;
      return false;
    });
  }, [catalogProducts, preferredCategories, preferredKeywords]);

  const filteredOptions = useMemo(() => {
    const q = normalize(search);
    // When user types a search query, search across the entire catalog so nothing is hidden
    const baseList =
      q || showAllCatalog || recommendedProducts.length === 0
        ? catalogProducts
        : recommendedProducts;

    if (!q) return baseList.slice(0, 80);

    const terms = q.split(/\s+/).filter(Boolean);
    return baseList
      .filter((p) => {
        const haystack = normalize(
          `${p.name || ''} ${p.article || ''} ${p.vendorArticle || ''} ${p.sku || ''} ${p.brand || ''} ${p.category || ''}`
        );
        return terms.every((t) => haystack.includes(t));
      })
      .slice(0, 80);
  }, [catalogProducts, recommendedProducts, search, showAllCatalog]);

  const formatPrice = (p: CatalogProductOption) => {
    const retail = Number(p.price) || 0;
    const purchase = Number(p.purchasePrice) || 0;
    if (retail > 0) return `${Math.round(retail).toLocaleString('ru-RU')} ₽`;
    if (purchase > 0) return `зак. ${Math.round(purchase).toLocaleString('ru-RU')} ₽`;
    return '';
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between gap-2 mb-1">
        <label className="block text-slate-600 font-medium">{label}</label>
        {matchedProduct ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
            <Check className="w-2.5 h-2.5" />
            В каталоге{formatPrice(matchedProduct) ? ` · ${formatPrice(matchedProduct)}` : ''}
          </span>
        ) : selectedProductName ? (
          <span
            className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded"
            title="Указано текстом без привязки к товару каталога — выберите реальный товар из списка"
          >
            <AlertTriangle className="w-2.5 h-2.5" />
            Не привязан
          </span>
        ) : null}
      </div>

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className={`w-full px-3 py-2 border rounded-xl text-left flex items-center justify-between gap-2 transition-colors bg-white cursor-pointer ${
          isOpen
            ? 'border-blue-500 ring-2 ring-blue-100'
            : matchedProduct
              ? 'border-emerald-300 hover:border-emerald-400'
              : 'border-slate-300 hover:border-blue-400'
        }`}
      >
        <div className="min-w-0 flex-1">
          {matchedProduct ? (
            <div className="flex flex-col">
              <span className="text-xs font-semibold text-slate-900 truncate">
                {matchedProduct.name}
              </span>
              <span className="text-[10px] text-slate-500 truncate">
                {[
                  matchedProduct.category,
                  matchedProduct.article || matchedProduct.sku
                    ? `Арт: ${matchedProduct.article || matchedProduct.sku}`
                    : '',
                  matchedProduct.brand,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          ) : selectedProductName ? (
            <div className="flex flex-col">
              <span className="text-xs font-medium text-slate-600 truncate">
                {selectedProductName}
              </span>
              <span className="text-[10px] text-amber-600">
                Нажмите, чтобы выбрать реальный товар из каталога
              </span>
            </div>
          ) : (
            <span className="text-xs text-slate-400">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {(matchedProduct || selectedProductId) && (
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(null);
              }}
              className="p-0.5 rounded hover:bg-slate-100 text-slate-400 hover:text-rose-500"
              title="Сбросить выбор товара"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 mt-1.5 z-50 bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden">
          <div className="p-2 border-b border-slate-100 bg-slate-50 space-y-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по названию, артикулу, бренду..."
                className="w-full pl-8 pr-7 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-500"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            {recommendedProducts.length > 0 && !search && (
              <div className="flex items-center gap-1 text-[10px]">
                <button
                  type="button"
                  onClick={() => setShowAllCatalog(false)}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer ${
                    !showAllCatalog
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Подходящие ({recommendedProducts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllCatalog(true)}
                  className={`px-2 py-0.5 rounded font-semibold transition-colors cursor-pointer ${
                    showAllCatalog
                      ? 'bg-blue-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Весь каталог ({catalogProducts.length})
                </button>
              </div>
            )}
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {filteredOptions.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400 flex flex-col items-center gap-1">
                <Package className="w-5 h-5 text-slate-300" />
                <span>
                  {catalogProducts.length === 0
                    ? 'В каталоге пока нет товаров'
                    : 'Ничего не найдено по запросу'}
                </span>
              </div>
            ) : (
              filteredOptions.map((prod) => {
                const isSelected =
                  matchedProduct && String(matchedProduct.id) === String(prod.id);
                const priceLabel = formatPrice(prod);
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => {
                      onSelect({ id: String(prod.id), name: prod.name });
                      setIsOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-blue-50/70 transition-colors cursor-pointer ${
                      isSelected ? 'bg-blue-50' : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-800 truncate flex items-center gap-1.5">
                        {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                        <span className="truncate">{prod.name}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate mt-0.5">
                        {[
                          prod.category,
                          prod.article || prod.sku ? `Арт: ${prod.article || prod.sku}` : '',
                          prod.brand,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </div>
                    </div>
                    {priceLabel && (
                      <span className="text-[11px] font-bold text-slate-700 whitespace-nowrap shrink-0 tabular-nums">
                        {priceLabel}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
