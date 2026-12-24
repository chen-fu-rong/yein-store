"use client";

import { useCallback, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Check, Copy, ImageUp, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useCart } from "@/components/providers/cart-provider";
import { supabase } from "@/lib/supabase/client";
import { STUDIO_CONTACT, formatMMK } from "@/lib/studio-pricing";

const CUSTOMER_INFO_STORAGE_KEY = "yein-customer-info";

type CustomerInfo = {
  name: string;
  phone: string;
  address: string;
};

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error !== "object" || error === null) return "Order placement failed.";

  const errorData = error as Record<string, unknown>;
  const message = typeof errorData.message === "string" ? errorData.message : "";
  const code = typeof errorData.code === "string" ? errorData.code : "";

  if (
    code === "PGRST202" ||
    /function .*create_store_order.*(not found|schema cache)/i.test(message)
  ) {
    return "Store checkout is not set up in Supabase yet. Run supabase/migrations/20261219090000_audit_hardening.sql in the Supabase SQL Editor, then try again.";
  }

  if (message.includes("INSUFFICIENT_STOCK")) {
    return "There is not enough stock to complete this order. Return to the store, refresh the item, and try again.";
  }

  if (message) {
    const details = typeof errorData.details === "string" ? errorData.details : "";
    const hint = typeof errorData.hint === "string" ? errorData.hint : "";
    return [message, details, hint].filter(Boolean).join(" ");
  }

  return "Order placement failed.";
}

const inputClass =
  "mt-1.5 h-11 w-full rounded-lg border border-line-strong bg-paper px-3.5 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-brass focus:ring-1 focus:ring-brass/40";

