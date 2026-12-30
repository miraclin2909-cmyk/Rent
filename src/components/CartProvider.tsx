"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { CartDrawer } from "@/components/CartDrawer";
import { calculateInclusiveRentalDays } from "@/lib/rental-dates";
import {
  buildCartItemKey,
  computeRentalUnitRateForDimensions,
} from "@/lib/cart-dimensions";
import type { MeasurementUnit } from "@/lib/measurements";

export type CartMode = "BUY" | "RENT";

export interface CartItem {
  key: string;
  mode: CartMode;
  productId: string;
  sku: string;
  name: string;
  slug: string;
  imageUrl: string;
  quantity: number;
  maxStock?: number;
  minRentalQty?: number;
  maxRentalQty?: number;
  unitPrice: number | null;
  rentalBasis?: "DAILY" | "WEEKLY" | "MONTHLY";
  securityDeposit?: number | null;
  prepBufferDays?: number;
  startDate?: string;
  endDate?: string;
  eventLocation?: string;
  customWidth?: number;
  customHeight?: number;
  measurementUnit?: MeasurementUnit;
  standardUnitsCount?: number;
}

export interface AddCartResult {
  added: boolean;
  clamped: boolean;
  quantity: number;
  maxAllowed?: number;
}

interface CartContextValue {
  items: CartItem[];
  buyItems: CartItem[];
  rentItems: CartItem[];
  totalCount: number;
  hydrated: boolean;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  refreshCart: () => Promise<void>;
  addBuyItem: (item: Omit<CartItem, "key" | "mode">, openCart?: boolean) => AddCartResult;
  addRentItem: (item: Omit<CartItem, "key" | "mode">, openCart?: boolean) => AddCartResult;
  updateItem: (key: string, patch: Partial<CartItem>) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
}

const DEFAULT_ADD_RESULT: AddCartResult = { added: false, clamped: false, quantity: 0 };

const CartContext = createContext<CartContextValue>({
  items: [],
  buyItems: [],
  rentItems: [],
  totalCount: 0,
  hydrated: false,
  drawerOpen: false,
  openDrawer: () => {},
  closeDrawer: () => {},
  refreshCart: async () => {},
  addBuyItem: () => DEFAULT_ADD_RESULT,
  addRentItem: () => DEFAULT_ADD_RESULT,
  updateItem: () => {},
  removeItem: () => {},
  clearCart: () => {},
});

export function getRentalDurationDays(item: Pick<CartItem, "startDate" | "endDate">): number {
  return calculateInclusiveRentalDays(item.startDate, item.endDate);
}

export function getItemEstimate(item: CartItem): number | null {
  if (item.unitPrice === null || item.unitPrice === undefined) return null;
  if (item.mode === "BUY") return item.unitPrice * item.quantity;
  const days = getRentalDurationDays(item);
  if (days <= 0) return null;
  const effectiveUnitRate = item.standardUnitsCount
    ? item.unitPrice * item.standardUnitsCount
    : computeRentalUnitRateForDimensions(item.unitPrice, item);
  return Math.round(effectiveUnitRate * item.quantity * days * 100) / 100;
}

