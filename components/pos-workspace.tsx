"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, PanelLeftClose, PanelLeftOpen, Store } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { StudioVoucher, type StudioVoucherItem } from "@/components/studio-voucher";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { notifyGoogleSheetsSync } from "@/lib/google-sheets-sync-client";
import { supabase } from "@/lib/supabase/client";
import { playOrderNotificationChime } from "@/lib/order-notifications";
import { calculatePrintPrice, formatMMK } from "@/lib/studio-pricing";
import { RegisterView } from "@/components/pos/register-view";
import { OrderBoard } from "@/components/pos/orders-board";
import { InventoryView } from "@/components/pos/inventory-view";
import { PrintHistoryView } from "@/components/pos/print-history-view";
import {
  MATERIALS_API_URL,
  MOCK_MATERIALS,
  ORDER_SOURCES,
  POS_VIEWS,
  SYNC_STALE_MS,
  formatSyncAge,
  getOrderSourceLabel,
  getOrderWorkflowError,
  getQuotationNumber,
  getYangonDate,
  isMaterial,
  isProduct,
  parseOrders,
  readApiResponse,
  toDateTimeLocalValue,
  type CartLine,
  type InventoryState,
  type Order,
  type OrderRawStatus,
  type OrderSource,
  type PosView,
  type PrintRunHistoryItem,
  type Product,
  type QuotationStatus,
  type Spool,
  type SyncHealth,
} from "@/components/pos/types";

const PnlDashboard = dynamic(
  () => import("@/components/pos/pnl-dashboard").then((mod) => mod.PnlDashboard),
  {
    loading: () => (
      <div className="rounded-xl border border-line bg-surface p-8 text-center font-mono text-xs text-ink-faint">
        Loading finance dashboard…
      </div>
    ),
  },
);

