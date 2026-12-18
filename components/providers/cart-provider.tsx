"use client";

import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export type CartItem = {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image_url?: string | null;
  category?: string | null;
  slug?: string;
};

type CartContextType = {
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  addItem: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  removeItem: (id: string) => void;
  updateQuantity: (id: string, quantity: number) => void;
  clearCart: () => void;
  reconcileItems: (items: CartItem[]) => void;
};

const CART_STORAGE_KEY = "yein-store-cart";
const MAX_QUANTITY = 99;
const EMPTY_ITEMS: CartItem[] = [];
let cachedStorageValue: string | null | undefined;
let cachedItems = EMPTY_ITEMS;
const cartListeners = new Set<() => void>();
const CartContext = createContext<CartContextType | undefined>(undefined);

function isCartItem(value: unknown): value is CartItem {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.id === "string" &&
    item.id.trim().length > 0 &&
    typeof item.name === "string" &&
    item.name.trim().length > 0 &&
    typeof item.price === "number" &&
    Number.isFinite(item.price) &&
    item.price >= 0 &&
    typeof item.quantity === "number" &&
    Number.isInteger(item.quantity) &&
    item.quantity > 0 &&
    item.quantity <= MAX_QUANTITY &&
    (item.image_url === undefined || item.image_url === null || typeof item.image_url === "string") &&
    (item.category === undefined || item.category === null || typeof item.category === "string") &&
    (item.slug === undefined || typeof item.slug === "string")
  );
}

function sanitizeItems(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return EMPTY_ITEMS;
  const byId = new Map<string, CartItem>();
  for (const entry of value) {
    if (!isCartItem(entry)) continue;
    const existing = byId.get(entry.id);
    if (existing) {
      byId.set(entry.id, {
        ...existing,
        quantity: Math.min(existing.quantity + entry.quantity, MAX_QUANTITY),
      });
    } else {
      byId.set(entry.id, entry);
    }
  }
  const items = [...byId.values()];
  return items.length > 0 ? items : EMPTY_ITEMS;
}

function readStoredCart(): string | null {
  try {
    return window.localStorage.getItem(CART_STORAGE_KEY);
  } catch {
    return null;
  }
}

function getCartSnapshot() {
  if (typeof window === "undefined") return EMPTY_ITEMS;

  const storedValue = readStoredCart();
  if (storedValue === cachedStorageValue) return cachedItems;

  cachedStorageValue = storedValue;
  if (!storedValue) {
    cachedItems = EMPTY_ITEMS;
    return cachedItems;
  }

  try {
    const parsed: unknown = JSON.parse(storedValue);
    cachedItems = sanitizeItems(parsed);
  } catch {
    cachedItems = EMPTY_ITEMS;
  }
  return cachedItems;
}

function subscribeToCart(listener: () => void) {
  cartListeners.add(listener);
  const handleStorage = (event: StorageEvent) => {
    if (event.key === CART_STORAGE_KEY || event.key === null) {
      cachedStorageValue = undefined;
      for (const subscriber of cartListeners) subscriber();
    }
  };
  window.addEventListener("storage", handleStorage);
  return () => {
    cartListeners.delete(listener);
    window.removeEventListener("storage", handleStorage);
  };
}

function updateCart(updater: (current: CartItem[]) => CartItem[]) {
  const nextItems = sanitizeItems(updater(getCartSnapshot()));
  const serialized = JSON.stringify(nextItems);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, serialized);
      cachedStorageValue = serialized;
    } catch {
      // Storage can be unavailable (private mode, quota). Keep the in-memory
      // cart working for this session instead of crashing the page.
      cachedStorageValue = readStoredCart();
    }
  }
  cachedItems = nextItems;
  for (const listener of cartListeners) listener();
}

export function CartProvider({ children }: { children: ReactNode }) {
  const items = useSyncExternalStore(subscribeToCart, getCartSnapshot, () => EMPTY_ITEMS);
  const itemCount = items.reduce((total, item) => total + item.quantity, 0);
  const subtotal = items.reduce((total, item) => total + item.price * item.quantity, 0);

  const addItem = (item: Omit<CartItem, "quantity">, quantity = 1) => {
    const safeQuantity = Number.isFinite(quantity)
      ? Math.min(Math.max(Math.trunc(quantity), 1), MAX_QUANTITY)
      : 1;
    const candidate: CartItem = { ...item, quantity: safeQuantity };
    if (!isCartItem(candidate)) return;

    updateCart((current) => {
      const existing = current.find((entry) => entry.id === item.id);

      if (existing) {
        return current.map((entry) =>
          entry.id === item.id
            ? { ...entry, quantity: Math.min(entry.quantity + safeQuantity, MAX_QUANTITY) }
            : entry,
        );
      }

      return [...current, candidate];
    });
  };

  const removeItem = (id: string) =>
    updateCart((current) => current.filter((item) => item.id !== id));

  const updateQuantity = (id: string, quantity: number) => {
    if (!Number.isFinite(quantity)) return;
    const safeQuantity = Math.min(Math.max(Math.trunc(quantity), 0), MAX_QUANTITY);
    updateCart((current) =>
      safeQuantity <= 0
        ? current.filter((item) => item.id !== id)
        : current.map((item) =>
            item.id === id ? { ...item, quantity: safeQuantity } : item,
          ),
    );
  };

  const clearCart = () => updateCart(() => EMPTY_ITEMS);
  const reconcileItems = (nextItems: CartItem[]) =>
    updateCart(() => nextItems);

  return (
    <CartContext.Provider
      value={{ items, itemCount, subtotal, addItem, removeItem, updateQuantity, clearCart, reconcileItems }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }

  return context;
}