export default function CheckoutPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { items, subtotal, clearCart, reconcileItems } = useCart();
  const total = subtotal;

  const [customerInfo, setCustomerInfo] = useState<CustomerInfo>({
    name: "",
    phone: "",
    address: "",
  });
  const customerInfoEdited = useRef(false);
  const [hasAutoFilledCustomerInfo, setHasAutoFilledCustomerInfo] = useState(false);
  const [customerInfoNotice, setCustomerInfoNotice] = useState("");
  const [paymentSlip, setPaymentSlip] = useState<File | null>(null);
  const [slipPreviewUrl, setSlipPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedKpay, setCopiedKpay] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [uploadedUrl, setUploadedUrl] = useState("");
  const [error, setError] = useState("");
  const submissionRef = useRef(false);
  const reconciliationSignatureRef = useRef("");
  const checkoutIdempotencyKey = useRef("");

  useEffect(() => {
    if (!slipPreviewUrl) return;
    return () => URL.revokeObjectURL(slipPreviewUrl);
  }, [slipPreviewUrl]);

  useEffect(() => {
    if (items.length === 0) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [items.length]);

  useEffect(() => {
    if (!supabase || items.length === 0) return;
    const signature = items.map((item) => `${item.id}:${item.price}:${item.quantity}`).join("|");
    if (reconciliationSignatureRef.current === signature) return;
    reconciliationSignatureRef.current = signature;
    let cancelled = false;
    void supabase
      .from("products")
      .select("id,name,price,stock,image_url")
      .in("id", items.map((item) => item.id))
      .then(({ data, error: reconciliationError }) => {
        if (cancelled) return;
        if (reconciliationError) {
          reconciliationSignatureRef.current = "";
          setCustomerInfoNotice("Live inventory could not be checked. The server will verify stock and prices again at checkout.");
          return;
        }
        const liveItems = new Map((data ?? []).map((product) => [product.id, product]));
        const reconciled = items.flatMap((item) => {
          const live = liveItems.get(item.id);
          if (!live) return [];
          const quantity = Math.min(item.quantity, live.stock);
          if (quantity <= 0) return [];
          return [{
            ...item,
            name: live.name,
            price: Number(live.price),
            quantity,
            image_url: live.image_url,
          }];
        });
        const changed =
          reconciled.length !== items.length ||
          reconciled.some((item) => {
            const original = items.find((entry) => entry.id === item.id);
            return !original ||
              original.name !== item.name ||
              original.price !== item.price ||
              original.quantity !== item.quantity;
          });
        if (changed) {
          reconciliationSignatureRef.current = reconciled
            .map((item) => `${item.id}:${item.price}:${item.quantity}`)
            .join("|");
          reconcileItems(reconciled);
          setCustomerInfoNotice("Your cart was updated because some items changed price, stock, or availability.");
        }
      });
    return () => { cancelled = true; };
  }, [items, reconcileItems]);

  const syncSignedInCustomerInfo = useCallback(async () => {
    if (!supabase) return;
    const { data, error: authError } = await supabase.auth.getUser();
    if (authError) {
      if (/auth session missing/i.test(authError.message)) return;
      throw authError;
    }
    if (!data.user) return;

    const { error: profileError } = await supabase.rpc("save_customer_contact_info", {
      p_full_name: customerInfo.name.trim(),
      p_phone: customerInfo.phone.trim(),
      p_address: customerInfo.address.trim(),
    });
    if (profileError) throw profileError;
  }, [customerInfo]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(async () => {
      let savedInfo: CustomerInfo = { name: "", phone: "", address: "" };
      try {
        let stored: string | null = null;
        try {
          stored = window.sessionStorage.getItem(CUSTOMER_INFO_STORAGE_KEY);
        } catch {
          stored = null;
        }
        if (!stored) {
          try {
            stored = window.localStorage.getItem(CUSTOMER_INFO_STORAGE_KEY);
            if (stored) window.sessionStorage.setItem(CUSTOMER_INFO_STORAGE_KEY, stored);
          } catch {
            stored = null;
          }
          try {
            window.localStorage.removeItem(CUSTOMER_INFO_STORAGE_KEY);
          } catch {
            // ignore
          }
        }
        if (stored) {
          const parsed: unknown = JSON.parse(stored);
          if (
            typeof parsed === "object" &&
            parsed !== null &&
            "name" in parsed &&
            typeof parsed.name === "string" &&
            "phone" in parsed &&
            typeof parsed.phone === "string" &&
            "address" in parsed &&
            typeof parsed.address === "string"
          ) {
            savedInfo = { name: parsed.name, phone: parsed.phone, address: parsed.address };
            setCustomerInfo(savedInfo);
            setHasAutoFilledCustomerInfo(Boolean(savedInfo.name || savedInfo.phone || savedInfo.address));
          }
        }
      } catch (storageError) {
        setCustomerInfoNotice(
          storageError instanceof Error
            ? `Saved customer details could not be loaded: ${storageError.message}`
            : "Saved customer details could not be loaded.",
        );
      }

      if (!supabase) return;
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError) {
        if (/auth session missing/i.test(authError.message)) return;
        throw authError;
      }
      const user = data.user;
      if (!user || cancelled || customerInfoEdited.current) return;

      const metadata = user.user_metadata;
      const metadataName = metadata && typeof metadata.full_name === "string" ? metadata.full_name : "";
      const metadataPhone = metadata && typeof metadata.phone === "string" ? metadata.phone : "";
      const metadataAddress = metadata && typeof metadata.address === "string" ? metadata.address : "";
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("full_name, phone, address")
        .eq("id", user.id)
        .maybeSingle();

      if (profileError) throw profileError;
      if (cancelled || customerInfoEdited.current) return;

      const profileInfo = {
        name: profile?.full_name || metadataName,
        phone: profile?.phone || metadataPhone,
        address: profile?.address || metadataAddress,
      };
      setCustomerInfo((current) => {
        const merged = {
          name: current.name || profileInfo.name || savedInfo.name,
          phone: current.phone || profileInfo.phone || savedInfo.phone,
          address: current.address || profileInfo.address || savedInfo.address,
        };
        if (merged.name || merged.phone || merged.address) setHasAutoFilledCustomerInfo(true);
        return merged;
      });
    }).catch((profileError: unknown) => {
      if (!cancelled) {
        setCustomerInfoNotice(
          profileError instanceof Error
            ? `Your account details could not be synced: ${profileError.message}`
            : "Your account details could not be synced.",
        );
      }
    });

    return () => { cancelled = true; };
  }, []);

  function updateCustomerInfo(nextInfo: CustomerInfo) {
    customerInfoEdited.current = true;
    setCustomerInfo(nextInfo);
    setHasAutoFilledCustomerInfo(false);
    setCustomerInfoNotice("");
    try {
      window.sessionStorage.setItem(CUSTOMER_INFO_STORAGE_KEY, JSON.stringify(nextInfo));
    } catch (storageError) {
      setCustomerInfoNotice(
        storageError instanceof Error
          ? `Your details could not be saved on this device: ${storageError.message}`
          : "Your details could not be saved on this device.",
      );
    }
  }

  useEffect(() => {
    if (
      !customerInfoEdited.current ||
      !customerInfo.name.trim() ||
      !customerInfo.phone.trim() ||
      !customerInfo.address.trim()
    ) {
      return;
    }

    const timeout = window.setTimeout(() => {
      void syncSignedInCustomerInfo().catch((profileError: unknown) => {
        setCustomerInfoNotice(
          profileError instanceof Error
            ? `Your account details could not be synced: ${profileError.message}`
            : "Your account details could not be synced.",
        );
      });
    }, 800);

    return () => window.clearTimeout(timeout);
  }, [customerInfo, syncSignedInCustomerInfo]);

  function selectSlipFile(file: File | null) {
    setError("");
    setUploadedUrl("");
    if (!file) {
      setPaymentSlip(null);
      setSlipPreviewUrl(null);
      return;
    }
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      setError("Please select a JPEG, PNG, WebP, or GIF image for your payment slip.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Payment slip images must be 5 MB or smaller.");
      return;
    }
    setPaymentSlip(file);
    setSlipPreviewUrl(URL.createObjectURL(file));
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setIsDragging(false);
    selectSlipFile(event.dataTransfer.files?.[0] ?? null);
  }

  async function copyKpayNumber() {
    try {
      await navigator.clipboard.writeText(STUDIO_CONTACT.kpayNumber);
      setCopiedKpay(true);
      toast(`Copied ${STUDIO_CONTACT.kpayNumber}`, "success");
      window.setTimeout(() => setCopiedKpay(false), 1800);
    } catch {
      toast("Unable to copy. Please copy manually.", "error");
    }
  }

  async function uploadPaymentSlip(file: File) {
    if (!supabase) {
      throw new Error("Supabase is not configured yet. Add your environment variables to enable checkout.");
    }
    const allowedExtensions: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };
    const extension = allowedExtensions[file.type];
    if (!extension) {
      throw new Error("Please select a JPEG, PNG, WebP, or GIF image for your payment slip.");
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error("Payment slip images must be 5 MB or smaller.");
    }

    const fileName = `payment-slips/${crypto.randomUUID()}.${extension}`;
    const { data, error: uploadError } = await supabase.storage
      .from("public-assets")
      .upload(fileName, file, { upsert: false, contentType: file.type });

    if (uploadError) throw uploadError;
    return data.path;
  }

  async function handlePlaceOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (items.length === 0) {
      setError("Your cart is empty.");
      return;
    }
    if (!paymentSlip) {
      setError("Please attach your KPay / WavePay payment slip screenshot.");
      return;
    }
    if (!customerInfo.name.trim() || !customerInfo.phone.trim() || !customerInfo.address.trim()) {
      setError("Enter your name, phone number, and delivery address before placing the order.");
      return;
    }
    if (!supabase) {
      setError("Supabase is not configured yet. Add your environment variables to enable checkout.");
      return;
    }
    if (submissionRef.current) return;
    submissionRef.current = true;
    if (!checkoutIdempotencyKey.current) {
      checkoutIdempotencyKey.current =
        typeof crypto !== "undefined"
          ? crypto.randomUUID()
          : `checkout-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    }

    try {
      setPlacingOrder(true);
      setError("");
      setCustomerInfoNotice("");
      try {
        window.sessionStorage.setItem(
          CUSTOMER_INFO_STORAGE_KEY,
          JSON.stringify({
            name: customerInfo.name.trim(),
            phone: customerInfo.phone.trim(),
            address: customerInfo.address.trim(),
          }),
        );
      } catch {
        // ignore storage error
      }
      try {
        await syncSignedInCustomerInfo();
      } catch (profileError) {
        setCustomerInfoNotice(
          profileError instanceof Error
            ? `Order can proceed, but your account details could not be synced: ${profileError.message}`
            : "Order can proceed, but your account details could not be synced.",
        );
      }

      let slipUrl = uploadedUrl;
      if (!slipUrl) {
        setUploading(true);
        slipUrl = await uploadPaymentSlip(paymentSlip);
        setUploadedUrl(slipUrl);
      }

      const { data: orderData, error: orderError } = await supabase.rpc("create_store_order", {
        p_customer_name: customerInfo.name.trim(),
        p_customer_phone: customerInfo.phone.trim(),
        p_customer_address: customerInfo.address.trim(),
        p_payment_slip_path: slipUrl,
        p_items: items.map((item) => ({
          id: item.id,
          quantity: item.quantity,
          unit_price: item.price,
        })),
        p_idempotency_key: checkoutIdempotencyKey.current,
      });

      if (orderError) throw orderError;
      if (
        typeof orderData !== "object" ||
        orderData === null ||
        !("id" in orderData) ||
        typeof orderData.id !== "string" ||
        !("order_number" in orderData) ||
        typeof orderData.order_number !== "string" ||
        !("receipt_token" in orderData) ||
        typeof orderData.receipt_token !== "string"
      ) {
        throw new Error("The order was created but its receipt ID was not returned.");
      }

      void fetch("/api/notify-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          orderId: orderData.id,
          orderNumber: orderData.order_number,
          receiptToken: orderData.receipt_token,
          customerName: customerInfo.name.trim(),
          customerPhone: customerInfo.phone.trim(),
          customerAddress: customerInfo.address.trim(),
          total,
          paymentSlipUrl: slipUrl,
          items: items.map((item) => ({
            name: item.name,
            quantity: item.quantity,
            unitPrice: item.price,
          })),
        }),
      }).catch((notificationError: unknown) => {
        console.warn("Order was placed, but the Telegram notification failed:", notificationError);
      });

      clearCart();
      router.replace(`/receipt/${encodeURIComponent(orderData.id)}?token=${encodeURIComponent(orderData.receipt_token)}`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      submissionRef.current = false;
      setUploading(false);
      setPlacingOrder(false);
    }
  }

  return (
    <main className="min-h-screen min-w-0 bg-paper px-4 py-6 text-ink sm:px-6 sm:py-10 lg:px-8">
      <div className="mx-auto mb-5 max-w-6xl">
        <Link
          href="/cart"
          className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-soft transition hover:text-brass-strong"
        >
          <ArrowLeft size={13} aria-hidden="true" /> Back to cart
        </Link>
      </div>

      <form
        onSubmit={handlePlaceOrder}
        className="mx-auto grid max-w-6xl gap-5 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start"
      >
        <section className="min-w-0 space-y-6 rounded-xl border border-line bg-surface p-5 sm:p-7">
          <div className="border-b border-line pb-5">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.2em] text-brass-strong">
              Secure Checkout
            </p>
            <h1 className="mt-1.5 text-3xl font-bold tracking-[-0.035em] text-ink sm:text-4xl">
              Checkout
            </h1>
            <p className="mt-1.5 text-sm text-ink-soft">
              Guest checkout is supported. Complete delivery info and attach your KPay / WavePay slip below.
            </p>
          </div>

          {/* STEP 01 */}
          <section className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="grid size-7 place-items-center rounded-md border border-brass/40 bg-brass-soft font-mono text-[11px] font-bold text-brass-strong">
                01
              </span>
              <h2 className="font-display text-base font-bold text-ink">Delivery Details</h2>
            </div>

            {hasAutoFilledCustomerInfo ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                <span>Saved contact details auto-filled</span>
                <button
                  type="button"
                  onClick={() => {
                    customerInfoEdited.current = true;
                    setCustomerInfo({ name: "", phone: "", address: "" });
                    setHasAutoFilledCustomerInfo(false);
                    setCustomerInfoNotice("");
                    try {
                      window.sessionStorage.removeItem(CUSTOMER_INFO_STORAGE_KEY);
                    } catch {
                      // ignore
                    }
                  }}
                  className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] underline underline-offset-2"
                >
                  Clear
                </button>
              </div>
            ) : null}

            <div className="grid gap-3.5 sm:grid-cols-2">
              <label className="block text-xs font-semibold text-ink">
                Customer name
                <input
                  required
                  autoComplete="name"
                  placeholder="Full name"
                  value={customerInfo.name}
                  onChange={(event) => updateCustomerInfo({ ...customerInfo, name: event.target.value })}
                  className={inputClass}
                />
              </label>
              <label className="block text-xs font-semibold text-ink">
                Phone number
                <input
                  required
                  type="tel"
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="09..."
                  value={customerInfo.phone}
                  onChange={(event) => updateCustomerInfo({ ...customerInfo, phone: event.target.value })}
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </label>
            </div>
            <label className="block text-xs font-semibold text-ink">
              Delivery address / pickup note
              <textarea
                required
                autoComplete="street-address"
                rows={3}
                placeholder="Township, street, building, or studio pickup note"
                value={customerInfo.address}
                onChange={(event) => updateCustomerInfo({ ...customerInfo, address: event.target.value })}
                className="mt-1.5 w-full rounded-lg border border-line-strong bg-paper px-3.5 py-2.5 text-sm text-ink outline-none transition placeholder:text-ink-faint focus:border-brass focus:ring-1 focus:ring-brass/40"
              />
            </label>
          </section>

          {customerInfoNotice ? (
            <p role="status" className="rounded-lg border border-brass/35 bg-brass-soft p-3 text-xs text-brass-strong">
              {customerInfoNotice}
            </p>
          ) : null}

          {/* STEP 02 */}
          <section className="border-t border-line pt-6">
            <div className="flex items-center gap-3">
              <span className="grid size-7 place-items-center rounded-md border border-brass/40 bg-brass-soft font-mono text-[11px] font-bold text-brass-strong">
                02
              </span>
              <h2 className="font-display text-base font-bold text-ink">Review Items</h2>
            </div>
            {items.length === 0 ? (
              <div className="mt-3 rounded-lg border border-dashed border-line-strong bg-paper p-6 text-center text-sm text-ink-soft">
                Your cart is empty.{" "}
                <Link href="/store" className="font-semibold text-brass-strong underline underline-offset-2">
                  Continue shopping
                </Link>
              </div>
            ) : (
              <div className="mt-3 divide-y divide-line overflow-hidden rounded-lg border border-line bg-paper">
                {items.map((item) => (
                  <div key={item.id} className="flex min-w-0 items-center justify-between gap-4 px-4 py-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold text-ink">{item.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] tabular-nums text-ink-soft">
                        {formatMMK(item.price)} × {item.quantity}
                      </p>
                    </div>
                    <p className="shrink-0 font-mono text-sm font-bold tabular-nums text-ink">
                      {formatMMK(item.price * item.quantity)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* STEP 03 */}
          <section className="border-t border-line pt-6">
            <div className="flex items-center gap-3">
              <span className="grid size-7 place-items-center rounded-md border border-brass/40 bg-brass-soft font-mono text-[11px] font-bold text-brass-strong">
                03
              </span>
              <h2 className="font-display text-base font-bold text-ink">KPay / WavePay Payment</h2>
            </div>

            <div className="mt-4 rounded-xl border border-line-strong bg-paper p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-ink-soft">
                    KBZPay / WavePay
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold tracking-tight tabular-nums text-brass-strong">
                    {STUDIO_CONTACT.kpayNumber}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-soft">
                    Account Name: <strong className="text-ink">{STUDIO_CONTACT.kpayAccountName}</strong>
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void copyKpayNumber()}
                  className="font-mono text-[11px] uppercase tracking-[0.08em]"
                >
                  {copiedKpay ? (
                    <>
                      <Check size={13} className="text-emerald-400" /> Copied
                    </>
                  ) : (
                    <>
                      <Copy size={13} /> Copy Number
                    </>
                  )}
                </Button>
              </div>
              <p className="mt-3 border-t border-line pt-3 font-myanmar text-xs leading-6 text-ink-soft">
                ငွေလွှဲပြီးပါက KPay / WavePay Screenshot (စလစ်) ကို အောက်တွင် တင်ပေးပါ။ Place Order နှိပ်ချိန်တွင် အလိုအလျောက် upload လုပ်ပေးပါမည်။
              </p>
            </div>

            <div className="mt-4">
              <label
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                className={`flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-5 text-center transition ${
                  isDragging
                    ? "border-brass bg-brass-soft/50"
                    : paymentSlip
                      ? "border-emerald-500/40 bg-emerald-500/5"
                      : "border-line-strong bg-paper hover:border-brass/60"
                }`}
              >
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(event) => selectSlipFile(event.target.files?.[0] ?? null)}
                  className="sr-only"
                />
                {slipPreviewUrl && paymentSlip ? (
                  <div className="flex w-full items-center gap-4 text-left">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={slipPreviewUrl}
                      alt="Selected payment slip preview"
                      className="size-20 shrink-0 rounded-lg border border-line-strong object-cover"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink">{paymentSlip.name}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-emerald-300">
                        Ready to upload · {(paymentSlip.size / 1024).toFixed(0)} KB
                      </p>
                      <p className="mt-1 text-[11px] text-ink-soft">Click to replace image</p>
                    </div>
                    <button
                      type="button"
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        selectSlipFile(null);
                      }}
                      aria-label="Remove payment slip"
                      className="grid size-9 shrink-0 place-items-center rounded-lg border border-line-strong bg-surface text-ink-soft hover:border-rose-500/40 hover:text-rose-300"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid size-10 place-items-center rounded-lg border border-line-strong bg-surface text-brass">
                      <ImageUp size={18} aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-ink">
                      Click to attach or drag payment slip here
                    </p>
                    <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-ink-faint">
                      JPEG · PNG · WEBP · GIF (Max 5 MB)
                    </p>
                  </>
                )}
              </label>
            </div>
          </section>

          {error ? (
            <p role="alert" className="rounded-lg border border-rose-500/35 bg-rose-500/10 p-3 text-xs font-medium text-rose-200">
              {error}
            </p>
          ) : null}
        </section>

        <aside className="cad-frame h-fit rounded-xl border border-line-strong bg-surface p-5 lg:sticky lg:top-20">
          <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-brass-strong">
            Summary
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-ink">Order Total</h2>
          <dl className="mt-4 space-y-2.5 border-y border-line py-4 text-sm text-ink-soft">
            <div className="flex justify-between gap-3">
              <dt>Subtotal</dt>
              <dd className="font-mono tabular-nums text-ink">{formatMMK(subtotal)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt>Courier fee</dt>
              <dd className="font-mono text-xs text-ink-soft">Paid on arrival</dd>
            </div>
          </dl>
          <div className="mt-4 flex items-center justify-between">
            <span className="font-display text-sm font-semibold uppercase tracking-[0.06em] text-ink">
              Pay Now
            </span>
            <span className="font-mono text-xl font-bold tabular-nums text-brass-strong">
              {formatMMK(total)}
            </span>
          </div>

          <Button
            className="mt-5 w-full font-mono text-xs uppercase tracking-[0.1em]"
            variant="accent"
            size="lg"
            type="submit"
            disabled={placingOrder || items.length === 0}
          >
            {placingOrder ? (uploading ? "Uploading slip…" : "Placing order…") : "Place Order"}
          </Button>
          <p className="mt-3 text-center text-[11px] leading-5 text-ink-faint">
            Any courier delivery fee is paid separately to the rider on arrival.
          </p>
        </aside>
      </form>
    </main>
  );
}