export function CartProvider({
  children,
  initialItems = [],
}: {
  children: React.ReactNode;
  initialItems?: CartItem[];
}) {
  const [items, setItems] = useState<CartItem[]>(initialItems);
  const [hydrated, setHydrated] = useState(initialItems.length > 0);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const itemsRef = useRef<CartItem[]>(initialItems);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const applyServerItems = useCallback((serverItems: CartItem[]) => {
    if (!Array.isArray(serverItems)) return;
    itemsRef.current = serverItems;
    setItems(serverItems);
  }, []);

  const refreshCart = useCallback(async () => {
    try {
      const res = await fetch("/api/cart", { cache: "no-store", credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.items)) {
          applyServerItems(data.items);
        }
      }
    } catch {
      // Keep current in-memory state if request fails transiently
    } finally {
      setHydrated(true);
    }
  }, [applyServerItems]);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const commitLocal = useCallback((updater: (prev: CartItem[]) => CartItem[]) => {
    const next = updater(itemsRef.current);
    itemsRef.current = next;
    setItems(next);
    return next;
  }, []);

  const openDrawer = useCallback(() => setDrawerOpen(true), []);
  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  const addBuyItem = useCallback(
    (item: Omit<CartItem, "key" | "mode">, openCart = true): AddCartResult => {
      const key = buildCartItemKey({
        mode: "BUY",
        productId: item.productId,
        width: item.customWidth,
        height: item.customHeight,
        unit: item.measurementUnit,
      });
      const requestedAdd = Math.max(1, item.quantity || 1);
      const maxAllowed =
        item.maxStock !== undefined ? Math.max(0, item.maxStock) : undefined;

      if (maxAllowed !== undefined && maxAllowed <= 0) {
        if (openCart) setDrawerOpen(true);
        return { added: false, clamped: true, quantity: 0, maxAllowed: 0 };
      }

      const prev = itemsRef.current;
      const existing = prev.find((i) => i.key === key);
      let finalQty = requestedAdd;
      let clamped = false;
      let added = true;

      if (existing) {
        const nextQty = existing.quantity + requestedAdd;
        if (maxAllowed !== undefined && nextQty > maxAllowed) {
          finalQty = maxAllowed;
          clamped = true;
          added = finalQty > existing.quantity;
        } else {
          finalQty = nextQty;
        }
        commitLocal((cur) =>
          cur.map((i) =>
            i.key === key ? { ...i, ...item, key, mode: "BUY", quantity: finalQty } : i
          )
        );
      } else {
        if (maxAllowed !== undefined && requestedAdd > maxAllowed) {
          finalQty = maxAllowed;
          clamped = true;
        }
        commitLocal((cur) => [
          ...cur,
          { ...item, key, mode: "BUY", quantity: finalQty },
        ]);
      }

      if (openCart) setDrawerOpen(true);

      // Persist immediately to database
      void fetch("/api/cart/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          mode: "BUY",
          productId: item.productId,
          quantity: requestedAdd,
          ...(item.customWidth && item.customHeight
            ? {
                customWidth: item.customWidth,
                customHeight: item.customHeight,
                measurementUnit: item.measurementUnit || "ft",
              }
            : {}),
        }),
      })
        .then(async (res) => {
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.items)) applyServerItems(data.items);
          }
        })
        .catch(() => {});

      return { added, clamped, quantity: finalQty, maxAllowed };
    },
    [commitLocal, applyServerItems]
  );

  const addRentItem = useCallback(
    (item: Omit<CartItem, "key" | "mode">, openCart = true): AddCartResult => {
      const s = item.startDate || "";
      const e = item.endDate || "";
      const key = buildCartItemKey({
        mode: "RENT",
        productId: item.productId,
        startDate: s,
        endDate: e,
        width: item.customWidth,
        height: item.customHeight,
        unit: item.measurementUnit,
      });
      const requestedAdd = Math.max(1, item.quantity || 1);
      const maxAllowed =
        item.maxRentalQty !== undefined ? Math.max(1, item.maxRentalQty) : undefined;

      const prev = itemsRef.current;
      const existing = prev.find((i) => i.key === key);
      let finalQty = requestedAdd;
      let clamped = false;
      let added = true;

      if (existing) {
        const nextQty = existing.quantity + requestedAdd;
        if (maxAllowed !== undefined && nextQty > maxAllowed) {
          finalQty = maxAllowed;
          clamped = true;
          added = finalQty > existing.quantity;
        } else {
          finalQty = nextQty;
        }
        commitLocal((cur) =>
          cur.map((i) =>
            i.key === key ? { ...i, ...item, key, mode: "RENT", quantity: finalQty } : i
          )
        );
      } else {
        if (maxAllowed !== undefined && requestedAdd > maxAllowed) {
          finalQty = maxAllowed;
          clamped = true;
        }
        commitLocal((cur) => [
          ...cur,
          { ...item, key, mode: "RENT", quantity: finalQty },
        ]);
      }

      if (openCart) setDrawerOpen(true);

      // Persist immediately to database
      void fetch("/api/cart/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          mode: "RENT",
          productId: item.productId,
          quantity: requestedAdd,
          startDate: s,
          endDate: e,
          eventLocation: item.eventLocation || "<SITE_LOCATION>",
          ...(item.customWidth && item.customHeight
            ? {
                customWidth: item.customWidth,
                customHeight: item.customHeight,
                measurementUnit: item.measurementUnit || "ft",
              }
            : {}),
        }),
      })
        .then(async (res) => {
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.items)) applyServerItems(data.items);
          }
        })
        .catch(() => {});

      return { added, clamped, quantity: finalQty, maxAllowed };
    },
    [commitLocal, applyServerItems]
  );

  const updateItem = useCallback(
    (key: string, patch: Partial<CartItem>) => {
      commitLocal((prev) => prev.map((i) => (i.key === key ? { ...i, ...patch } : i)));

      void fetch("/api/cart/items/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ key, ...patch }),
      })
        .then(async (res) => {
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.items)) applyServerItems(data.items);
          }
        })
        .catch(() => {});
    },
    [commitLocal, applyServerItems]
  );

  const removeItem = useCallback(
    (key: string) => {
      commitLocal((prev) => prev.filter((i) => i.key !== key));

      void fetch("/api/cart/items/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ key }),
      })
        .then(async (res) => {
          if (res.ok) {
            const data = await res.json();
            if (Array.isArray(data.items)) applyServerItems(data.items);
          }
        })
        .catch(() => {});
    },
    [commitLocal, applyServerItems]
  );

  const clearCart = useCallback(() => {
    commitLocal(() => []);
    void fetch("/api/cart/clear", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({}),
    }).catch(() => {});
  }, [commitLocal]);

  const buyItems = useMemo(() => items.filter((i) => i.mode === "BUY"), [items]);
  const rentItems = useMemo(() => items.filter((i) => i.mode === "RENT"), [items]);
  const totalCount = useMemo(() => items.reduce((s, i) => s + i.quantity, 0), [items]);

  return (
    <CartContext.Provider
      value={{
        items,
        buyItems,
        rentItems,
        totalCount,
        hydrated,
        drawerOpen,
        openDrawer,
        closeDrawer,
        refreshCart,
        addBuyItem,
        addRentItem,
        updateItem,
        removeItem,
        clearCart,
      }}
    >
      {children}
      <CartDrawer />
    </CartContext.Provider>
  );
}

export function useCart() {
  return useContext(CartContext);
}