export function POSWorkspace() {
  const router = useRouter();
  const { toast } = useToast();
  const [spools, setSpools] = useState<Spool[]>([]);
  const [selectedSpoolId, setSelectedSpoolId] = useState<number>(MOCK_MATERIALS[0].id);
  const [inventoryState, setInventoryState] = useState<InventoryState>("loading");
  const [inventoryMessage, setInventoryMessage] = useState("Connecting to Bambuddy…");
  const [weight, setWeight] = useState("120");
  const [purgeGrams, setPurgeGrams] = useState("0");
  const [extraCostInput, setExtraCostInput] = useState("0");
  const [hours, setHours] = useState("6");
  const [minutes, setMinutes] = useState("0");
  const [activeView, setActiveView] = useState<PosView>("register");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [addTab, setAddTab] = useState<"custom" | "products" | "manual">("products");
  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [productSearch, setProductSearch] = useState("");
  const [productsError, setProductsError] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerHandle, setCustomerHandle] = useState("");
  const [orderSource, setOrderSource] = useState<OrderSource>("walk_in");
  const [manualItemName, setManualItemName] = useState("");
  const [manualItemPrice, setManualItemPrice] = useState("");
  const [manualItemExtraCost, setManualItemExtraCost] = useState("0");
  const [manualItemQuantity, setManualItemQuantity] = useState("1");
  const [manualItemNeedsPrinting, setManualItemNeedsPrinting] = useState(false);
  const [discountInput, setDiscountInput] = useState("0");
  const [paymentMode, setPaymentMode] = useState<"full" | "deposit" | "custom">("full");
  const [customPaidAmount, setCustomPaidAmount] = useState("");
  const [documentType, setDocumentType] = useState<"QUOTATION" | "RECEIPT">("RECEIPT");
  const [quotationStatusInput, setQuotationStatusInput] = useState<QuotationStatus>("quoted");
  const [orderError, setOrderError] = useState("");
  const [orderComplete, setOrderComplete] = useState(false);
  const [orderBusy, setOrderBusy] = useState(false);
  const [receiptDate, setReceiptDate] = useState("");
  const [createdOrder, setCreatedOrder] = useState<{ id: string; code: string; receiptToken: string } | null>(null);
  const [shareStatus, setShareStatus] = useState("");
  const [inventoryMessageText, setInventoryMessageText] = useState("");
  const [productBusy, setProductBusy] = useState(false);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState({
    name: "",
    description: "",
    price: "",
    stock: "",
    image_url: "",
  });
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
  const [productEditError, setProductEditError] = useState("");
  const [productEditForm, setProductEditForm] = useState({
    name: "",
    description: "",
    price: "",
    stock: "",
    image_url: "",
  });
  const [orders, setOrders] = useState<Order[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [ordersError, setOrdersError] = useState("");
  const [printHistory, setPrintHistory] = useState<PrintRunHistoryItem[]>([]);
  const [printHistoryLoading, setPrintHistoryLoading] = useState(false);
  const [printHistoryError, setPrintHistoryError] = useState("");
  const [printHistoryQuery, setPrintHistoryQuery] = useState("");
  const [printHistoryStatus, setPrintHistoryStatus] = useState<"all" | "printing" | "completed" | "failed" | "cancelled">("all");
  const [printHistoryPeriod, setPrintHistoryPeriod] = useState<"all" | "today" | "30d">("30d");
  const [selectedPrintRunId, setSelectedPrintRunId] = useState<string | null>(null);
  const [printHistoryBusyId, setPrintHistoryBusyId] = useState<string | null>(null);
  const [selectedHistoryIds, setSelectedHistoryIds] = useState<Record<string, boolean>>({});
  const [historyLinkTarget, setHistoryLinkTarget] = useState("");
  const [syncHealth, setSyncHealth] = useState<SyncHealth | null>(null);
  const [syncNow, setSyncNow] = useState(0);
  const [clockLabel, setClockLabel] = useState("");
  const [signOutBusy, setSignOutBusy] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [archivingOrder, setArchivingOrder] = useState<Order | null>(null);
  const [deletingOrder, setDeletingOrder] = useState<Order | null>(null);
  const [orderEditForm, setOrderEditForm] = useState({
    customerName: "",
    customerPhone: "",
    customerHandle: "",
    customerAddress: "",
    orderSource: "walk_in" as OrderSource,
    discount: "0",
    paidAmount: "0",
    actualCost: "0",
  });
  const [orderEditBusy, setOrderEditBusy] = useState(false);
  const [orderEditError, setOrderEditError] = useState("");
  const [paymentDraft, setPaymentDraft] = useState<{
    orderId: string;
    orderCode: string;
    remaining: number;
    amount: string;
    note: string;
    recordedAt: string;
  } | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const printHistoryRequestId = useRef(0);

  function toggleSidebar() {
    setSidebarCollapsed((collapsed) => {
      window.localStorage.setItem("yein-pos-sidebar-collapsed", String(!collapsed));
      return !collapsed;
    });
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const stored = window.localStorage.getItem("yein-pos-sidebar-collapsed");
      setSidebarCollapsed(stored === null ? window.innerWidth < 1280 : stored === "true");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const updateClock = () => {
      setClockLabel(
        new Intl.DateTimeFormat("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
          timeZone: "Asia/Yangon",
        }).format(new Date()),
      );
    };
    updateClock();
    const interval = window.setInterval(updateClock, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setSidebarCollapsed((collapsed) => {
          window.localStorage.setItem("yein-pos-sidebar-collapsed", String(!collapsed));
          return !collapsed;
        });
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  useEffect(() => {
    if (cart.length === 0) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [cart.length]);

  const refreshOrderBoard = useCallback(async () => {
    if (!supabase) {
      setOrdersError("Supabase is not configured.");
      setOrdersLoading(false);
      return;
    }
    setOrdersLoading(true);
    try {
      const { data, error } = await supabase
        .from("orders")
        .select(
          "id,order_number,order_code,customer_name,customer_phone,customer_address,customer_handle,order_source,payment_method,status,payment_status,document_type,quotation_status,quotation_deposit,subtotal,discount_amount,total,paid_amount,balance_due,extra_cost,actual_cost,net_profit,created_at,payment_slip_url,order_items(name,quantity,product_id,unit_price,needs_3d_printing),order_payments(id,amount,payment_type,note,recorded_at)",
        )
        .is("pos_archived_at", null)
        .in("status", ["pending", "printing", "packed", "shipped", "completed"])
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) {
        setOrdersError(getOrderWorkflowError(error, "Unable to load orders."));
      } else {
        setOrders(parseOrders(data));
        setOrdersError("");
      }
    } catch (error) {
      setOrdersError(error instanceof Error ? error.message : "Unable to load orders.");
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const refreshPrintHistory = useCallback(async () => {
    const requestId = ++printHistoryRequestId.current;
    setPrintHistoryLoading(true);
    setPrintHistoryError("");
    try {
      const params = new URLSearchParams({
        q: printHistoryQuery.trim(),
        status: printHistoryStatus,
        period: printHistoryPeriod,
        limit: "80",
      });
      const response = await fetch(`/api/admin/print-runs?${params.toString()}`, { cache: "no-store" });
      const result = await readApiResponse(response);
      if (requestId !== printHistoryRequestId.current) return;
      const payload = result as { runs?: unknown };
      const runs = Array.isArray(payload.runs) ? (payload.runs as PrintRunHistoryItem[]) : [];
      setPrintHistory(runs);
      setSelectedHistoryIds((current) =>
        Object.fromEntries(runs.filter((r) => current[r.id]).map((r) => [r.id, true])),
      );
      setSelectedPrintRunId((current) =>
        current && runs.some((r) => r.id === current) ? current : (runs[0]?.id ?? null),
      );
    } catch (error) {
      if (requestId === printHistoryRequestId.current) {
        setPrintHistoryError(error instanceof Error ? error.message : "Unable to load print history.");
      }
    } finally {
      if (requestId === printHistoryRequestId.current) setPrintHistoryLoading(false);
    }
  }, [printHistoryPeriod, printHistoryQuery, printHistoryStatus]);

  const refreshStudioSync = useCallback(async () => {
    if (!supabase) return;
    try {
      const { data, error } = await supabase
        .from("sync_health")
        .select("last_synced_at, printer_online, last_archive_time")
        .eq("source", "bambuddy")
        .maybeSingle();
      if (!error) setSyncHealth(data);
    } catch {
      // keep last known snapshot
    }
    setSyncNow(Date.now());
  }, []);

  useEffect(() => {
    void Promise.resolve().then(refreshOrderBoard);
    const client = supabase;
    if (!client) return;

    const channel = client
      .channel("pos-order-board-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => {
        void refreshOrderBoard();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "print_runs" }, () => {
        void refreshOrderBoard();
        void refreshStudioSync();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "sync_health" }, () => {
        void refreshStudioSync();
      })
      .subscribe();

    void Promise.resolve().then(refreshStudioSync);
    return () => {
      void client.removeChannel(channel);
    };
  }, [refreshOrderBoard, refreshStudioSync]);

  useEffect(() => {
    if (activeView !== "history") return;
    const timer = window.setTimeout(() => {
      void refreshPrintHistory();
    }, 200);
    return () => window.clearTimeout(timer);
  }, [activeView, refreshPrintHistory]);

  useEffect(() => {
    const client = supabase;
    if (!client) return;
    const channel = client
      .channel("pos-new-store-orders")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "orders" }, (payload) => {
        const newOrder = payload.new;
        if (newOrder.payment_method !== "bank_transfer") return;
        const name =
          typeof newOrder.customer_name === "string" && newOrder.customer_name.trim()
            ? newOrder.customer_name.trim()
            : "a customer";
        toast(`New store order from ${name}`, "success");
        playOrderNotificationChime();
      })
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [toast]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadSpools() {
      try {
        const response = await fetch(MATERIALS_API_URL, { signal: controller.signal });
        const result = (await response.json()) as { ok?: boolean; materials?: unknown; error?: string };
        if (!response.ok || result.ok !== true || !Array.isArray(result.materials) || !result.materials.every(isMaterial) || result.materials.length === 0) {
          throw new Error(result.error || "No filament materials available.");
        }
        if (controller.signal.aborted) return;
        setSpools(result.materials);
        setSelectedSpoolId(result.materials[0].id);
        setInventoryState("live");
        setInventoryMessage("Live filament materials from Bambuddy.");
      } catch (error) {
        if (controller.signal.aborted) return;
        const reason = error instanceof Error ? error.message : "Unknown error";
        setSpools(MOCK_MATERIALS);
        setSelectedSpoolId(MOCK_MATERIALS[0].id);
        setInventoryState("fallback");
        setInventoryMessage(`Fallback data: ${reason}`);
      }
    }
    void loadSpools();
    return () => controller.abort();
  }, []);

  useEffect(() => {
    let active = true;
    async function loadProducts() {
      setProductsLoading(true);
      setProductsError("");
      try {
        const response = await fetch("/api/admin/products", { cache: "no-store" });
        const result = (await readApiResponse(response)) as { products?: unknown };
        if (!Array.isArray(result.products) || !result.products.every(isProduct)) {
          throw new Error("Unexpected product response.");
        }
        if (active) setProducts(result.products);
      } catch (error) {
        if (active) setProductsError(error instanceof Error ? error.message : "Unable to load products.");
      } finally {
        if (active) setProductsLoading(false);
      }
    }
    void loadProducts();
    return () => { active = false; };
  }, []);

  // Pricing calculation via centralized helper
  const selectedSpool = spools.find((s) => s.id === selectedSpoolId);
  const costPerGram = selectedSpool && selectedSpool.weightGrams > 0 ? selectedSpool.priceMMK / selectedSpool.weightGrams : 0;
  const pricing = calculatePrintPrice({
    weightGrams: Number(weight) || 0,
    purgeGrams: Number(purgeGrams) || 0,
    costPerGram,
    hours: Number(hours) || 0,
    minutes: Number(minutes) || 0,
    extraCost: Number(extraCostInput) || 0,
  });

  const cartTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const discount = Number.isFinite(Number(discountInput)) ? Math.max(0, Number(discountInput)) : 0;
  const appliedDiscount = Math.min(discount, cartTotal);
  const netTotal = cartTotal - appliedDiscount;
  const customPaidValue = customPaidAmount.trim() === "" ? 0 : Number(customPaidAmount);
  const paidAmount =
    paymentMode === "full"
      ? netTotal
      : paymentMode === "deposit"
        ? netTotal * 0.5
        : Number.isFinite(customPaidValue)
          ? customPaidValue
          : 0;
  const balanceDue = Math.max(0, netTotal - paidAmount);
  const isQuotation = documentType === "QUOTATION";
  const requestedAmountLabel = !isQuotation
    ? "Paid"
    : netTotal > 0 && paidAmount >= netTotal
      ? "Due Now"
      : "Deposit Req";
  const remainingAmountLabel = isQuotation && paidAmount > 0 ? "After Dep" : "Balance";

  function addCustomPrint(fileName: string) {
    setCart((current) => [
      ...current,
      {
        id: `custom-${Date.now()}-${current.length}`,
        name: fileName,
        price: pricing.finalPrice,
        quantity: 1,
        kind: "custom",
        extraCost: Math.max(0, Number(extraCostInput) || 0),
        purgeGrams: Math.max(0, Number(purgeGrams) || 0),
        needs3DPrinting: true,
        productionCost: pricing.productionCost,
      },
    ]);
    setOrderComplete(false);
    setCreatedOrder(null);
    setOrderError("");
    toast(`Added "${fileName}" to ticket`, "success");
  }

  function addManualItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const price = Number(manualItemPrice);
    const extraCostValue = Number(manualItemExtraCost);
    const quantity = Number(manualItemQuantity);
    if (
      !manualItemName.trim() ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(extraCostValue) ||
      extraCostValue < 0 ||
      !Number.isInteger(quantity) ||
      quantity < 1
    ) {
      setOrderError("Enter a valid item name, price, extra cost, and quantity.");
      return;
    }
    setCart((current) => [
      ...current,
      {
        id: `manual-${Date.now()}-${current.length}`,
        name: manualItemName.trim(),
        price,
        quantity,
        kind: "manual",
        extraCost: extraCostValue,
        needs3DPrinting: manualItemNeedsPrinting,
      },
    ]);
    toast(`Added "${manualItemName.trim()}" to ticket`, "success");
    setManualItemName("");
    setManualItemPrice("");
    setManualItemExtraCost("0");
    setManualItemQuantity("1");
    setManualItemNeedsPrinting(false);
    setOrderComplete(false);
    setCreatedOrder(null);
    setOrderError("");
  }

  function addProduct(product: Product) {
    setCart((current) => {
      const existing = current.find((item) => item.productId === product.id);
      if ((existing?.quantity ?? 0) >= product.stock) return current;
      if (existing) {
        return current.map((item) =>
          item.productId === product.id ? { ...item, quantity: item.quantity + 1 } : item,
        );
      }
      return [
        ...current,
        {
          id: `product-${product.id}`,
          productId: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
          kind: "product",
          image_url: product.image_url,
          needs3DPrinting: false,
        },
      ];
    });
    setOrderComplete(false);
    setCreatedOrder(null);
    setOrderError("");
    toast(`Added ${product.name}`, "success");
  }

  function updateQuantity(line: CartLine, quantity: number) {
    setCart((current) => {
      if (quantity < 1) return current.filter((item) => item.id !== line.id);
      if (line.productId) {
        const product = products.find((item) => item.id === line.productId);
        if (!product || quantity > product.stock) return current;
      }
      return current.map((item) => (item.id === line.id ? { ...item, quantity } : item));
    });
    setOrderComplete(false);
    setCreatedOrder(null);
    setOrderError("");
  }

  async function handleCreateProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProductBusy(true);
    setInventoryMessageText("");
    try {
      const response = await fetch("/api/admin/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...productForm,
          price: Number(productForm.price),
          stock: Number(productForm.stock),
        }),
      });
      const result = (await readApiResponse(response)) as { product?: unknown };
      if (!isProduct(result.product)) throw new Error("Unexpected product response.");
      const addedProduct = result.product;
      setProducts((current) => [...current, addedProduct].sort((a, b) => a.name.localeCompare(b.name)));
      setProductForm({ name: "", description: "", price: "", stock: "", image_url: "" });
      toast("Product published", "success");
    } catch (error) {
      setInventoryMessageText(error instanceof Error ? error.message : "Unable to add product.");
    } finally {
      setProductBusy(false);
    }
  }

  async function changeStock(product: Product, stock: number) {
    setBusyProductId(product.id);
    try {
      const response = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: product.id, stock }),
      });
      const result = (await readApiResponse(response)) as { product?: unknown };
      if (!isProduct(result.product)) throw new Error("Unexpected response.");
      const updatedProduct = result.product;
      setProducts((current) => current.map((item) => (item.id === product.id ? updatedProduct : item)));
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to update stock.", "error");
    } finally {
      setBusyProductId(null);
    }
  }

  function openProductEdit(product: Product) {
    setProductEditError("");
    setEditingProduct(product);
    setProductEditForm({
      name: product.name,
      description: product.description ?? "",
      price: String(product.price),
      stock: String(product.stock),
      image_url: product.image_url ?? "",
    });
  }

  async function saveProductEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingProduct) return;
    setBusyProductId(editingProduct.id);
    try {
      const response = await fetch("/api/admin/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingProduct.id,
          ...productEditForm,
          price: Number(productEditForm.price),
          stock: Number(productEditForm.stock),
        }),
      });
      const result = (await readApiResponse(response)) as { product?: unknown };
      if (!isProduct(result.product)) throw new Error("Unexpected response.");
      const updatedProduct = result.product;
      setProducts((current) =>
        current
          .map((item) => (item.id === updatedProduct.id ? updatedProduct : item))
          .sort((a, b) => a.name.localeCompare(b.name)),
      );
      setEditingProduct(null);
      toast("Product updated", "success");
    } catch (error) {
      setProductEditError(error instanceof Error ? error.message : "Unable to update product.");
    } finally {
      setBusyProductId(null);
    }
  }

  async function confirmDeleteProduct() {
    if (!deletingProduct) return;
    setBusyProductId(deletingProduct.id);
    try {
      const response = await fetch("/api/admin/products", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: deletingProduct.id }),
      });
      await readApiResponse(response);
      setProducts((current) => current.filter((item) => item.id !== deletingProduct.id));
      setCart((current) => current.filter((item) => item.productId !== deletingProduct.id));
      toast(`Deleted "${deletingProduct.name}"`, "success");
      setDeletingProduct(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to delete product.", "error");
    } finally {
      setBusyProductId(null);
    }
  }

  async function completeOrder() {
    if (!cart.length || !customerName.trim()) {
      setOrderError("Add at least one item and enter the customer name.");
      return;
    }
    if (paymentMode === "custom" && (!Number.isFinite(customPaidValue) || customPaidValue < 0 || customPaidValue > netTotal)) {
      setOrderError("Custom paid amount must be between zero and the order total.");
      return;
    }
    if (!supabase) {
      setOrderError("Supabase is not configured.");
      return;
    }
    setOrderBusy(true);
    setOrderError("");
    try {
      const productionCost = cart.reduce(
        (total, item) => total + (item.kind === "custom" ? (item.productionCost ?? 0) * item.quantity : 0),
        0,
      );
      const extraCostTotal = cart.reduce((total, item) => total + (item.extraCost ?? 0) * item.quantity, 0);
      const itemsPayload = cart.map((item) => ({
        product_id: item.productId ?? null,
        name: item.name,
        quantity: item.quantity,
        unit_price: item.price,
        needs_3d_printing: item.needs3DPrinting === true,
      }));
      const baseOrderPayload = {
        p_customer_name: customerName.trim(),
        p_customer_phone: customerPhone.trim() || null,
        p_subtotal: cartTotal,
        p_discount: appliedDiscount,
        p_paid_amount: paidAmount,
        p_extra_cost: extraCostTotal,
        p_production_cost: productionCost,
        p_order_source: orderSource,
        p_customer_address: customerAddress.trim() || null,
        p_customer_handle: customerHandle.trim() || null,
        p_document_type: documentType === "QUOTATION" ? "quotation" : "receipt",
        p_items: itemsPayload,
      };
      const isMissingOrderRpc = (error: { message?: string } | null) =>
        Boolean(error && /could not find the function|schema cache|does not exist/i.test(error.message ?? ""));
      let { data, error } = await supabase.rpc("create_pos_order", {
        ...baseOrderPayload,
        p_quotation_status: documentType === "QUOTATION" ? quotationStatusInput : null,
      });
      if (isMissingOrderRpc(error)) {
        if (documentType === "QUOTATION") {
          throw new Error("Apply the quotation lifecycle migration in Supabase first.");
        }
        ({ data, error } = await supabase.rpc("create_pos_order", baseOrderPayload));
      }
      if (error) throw error;
      if (
        typeof data !== "object" ||
        data === null ||
        !("id" in data) ||
        typeof data.id !== "string" ||
        !("order_code" in data) ||
        typeof data.order_code !== "string"
      ) {
        throw new Error("Invalid order record returned from Supabase.");
      }

      const quotationRestoresStock =
        documentType === "QUOTATION" && "quotation_deposit" in data;
      if (!quotationRestoresStock) {
        const readyMadeItems = cart
          .filter((item): item is CartLine & { productId: string } => Boolean(item.productId))
          .map((item) => ({ id: item.productId, quantity: item.quantity }));
        setProducts((current) =>
          current.map((product) => {
            const purchased = readyMadeItems
              .filter((item) => item.id === product.id)
              .reduce((total, item) => total + item.quantity, 0);
            return purchased ? { ...product, stock: product.stock - purchased } : product;
          }),
        );
      }

      setReceiptDate(new Date().toISOString());
      let resolvedToken =
        "receipt_token" in data && typeof data.receipt_token === "string" ? data.receipt_token : "";
      if (!resolvedToken) {
        const { data: tokenData } = await supabase.rpc("get_pos_receipt_token", { p_order_id: data.id });
        if (typeof tokenData === "string") resolvedToken = tokenData;
      }
      setCreatedOrder({ id: data.id, code: data.order_code, receiptToken: resolvedToken });
      setOrderComplete(true);
      toast(`${documentType === "QUOTATION" ? "Quotation" : "Order"} ${data.order_code} saved`, "success");
      notifyGoogleSheetsSync();
      await refreshOrderBoard();
    } catch (error) {
      setOrderError(getOrderWorkflowError(error, "Unable to save this order."));
    } finally {
      setOrderBusy(false);
    }
  }

  function startNewOrder() {
    setCart([]);
    setCustomerName("");
    setCustomerPhone("");
    setCustomerAddress("");
    setCustomerHandle("");
    setOrderSource("walk_in");
    setDiscountInput("0");
    setPaymentMode("full");
    setCustomPaidAmount("");
    setDocumentType("RECEIPT");
    setQuotationStatusInput("quoted");
    setOrderError("");
    setOrderComplete(false);
    setReceiptDate("");
    setCreatedOrder(null);
    setShareStatus("");
  }

  async function setOrderStatus(orderId: string, status: OrderRawStatus) {
    if (!supabase) return false;
    try {
      const { error } = await supabase.rpc("set_order_status_admin", {
        p_order_id: orderId,
        p_status: status,
      });
      if (error) {
        toast(getOrderWorkflowError(error, "Unable to update status."), "error");
        return false;
      }
      await refreshOrderBoard();
      return true;
    } catch (error) {
      toast(getOrderWorkflowError(error, "Unable to update status."), "error");
      return false;
    }
  }

  async function advanceOrderStatus(orderId: string) {
    const order = orders.find((item) => item.id === orderId);
    if (!order) return;
    const needsPrinting = order.items.some((item) => item.needs3DPrinting);
    const nextStatus: OrderRawStatus | null =
      order.paymentMethod === "bank_transfer"
        ? order.rawStatus === "pending" || order.rawStatus === "printing"
          ? "packed"
          : order.rawStatus === "packed"
            ? "shipped"
            : order.rawStatus === "shipped"
              ? "completed"
              : null
        : order.rawStatus === "pending"
          ? needsPrinting
            ? "printing"
            : "completed"
          : order.rawStatus === "printing"
            ? "completed"
            : null;
    if (nextStatus) await setOrderStatus(orderId, nextStatus);
  }

  async function authenticateAdminRequest() {
    if (!supabase) throw new Error("Supabase is not configured.");
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) throw error;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
    return headers;
  }

  async function verifyOnlinePayment(order: Order) {
    const productItems = order.items.flatMap((item) =>
      item.productId ? [{ id: item.productId, quantity: item.quantity }] : [],
    );
    if (productItems.length === 0) throw new Error("No stock items to verify.");
    const headers = await authenticateAdminRequest();
    const response = await fetch("/api/admin/products/complete", {
      method: "POST",
      credentials: "include",
      headers,
      body: JSON.stringify({ orderId: order.id, items: productItems }),
    });
    const result = (await response.json().catch(() => ({}))) as { error?: string };
    if (!response.ok) throw new Error(result.error || "Unable to verify payment.");
    toast(`Verified ${order.orderCode}`, "success");
    notifyGoogleSheetsSync();
    await refreshOrderBoard();
  }

  async function rejectOnlinePayment(order: Order) {
    if (!supabase) throw new Error("Supabase is not configured.");
    let { error } = await supabase.rpc("reject_store_order_payment", { p_order_id: order.id });
    if (error && /could not find|schema cache/i.test(error.message)) {
      ({ error } = await supabase
        .from("orders")
        .update({ payment_status: "rejected" })
        .eq("id", order.id)
        .eq("payment_status", "pending"));
    }
    if (error) throw new Error(error.message);
    toast(`Rejected payment for ${order.orderCode}`, "info");
    notifyGoogleSheetsSync();
    await refreshOrderBoard();
  }

  async function openPaymentSlip(order: Order) {
    if (!order.paymentSlipUrl) return;
    const headers = await authenticateAdminRequest();
    const response = await fetch("/api/admin/payment-slips", {
      method: "POST",
      credentials: "include",
      headers,
      cache: "no-store",
      body: JSON.stringify({ path: order.paymentSlipUrl }),
    });
    const result = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!response.ok || typeof result.url !== "string") {
      throw new Error(result.error || "Unable to open slip.");
    }
    window.open(result.url, "_blank", "noopener,noreferrer");
  }

  async function confirmArchiveOrder() {
    if (!archivingOrder || !supabase) return;
    try {
      const { error } = await supabase.rpc("archive_pos_order", { p_order_id: archivingOrder.id });
      if (error) {
        toast(error.message, "error");
        return;
      }
      toast(`Archived ${archivingOrder.orderCode}`, "success");
      setArchivingOrder(null);
      await refreshOrderBoard();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to archive order.", "error");
    }
  }

  async function setQuotationStatus(orderId: string, status: QuotationStatus) {
    if (!supabase) return;
    try {
      let { error } = await supabase.rpc("set_pos_order_quotation_status", {
        p_order_id: orderId,
        p_quotation_status: status,
      });
      if (error && /set_pos_order_quotation_status|schema cache|could not find/i.test(error.message)) {
        const fallback = await supabase
          .from("orders")
          .update({ document_type: "quotation", quotation_status: status })
          .eq("id", orderId);
        error = fallback.error;
      }
      if (error) {
        toast(error.message, "error");
        return;
      }
      notifyGoogleSheetsSync();
      await refreshOrderBoard();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to update quotation.", "error");
    }
  }

  function collectOrderBalance(orderId: string) {
    const order = orders.find((entry) => entry.id === orderId);
    if (!order) return;
    setPaymentError("");
    const suggestedAmount =
      order.documentType === "quotation" && order.paidAmount === 0 && order.quotationDeposit > 0
        ? Math.min(order.quotationDeposit, order.balanceDue)
        : order.balanceDue;
    setPaymentDraft({
      orderId,
      orderCode: order.orderCode,
      remaining: order.balanceDue,
      amount: String(suggestedAmount),
      note: order.documentType === "quotation" && order.paidAmount === 0 && order.quotationDeposit > 0
        ? "Deposit received"
        : "",
      recordedAt: toDateTimeLocalValue(new Date()),
    });
  }

  async function submitOrderPayment() {
    if (!paymentDraft || !supabase) return;
    const amount = Number(paymentDraft.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > paymentDraft.remaining) {
      setPaymentError(`Enter an amount between 1 and ${formatMMK(paymentDraft.remaining)}.`);
      return;
    }
    const recordedAt = paymentDraft.recordedAt ? new Date(paymentDraft.recordedAt) : null;
    setPaymentBusy(true);
    setPaymentError("");
    try {
      let { error } = await supabase.rpc("record_order_payment", {
        p_order_id: paymentDraft.orderId,
        p_additional_payment: amount,
        p_note: paymentDraft.note.trim() || null,
        ...(recordedAt && !Number.isNaN(recordedAt.getTime())
          ? { p_recorded_at: recordedAt.toISOString() }
          : {}),
      });
      if (error && /record_order_payment|schema cache|could not find/i.test(error.message)) {
        const fallback = await supabase.rpc("record_order_payment", {
          p_order_id: paymentDraft.orderId,
          p_additional_payment: amount,
        });
        error = fallback.error;
      }
      if (error) throw error;
      toast(`Recorded ${formatMMK(amount)} for ${paymentDraft.orderCode}`, "success");
      notifyGoogleSheetsSync();
      setPaymentDraft(null);
      await refreshOrderBoard();
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : "Unable to record payment.");
    } finally {
      setPaymentBusy(false);
    }
  }

  function openOrderEdit(order: Order) {
    setEditingOrder(order);
    setOrderEditError("");
    setOrderEditForm({
      customerName: order.customer,
      customerPhone: order.customerPhone,
      customerHandle: order.customerHandle,
      customerAddress: order.customerAddress,
      orderSource: order.source,
      discount: String(order.discountAmount),
      paidAmount: String(order.paidAmount),
      actualCost: String(order.actualCost),
    });
  }

  async function saveOrderEdit() {
    if (!editingOrder || !supabase) return;
    const discount = Number(orderEditForm.discount);
    const paidAmountValue = Number(orderEditForm.paidAmount);
    const actualCost = Number(orderEditForm.actualCost);
    const newTotal = editingOrder.subtotal - (Number.isFinite(discount) ? discount : -1);
    if (!orderEditForm.customerName.trim() || !Number.isFinite(discount) || discount < 0 || discount > editingOrder.subtotal) {
      setOrderEditError("Check customer name and discount.");
      return;
    }
    if (!Number.isFinite(paidAmountValue) || paidAmountValue < 0 || paidAmountValue > newTotal || !Number.isFinite(actualCost) || actualCost < 0) {
      setOrderEditError("Check paid amount and actual cost.");
      return;
    }
    setOrderEditBusy(true);
    setOrderEditError("");
    try {
      const { error } = await supabase.rpc("update_pos_order_details", {
        p_order_id: editingOrder.id,
        p_customer_name: orderEditForm.customerName.trim(),
        p_customer_phone: orderEditForm.customerPhone.trim() || null,
        p_customer_address: orderEditForm.customerAddress.trim() || null,
        p_customer_handle: orderEditForm.customerHandle.trim() || null,
        p_order_source: orderEditForm.orderSource,
        p_discount: discount,
        p_paid_amount: paidAmountValue,
        p_actual_cost: actualCost,
      });
      if (error) throw error;
      toast(`Updated ${editingOrder.orderCode}`, "success");
      notifyGoogleSheetsSync();
      setEditingOrder(null);
      await refreshOrderBoard();
    } catch (error) {
      setOrderEditError(error instanceof Error ? error.message : "Unable to update order.");
    } finally {
      setOrderEditBusy(false);
    }
  }

  async function confirmDeleteOrder() {
    if (!deletingOrder || !supabase) return;
    try {
      const { error } = await supabase.rpc("delete_pos_order", { p_order_id: deletingOrder.id });
      if (error) throw error;
      toast(`Deleted ${deletingOrder.orderCode}`, "success");
      notifyGoogleSheetsSync();
      setDeletingOrder(null);
      await Promise.all([refreshOrderBoard(), refreshStudioSync()]);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to delete order.", "error");
    }
  }

  async function togglePrintRunPnl(run: PrintRunHistoryItem, exclude: boolean) {
    setPrintHistoryBusyId(run.id);
    try {
      const response = await fetch("/api/admin/print-runs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: run.id, exclude_from_pnl: exclude }),
      });
      await readApiResponse(response);
      setPrintHistory((current) =>
        current.map((item) => (item.id === run.id ? { ...item, exclude_from_pnl: exclude } : item)),
      );
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to update print run.", "error");
    } finally {
      setPrintHistoryBusyId(null);
    }
  }

  async function linkHistoryPrintRun(run: PrintRunHistoryItem) {
    if (!historyLinkTarget) return;
    setPrintHistoryBusyId(run.id);
    try {
      const response = await fetch("/api/admin/print-runs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: run.id, order_id: historyLinkTarget }),
      });
      await readApiResponse(response);
      toast(`Linked ${run.filename}`, "success");
      setHistoryLinkTarget("");
      await Promise.all([refreshPrintHistory(), refreshOrderBoard(), refreshStudioSync()]);
    } catch (error) {
      toast(getOrderWorkflowError(error, "Unable to link print run."), "error");
    } finally {
      setPrintHistoryBusyId(null);
    }
  }

  async function bulkSetPrintRunPnl(exclude: boolean) {
    const ids = printHistory.filter((run) => selectedHistoryIds[run.id]).map((run) => run.id);
    if (ids.length === 0) return;
    for (const id of ids) {
      setPrintHistoryBusyId(id);
      try {
        const response = await fetch("/api/admin/print-runs", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id, exclude_from_pnl: exclude }),
        });
        await readApiResponse(response);
        setPrintHistory((current) =>
          current.map((item) => (item.id === id ? { ...item, exclude_from_pnl: exclude } : item)),
        );
      } catch (error) {
        toast(error instanceof Error ? error.message : "Bulk update failed.", "error");
        break;
      } finally {
        setPrintHistoryBusyId(null);
      }
    }
    setSelectedHistoryIds({});
    toast(`${exclude ? "Excluded" : "Included"} ${ids.length} runs in P&L`, "success");
  }

  async function copyVoucherLink() {
    if (!createdOrder) return;
    try {
      await navigator.clipboard.writeText(
        `${window.location.origin}/receipt/${createdOrder.id}${createdOrder.receiptToken ? `?token=${encodeURIComponent(createdOrder.receiptToken)}` : ""}`,
      );
      setShareStatus("Link copied.");
      toast("Voucher link copied", "success");
    } catch {
      setShareStatus("Copy failed.");
    }
  }

  async function copyCustomerMessage() {
    if (!createdOrder) return;
    const url = `${window.location.origin}/receipt/${createdOrder.id}${createdOrder.receiptToken ? `?token=${encodeURIComponent(createdOrder.receiptToken)}` : ""}`;
    const paymentText = isQuotation
      ? `Total: ${formatMMK(netTotal)} / Deposit requested: ${formatMMK(paidAmount)}`
      : `Total: ${formatMMK(netTotal)} / Paid: ${formatMMK(paidAmount)}`;
    const message = [
      `Hello ${customerName.trim() || "Customer"},`,
      `Your Yein Studio ${isQuotation ? "quotation" : "order"} ${createdOrder.code} is ready.`,
      paymentText,
      `E-Voucher: ${url}`,
      "Thank you for supporting Yein Studio.",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(message);
      setShareStatus("Message copied.");
      toast("Customer message copied", "success");
    } catch {
      setShareStatus("Copy failed.");
    }
  }

  async function handleSignOut() {
    if (!supabase) return;
    setSignOutBusy(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      router.replace("/");
      router.refresh();
    } catch (error) {
      toast(error instanceof Error ? error.message : "Unable to sign out.", "error");
    } finally {
      setSignOutBusy(false);
    }
  }

  const activeViewTitle = POS_VIEWS.find((v) => v.id === activeView)?.label ?? "New Sale";
  const activeQueueCount = orders.filter((o) => o.status !== "Completed").length;
  const voucherDate = receiptDate ? getYangonDate(new Date(receiptDate)) : getYangonDate(new Date());
  const voucherNumber = createdOrder?.code ?? getQuotationNumber(receiptDate ? new Date(receiptDate) : new Date());
  const voucherItems: StudioVoucherItem[] = cart.map((item) => ({
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.price,
    category: item.kind === "custom" ? "Custom 3D Print" : item.kind === "product" ? "Ready-made" : "Manual",
  }));
  const voucherPaymentStatus =
    paidAmount >= netTotal ? "verified" : paidAmount > 0 ? "deposit_paid" : "pending";

  // Sync badge telemetry
  const syncAgeMs = syncHealth ? syncNow - new Date(syncHealth.last_synced_at).getTime() : null;
  const syncStale = syncAgeMs === null ? true : syncAgeMs > SYNC_STALE_MS;
  const syncOnline = Boolean(syncHealth?.printer_online) && !syncStale;
  const syncLabel = !syncHealth ? "No sync" : syncStale ? "Stale" : syncOnline ? "Online" : "Offline";
  const syncTone = syncOnline
    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
    : syncStale
      ? "border-amber-500/35 bg-amber-500/10 text-amber-200"
      : "border-line-strong bg-surface-muted text-ink-soft";
  const syncDot = syncOnline ? "bg-emerald-400" : syncStale ? "bg-amber-400" : "bg-ink-faint";

  const labelClass = "font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-soft";
  const inputClass =
    "mt-1 h-9 w-full rounded-lg border border-line-strong bg-paper px-2.5 text-xs text-ink outline-none focus:border-brass";

  return (
    <main className="pos-workspace min-h-screen min-w-0 overflow-x-hidden bg-paper text-ink print:bg-white print:p-0">
      <div className="studio-pos-content min-w-0 overflow-x-hidden">
        <div className="min-h-screen min-w-0 overflow-x-hidden lg:flex print:hidden">
          {/* Desktop Sidebar */}
          <aside
            className={`hidden shrink-0 flex-col border-r border-line bg-night text-cream transition-[width] duration-200 lg:fixed lg:inset-y-0 lg:left-0 lg:z-40 lg:flex lg:h-dvh ${
              sidebarCollapsed ? "lg:w-[68px]" : "lg:w-56"
            }`}
          >
            <div className={`flex h-14 items-center border-b border-line ${sidebarCollapsed ? "justify-center px-2" : "justify-between px-4"}`}>
              <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label="Yein Store home">
                <BrandLogo className="size-8 shrink-0 rounded-md" />
                {!sidebarCollapsed ? (
                  <div className="min-w-0">
                    <span className="block font-display text-xs font-bold tracking-[0.12em] text-cream">
                      YEIN POS
                    </span>
                    <span className="block font-mono text-[9px] uppercase tracking-[0.12em] text-ink-faint">
                      Terminal
                    </span>
                  </div>
                ) : null}
              </Link>
              {!sidebarCollapsed ? (
                <button
                  type="button"
                  onClick={toggleSidebar}
                  aria-label="Collapse sidebar"
                  className="grid size-7 place-items-center rounded-md border border-line bg-surface text-ink-soft hover:border-line-strong hover:text-ink"
                >
                  <PanelLeftClose size={14} />
                </button>
              ) : null}
            </div>

            {sidebarCollapsed ? (
              <div className="flex justify-center border-b border-line py-2">
                <button
                  type="button"
                  onClick={toggleSidebar}
                  aria-label="Expand sidebar"
                  className="grid size-8 place-items-center rounded-md border border-line bg-surface text-ink-soft hover:border-brass hover:text-ink"
                >
                  <PanelLeftOpen size={14} />
                </button>
              </div>
            ) : null}

            <nav aria-label="POS views" className={`flex-1 space-y-1 overflow-y-auto py-3 ${sidebarCollapsed ? "px-2" : "px-2.5"}`}>
              {POS_VIEWS.map((view) => {
                const Icon = view.icon;
                const active = activeView === view.id;
                const badge =
                  view.id === "register"
                    ? cart.reduce((n, item) => n + item.quantity, 0)
                    : view.id === "orders"
                      ? activeQueueCount
                      : view.id === "inventory"
                        ? products.length
                        : 0;
                return (
                  <button
                    key={view.id}
                    type="button"
                    onClick={() => setActiveView(view.id)}
                    aria-current={active ? "page" : undefined}
                    title={sidebarCollapsed ? view.label : undefined}
                    className={`relative flex h-10 w-full items-center gap-2.5 rounded-md border text-left text-xs font-semibold transition ${
                      sidebarCollapsed ? "justify-center px-0" : "px-3"
                    } ${
                      active
                        ? "border-brass/40 bg-brass-soft text-brass-strong before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:bg-brass"
                        : "border-transparent text-ink-soft hover:bg-surface hover:text-ink"
                    }`}
                  >
                    <Icon size={16} className="shrink-0" />
                    {!sidebarCollapsed ? <span className="flex-1 truncate">{view.label}</span> : null}
                    {badge > 0 ? (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold tabular-nums ${
                          sidebarCollapsed
                            ? "absolute right-1 top-1 min-w-3.5 bg-brass px-1 py-0 text-center text-night"
                            : "bg-brass text-night"
                        }`}
                      >
                        {badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>

            <div className="space-y-1 border-t border-line p-2.5">
              <Link
                href="/"
                title={sidebarCollapsed ? "Storefront" : undefined}
                className={`flex h-9 items-center gap-2.5 rounded-lg font-mono text-[11px] font-medium text-ink-soft hover:bg-surface hover:text-ink ${
                  sidebarCollapsed ? "justify-center px-0" : "px-3"
                }`}
              >
                <Store size={15} />
                {!sidebarCollapsed ? <span>Storefront ↗</span> : null}
              </Link>
              <button
                type="button"
                title={sidebarCollapsed ? "Sign out" : undefined}
                onClick={() => void handleSignOut()}
                disabled={signOutBusy}
                className={`flex h-9 w-full items-center gap-2.5 rounded-lg font-mono text-[11px] font-medium text-ink-soft hover:bg-rose-500/10 hover:text-rose-300 disabled:opacity-50 ${
                  sidebarCollapsed ? "justify-center px-0" : "px-3"
                }`}
              >
                <LogOut size={15} />
                {!sidebarCollapsed ? <span>{signOutBusy ? "Signing out…" : "Sign out"}</span> : null}
              </button>
            </div>
          </aside>

          {/* Main Content Shell */}
          <div className={`flex min-w-0 flex-1 flex-col transition-[padding] duration-200 ${sidebarCollapsed ? "lg:pl-[68px]" : "lg:pl-56"}`}>
            <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur-md print:hidden">
              <div className="flex min-w-0 items-center gap-2.5">
                <BrandLogo className="size-7 shrink-0 rounded-md lg:hidden" />
                <div className="flex min-w-0 items-baseline gap-2">
                  <span className="hidden font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-faint sm:inline">
                    YEIN //
                  </span>
                  <h1 className="truncate font-display text-sm font-bold tracking-tight text-ink sm:text-base">
                    {activeViewTitle}
                  </h1>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <div
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 font-mono text-[10px] font-semibold uppercase tracking-[0.06em] ${syncTone}`}
                  title={
                    syncHealth
                      ? `Last sync: ${new Date(syncHealth.last_synced_at).toLocaleString()}`
                      : "No Bambuddy sync record yet."
                  }
                >
                  <span className={`size-1.5 rounded-full ${syncDot} ${syncOnline ? "animate-pulse" : ""}`} />
                  <span>{syncOnline ? "Live" : syncLabel}</span>
                  {syncHealth ? (
                    <span className="opacity-75">· {formatSyncAge(syncHealth.last_synced_at, syncNow)}</span>
                  ) : null}
                </div>
                {clockLabel ? (
                  <span className="hidden rounded-md border border-line bg-paper px-2.5 py-1.5 font-mono text-[11px] font-semibold tabular-nums text-ink-soft sm:inline-block">
                    {clockLabel}
                  </span>
                ) : null}
                <Link
                  href="/"
                  aria-label="Open storefront"
                  className="grid size-8 place-items-center rounded-md border border-line-strong bg-paper text-ink-soft hover:text-ink lg:hidden"
                >
                  <Store size={15} />
                </Link>
                <button
                  type="button"
                  aria-label="Sign out"
                  onClick={() => void handleSignOut()}
                  disabled={signOutBusy}
                  className="grid size-8 place-items-center rounded-md border border-line-strong bg-paper text-ink-soft hover:text-rose-300 lg:hidden"
                >
                  <LogOut size={15} />
                </button>
              </div>
            </header>

            <div className="min-w-0 flex-1 px-3 py-4 pb-24 sm:px-5 lg:px-6 lg:pb-6 print:p-0">
              <div className="mx-auto min-w-0 w-full max-w-[1520px]">
                {activeView === "register" ? (
                  <RegisterView
                    addTab={addTab}
                    setAddTab={setAddTab}
                    spools={spools}
                    selectedSpoolId={selectedSpoolId}
                    setSelectedSpoolId={setSelectedSpoolId}
                    inventoryState={inventoryState}
                    inventoryMessage={inventoryMessage}
                    weight={weight}
                    setWeight={setWeight}
                    purgeGrams={purgeGrams}
                    setPurgeGrams={setPurgeGrams}
                    extraCostInput={extraCostInput}
                    setExtraCostInput={setExtraCostInput}
                    hours={hours}
                    setHours={setHours}
                    minutes={minutes}
                    setMinutes={setMinutes}
                    materialCost={pricing.materialCost}
                    electricityCost={pricing.electricityCost}
                    machineWearCost={pricing.machineWearCost}
                    finalPrice={pricing.finalPrice}
                    onAddCustomPrint={addCustomPrint}
                    products={products}
                    productsLoading={productsLoading}
                    productsError={productsError}
                    productSearch={productSearch}
                    setProductSearch={setProductSearch}
                    onAddProduct={addProduct}
                    manualItemName={manualItemName}
                    setManualItemName={setManualItemName}
                    manualItemPrice={manualItemPrice}
                    setManualItemPrice={setManualItemPrice}
                    manualItemExtraCost={manualItemExtraCost}
                    setManualItemExtraCost={setManualItemExtraCost}
                    manualItemQuantity={manualItemQuantity}
                    setManualItemQuantity={setManualItemQuantity}
                    manualItemNeedsPrinting={manualItemNeedsPrinting}
                    setManualItemNeedsPrinting={setManualItemNeedsPrinting}
                    onAddManualItem={addManualItem}
                    cart={cart}
                    onClearCart={() => setCart([])}
                    onUpdateQuantity={updateQuantity}
                    customerName={customerName}
                    setCustomerName={setCustomerName}
                    customerPhone={customerPhone}
                    setCustomerPhone={setCustomerPhone}
                    customerHandle={customerHandle}
                    setCustomerHandle={setCustomerHandle}
                    customerAddress={customerAddress}
                    setCustomerAddress={setCustomerAddress}
                    orderSource={orderSource}
                    setOrderSource={setOrderSource}
                    documentType={documentType}
                    setDocumentType={setDocumentType}
                    quotationStatusInput={quotationStatusInput}
                    setQuotationStatusInput={setQuotationStatusInput}
                    discountInput={discountInput}
                    setDiscountInput={setDiscountInput}
                    paymentMode={paymentMode}
                    setPaymentMode={setPaymentMode}
                    customPaidAmount={customPaidAmount}
                    setCustomPaidAmount={setCustomPaidAmount}
                    cartTotal={cartTotal}
                    appliedDiscount={appliedDiscount}
                    netTotal={netTotal}
                    paidAmount={paidAmount}
                    balanceDue={balanceDue}
                    requestedAmountLabel={requestedAmountLabel}
                    remainingAmountLabel={remainingAmountLabel}
                    orderError={orderError}
                    orderComplete={orderComplete}
                    orderBusy={orderBusy}
                    createdOrder={createdOrder}
                    shareStatus={shareStatus}
                    onCompleteOrder={() => void completeOrder()}
                    onStartNewOrder={startNewOrder}
                    onCopyVoucherLink={() => void copyVoucherLink()}
                    onCopyCustomerMessage={() => void copyCustomerMessage()}
                    onOpenOrdersBoard={() => setActiveView("orders")}
                  />
                ) : activeView === "orders" ? (
                  <div className="space-y-4">
                    {ordersError ? (
                      <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs text-rose-200">
                        {ordersError}
                      </p>
                    ) : null}
                    <OrderBoard
                      orders={orders}
                      loading={ordersLoading}
                      onAdvanceStatus={advanceOrderStatus}
                      onSaveStatus={setOrderStatus}
                      onArchive={(id) => {
                        const found = orders.find((o) => o.id === id) ?? null;
                        setArchivingOrder(found);
                      }}
                      onCollectBalance={collectOrderBalance}
                      onSetQuotationStatus={setQuotationStatus}
                      onEdit={openOrderEdit}
                      onDelete={(order) => setDeletingOrder(order)}
                      onVerifyPayment={verifyOnlinePayment}
                      onRejectPayment={rejectOnlinePayment}
                      onOpenSlip={openPaymentSlip}
                    />
                  </div>
                ) : activeView === "inventory" ? (
                  <InventoryView
                    spools={spools}
                    inventoryState={inventoryState}
                    products={products}
                    productsLoading={productsLoading}
                    productsError={productsError}
                    productForm={productForm}
                    setProductForm={setProductForm}
                    productBusy={productBusy}
                    busyProductId={busyProductId}
                    inventoryMessageText={inventoryMessageText}
                    onCreateProduct={handleCreateProduct}
                    onChangeStock={(product, stock) => void changeStock(product, stock)}
                    onOpenEdit={openProductEdit}
                    onDeleteProduct={(product) => setDeletingProduct(product)}
                  />
                ) : activeView === "history" ? (
                  <PrintHistoryView
                    runs={printHistory}
                    loading={printHistoryLoading}
                    error={printHistoryError}
                    query={printHistoryQuery}
                    setQuery={setPrintHistoryQuery}
                    status={printHistoryStatus}
                    setStatus={setPrintHistoryStatus}
                    period={printHistoryPeriod}
                    setPeriod={setPrintHistoryPeriod}
                    selectedRunId={selectedPrintRunId}
                    setSelectedRunId={setSelectedPrintRunId}
                    selectedIds={selectedHistoryIds}
                    setSelectedIds={setSelectedHistoryIds}
                    busyId={printHistoryBusyId}
                    linkTarget={historyLinkTarget}
                    setLinkTarget={setHistoryLinkTarget}
                    orders={orders}
                    onRefresh={() => void refreshPrintHistory()}
                    onTogglePnl={(run, exclude) => void togglePrintRunPnl(run, exclude)}
                    onBulkSetPnl={(exclude) => void bulkSetPrintRunPnl(exclude)}
                    onLinkOrder={(run) => void linkHistoryPrintRun(run)}
                  />
                ) : (
                  <PnlDashboard />
                )}
              </div>
            </div>
          </div>

          {/* Mobile Bottom Navigation */}
          <nav
            aria-label="POS views"
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-night/95 px-1 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 backdrop-blur-md lg:hidden print:hidden"
          >
            {POS_VIEWS.map((view) => {
              const Icon = view.icon;
              const active = activeView === view.id;
              const badge =
                view.id === "register"
                  ? cart.reduce((n, item) => n + item.quantity, 0)
                  : view.id === "orders"
                    ? activeQueueCount
                    : view.id === "inventory"
                      ? products.length
                      : 0;
              return (
                <button
                  key={view.id}
                  type="button"
                  onClick={() => setActiveView(view.id)}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex h-13 min-w-0 flex-col items-center justify-center gap-1 rounded-lg font-mono text-[9px] font-semibold uppercase tracking-[0.06em] transition ${
                    active ? "bg-brass-soft text-brass-strong" : "text-ink-soft hover:text-ink"
                  }`}
                >
                  <Icon size={17} />
                  <span className="truncate">{view.mobileLabel}</span>
                  {badge > 0 ? (
                    <span className="absolute right-[18%] top-1 min-w-4 rounded bg-brass px-1 text-center text-[9px] font-bold leading-4 text-night">
                      {badge > 9 ? "9+" : badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Printable Voucher Container */}
        <section className="studio-pos-print-container hidden print:block">
          {orderComplete ? (
            <StudioVoucher
              documentType={documentType}
              documentNumber={voucherNumber}
              date={voucherDate}
              customerName={customerName}
              customerPhone={customerPhone}
              customerHandle={customerHandle}
              orderSource={getOrderSourceLabel(orderSource)}
              customerAddress={customerAddress}
              items={voucherItems}
              subtotal={cartTotal}
              discount={appliedDiscount}
              total={netTotal}
              paidAmount={isQuotation ? 0 : paidAmount}
              balanceDue={isQuotation ? netTotal : balanceDue}
              quotationDeposit={isQuotation ? paidAmount : 0}
              paymentStatus={voucherPaymentStatus}
            />
          ) : null}
        </section>
      </div>

      {/* Modals */}
      <Modal
        open={Boolean(editingProduct)}
        onClose={() => setEditingProduct(null)}
        eyebrow="Inventory"
        title="Edit Product"
      >
        {editingProduct ? (
          <form onSubmit={saveProductEdit} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className={labelClass}>Item Name</span>
                <input
                  required
                  maxLength={120}
                  value={productEditForm.name}
                  onChange={(e) => setProductEditForm((f) => ({ ...f, name: e.target.value }))}
                  className={inputClass}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={labelClass}>Description</span>
                <textarea
                  required
                  rows={3}
                  value={productEditForm.description}
                  onChange={(e) => setProductEditForm((f) => ({ ...f, description: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-line-strong bg-paper p-2.5 text-xs text-ink outline-none focus:border-brass"
                />
              </label>
              <label className="block">
                <span className={labelClass}>Price (MMK)</span>
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={productEditForm.price}
                  onChange={(e) => setProductEditForm((f) => ({ ...f, price: e.target.value }))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Stock</span>
                <input
                  required
                  type="number"
                  min="0"
                  step="1"
                  value={productEditForm.stock}
                  onChange={(e) => setProductEditForm((f) => ({ ...f, stock: e.target.value }))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={labelClass}>Cloudinary Image URL</span>
                <input
                  required
                  type="url"
                  pattern="https://res\.cloudinary\.com/.+"
                  value={productEditForm.image_url}
                  onChange={(e) => setProductEditForm((f) => ({ ...f, image_url: e.target.value }))}
                  className={`${inputClass} font-mono`}
                />
              </label>
            </div>
            {productEditError ? (
              <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                {productEditError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingProduct(null)}>
                Cancel
              </Button>
              <Button type="submit" variant="accent" disabled={busyProductId === editingProduct.id}>
                {busyProductId === editingProduct.id ? "Saving…" : "Save Changes"}
              </Button>
            </div>
          </form>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(editingOrder)}
        onClose={() => setEditingOrder(null)}
        eyebrow="Edit Order"
        title={editingOrder?.orderCode ?? ""}
      >
        {editingOrder ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className={labelClass}>Customer Name</span>
                <input
                  value={orderEditForm.customerName}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, customerName: e.target.value }))}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Phone</span>
                <input
                  value={orderEditForm.customerPhone}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, customerPhone: e.target.value }))}
                  className={`${inputClass} font-mono`}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Social Handle</span>
                <input
                  value={orderEditForm.customerHandle}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, customerHandle: e.target.value }))}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Source</span>
                <select
                  value={orderEditForm.orderSource}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, orderSource: e.target.value as OrderSource }))}
                  className={inputClass}
                >
                  {[...ORDER_SOURCES, { value: "website" as const, label: "Website" }].map((src) => (
                    <option key={src.value} value={src.value}>{src.label}</option>
                  ))}
                </select>
              </label>
              <label className="block sm:col-span-2">
                <span className={labelClass}>Address / Delivery Notes</span>
                <textarea
                  rows={2}
                  value={orderEditForm.customerAddress}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, customerAddress: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-line-strong bg-paper p-2.5 text-xs text-ink outline-none focus:border-brass"
                />
              </label>
              <label className="block">
                <span className={labelClass}>Discount (MMK)</span>
                <input
                  type="number"
                  min="0"
                  max={editingOrder.subtotal}
                  value={orderEditForm.discount}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, discount: e.target.value }))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Paid (MMK)</span>
                <input
                  type="number"
                  min="0"
                  value={orderEditForm.paidAmount}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, paidAmount: e.target.value }))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
              <label className="block sm:col-span-2">
                <span className={labelClass}>Actual Cost (MMK)</span>
                <input
                  type="number"
                  min="0"
                  value={orderEditForm.actualCost}
                  onChange={(e) => setOrderEditForm((f) => ({ ...f, actualCost: e.target.value }))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
            </div>
            {orderEditError ? (
              <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                {orderEditError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingOrder(null)}>
                Cancel
              </Button>
              <Button type="button" variant="accent" disabled={orderEditBusy} onClick={() => void saveOrderEdit()}>
                {orderEditBusy ? "Saving…" : "Save Changes"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <Modal
        open={Boolean(paymentDraft)}
        onClose={() => setPaymentDraft(null)}
        eyebrow="Record Payment"
        title={paymentDraft?.orderCode ?? ""}
        maxWidthClass="max-w-md"
        disableClose={paymentBusy}
      >
        {paymentDraft ? (
          <div className="space-y-4">
            <p className="font-mono text-xs text-ink-soft">
              Remaining balance:{" "}
              <strong className="text-amber-300">{formatMMK(paymentDraft.remaining)}</strong>
            </p>
            <div className="space-y-3">
              <label className="block">
                <span className={labelClass}>Amount Received (MMK)</span>
                <input
                  type="number"
                  min="1"
                  max={paymentDraft.remaining}
                  step="1"
                  value={paymentDraft.amount}
                  disabled={paymentBusy}
                  onChange={(e) => setPaymentDraft((d) => (d ? { ...d, amount: e.target.value } : d))}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Paid At (local time)</span>
                <input
                  type="datetime-local"
                  value={paymentDraft.recordedAt}
                  disabled={paymentBusy}
                  onChange={(e) => setPaymentDraft((d) => (d ? { ...d, recordedAt: e.target.value } : d))}
                  className={`${inputClass} font-mono`}
                />
              </label>
              <label className="block">
                <span className={labelClass}>Note / Method</span>
                <input
                  maxLength={200}
                  value={paymentDraft.note}
                  disabled={paymentBusy}
                  placeholder="KBZ transfer / cash / WavePay…"
                  onChange={(e) => setPaymentDraft((d) => (d ? { ...d, note: e.target.value } : d))}
                  className={inputClass}
                />
              </label>
            </div>
            {paymentError ? (
              <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-2.5 text-xs text-rose-200">
                {paymentError}
              </p>
            ) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPaymentDraft(null)} disabled={paymentBusy}>
                Cancel
              </Button>
              <Button type="button" variant="accent" onClick={() => void submitOrderPayment()} disabled={paymentBusy}>
                {paymentBusy ? "Saving…" : "Save Payment"}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      <ConfirmDialog
        open={Boolean(deletingProduct)}
        title={`Delete "${deletingProduct?.name ?? ""}"?`}
        description="This removes the product from both the storefront and POS inventory."
        confirmLabel="Delete Product"
        destructive
        busy={Boolean(deletingProduct && busyProductId === deletingProduct.id)}
        onConfirm={() => void confirmDeleteProduct()}
        onCancel={() => setDeletingProduct(null)}
      />

      <ConfirmDialog
        open={Boolean(archivingOrder)}
        title={`Archive ${archivingOrder?.orderCode ?? "order"}?`}
        description="The order will be hidden from the active board while preserving financial history."
        confirmLabel="Archive"
        onConfirm={() => void confirmArchiveOrder()}
        onCancel={() => setArchivingOrder(null)}
      />

      <ConfirmDialog
        open={Boolean(deletingOrder)}
        title={`Delete ${deletingOrder?.orderCode ?? "order"}?`}
        description="Any deducted ready-made stock will be restored, and linked print runs will be unlinked."
        confirmLabel="Delete Order"
        destructive
        onConfirm={() => void confirmDeleteOrder()}
        onCancel={() => setDeletingOrder(null)}
      />
    </main>
  );
}
