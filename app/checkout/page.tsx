"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useCart } from "@/components/providers/cart-provider";
import { supabase } from "@/lib/supabase/client";
import { ArrowLeft } from "lucide-react";

const CUSTOMER_INFO_STORAGE_KEY = "yein-customer-info";

type CustomerInfo = {
  name: string;
  phone: string;
  address: string;
};

function formatMMK(value: number) {
  return `${new Intl.NumberFormat("en-US").format(value)} MMK`;
}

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

export default function CheckoutPage() {
  const router = useRouter();
  const { items, subtotal, clearCart, reconcileItems } = useCart();
  const shipping = 0;
  const total = subtotal + shipping;

  const [customerInfo, setCustomerInfo] = useState<CustomerInfo>({
    name: "",
    phone: "",
    address: "",
  });
  const customerInfoEdited = useRef(false);
  const [hasAutoFilledCustomerInfo, setHasAutoFilledCustomerInfo] = useState(false);
  const [customerInfoNotice, setCustomerInfoNotice] = useState("");
  const [paymentSlip, setPaymentSlip] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [uploadedUrl, setUploadedUrl] = useState("");
  const [error, setError] = useState("");
  const submissionRef = useRef(false);
  const reconciliationSignatureRef = useRef("");

  useEffect(() => {
    if (items.length === 0) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [items.length]);
  const checkoutIdempotencyKey = useRef("");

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
            // Migrate any legacy contact details out of long-lived localStorage.
            stored = window.localStorage.getItem(CUSTOMER_INFO_STORAGE_KEY);
            if (stored) {
              window.sessionStorage.setItem(CUSTOMER_INFO_STORAGE_KEY, stored);
            }
          } catch {
            stored = null;
          }
          try {
            window.localStorage.removeItem(CUSTOMER_INFO_STORAGE_KEY);
          } catch {
            // Ignore storage cleanup failures.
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
            savedInfo = {
              name: parsed.name,
              phone: parsed.phone,
              address: parsed.address,
            };
            setCustomerInfo(savedInfo);
            setHasAutoFilledCustomerInfo(Boolean(savedInfo.name || savedInfo.phone || savedInfo.address));
          } else {
            throw new Error("Saved customer details are in an unexpected format.");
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
      const metadataName =
        metadata && typeof metadata.full_name === "string" ? metadata.full_name : "";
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

    return () => {
      cancelled = true;
    };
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

  async function handleSlipUpload() {
    if (!paymentSlip) {
      setError("Please select your KPay/WavePay payment slip.");
      return;
    }

    try {
      setUploading(true);
      setError("");
      const slipUrl = await uploadPaymentSlip(paymentSlip);
      setUploadedUrl(slipUrl);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      submissionRef.current = false;
      setUploading(false);
    }
  }

  async function handlePlaceOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (items.length === 0) {
      setError("Your cart is empty.");
      return;
    }
    if (!paymentSlip) {
      setError("Please select your KPay/WavePay payment slip.");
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
      } catch (storageError) {
        setCustomerInfoNotice(
          storageError instanceof Error
            ? `Your details could not be saved on this device: ${storageError.message}`
            : "Your details could not be saved on this device.",
        );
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
        })
        .then(async (notificationResponse) => {
          const notificationResult: unknown = await notificationResponse.json();
          if (
            !notificationResponse.ok ||
            typeof notificationResult !== "object" ||
            notificationResult === null ||
            !("ok" in notificationResult) ||
            notificationResult.ok !== true
          ) {
            console.warn("Order was placed, but the Telegram notification was not sent.");
          }
        })
        .catch((notificationError: unknown) => {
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
    <main className="min-h-screen min-w-0 bg-paper px-4 py-8 text-ink sm:px-6 sm:py-12">
      <div className="mx-auto mb-6 max-w-6xl">
        <Link
          href="/cart"
          className="inline-flex min-h-11 items-center gap-2 rounded-full px-2 text-sm font-medium text-ink-soft transition hover:text-ink"
        >
          <ArrowLeft size={16} aria-hidden="true" /> Back to bag
        </Link>
      </div>
      <form
        onSubmit={handlePlaceOrder}
        className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[1.35fr_0.85fr] lg:items-start"
      >
        <section className="min-w-0 space-y-8 rounded-3xl border border-line bg-surface p-5 shadow-[0_18px_45px_-38px_rgba(27,23,20,0.4)] sm:p-8">
          <div className="border-b border-line pb-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-brass-strong">
              Secure checkout
            </p>
            <h1 className="mt-3 text-4xl font-bold tracking-[-0.04em] text-ink sm:text-5xl">
              Checkout
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-ink-soft">
              Guest checkout is available. Enter your delivery details and upload your KPay payment slip to place your order.
            </p>
          </div>

          <section className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="grid size-8 place-items-center rounded-full bg-ink text-xs font-semibold text-paper">
                1
              </span>
              <h2 className="text-lg font-semibold text-ink">Delivery details</h2>
            </div>
            {hasAutoFilledCustomerInfo ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-sm text-emerald-300">
                <span>✓ Saved details auto-filled</span>
                <button
                  type="button"
                  onClick={() => {
                    customerInfoEdited.current = true;
                    setCustomerInfo({ name: "", phone: "", address: "" });
                    setHasAutoFilledCustomerInfo(false);
                    setCustomerInfoNotice("");
                    try {
                      window.sessionStorage.removeItem(CUSTOMER_INFO_STORAGE_KEY);
                    } catch (storageError) {
                      setCustomerInfoNotice(
                        storageError instanceof Error
                          ? `Saved details could not be cleared: ${storageError.message}`
                          : "Saved details could not be cleared.",
                      );
                    }
                  }}
                  className="min-h-9 px-1 font-semibold underline underline-offset-2"
                >
                  Clear
                </button>
              </div>
            ) : null}
            <label className="block text-sm font-medium text-ink">
              Customer name
              <input
                required
                autoComplete="name"
                value={customerInfo.name}
                onChange={(event) => updateCustomerInfo({ ...customerInfo, name: event.target.value })}
                className="mt-2 h-12 w-full rounded-xl border border-line-strong bg-paper px-4 text-sm text-ink outline-none transition placeholder:text-ink-soft/80 focus:border-brass focus:ring-2 focus:ring-brass/20"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Phone number
              <input
                required
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                placeholder="09..."
                value={customerInfo.phone}
                onChange={(event) => updateCustomerInfo({ ...customerInfo, phone: event.target.value })}
                className="mt-2 h-12 w-full rounded-xl border border-line-strong bg-paper px-4 text-sm text-ink outline-none transition placeholder:text-ink-soft/80 focus:border-brass focus:ring-2 focus:ring-brass/20"
              />
            </label>
            <label className="block text-sm font-medium text-ink">
              Delivery address / notes
              <textarea
                required
                autoComplete="street-address"
                rows={3}
                value={customerInfo.address}
                onChange={(event) => updateCustomerInfo({ ...customerInfo, address: event.target.value })}
                className="mt-2 w-full rounded-xl border border-line-strong bg-paper px-4 py-3 text-sm text-ink outline-none transition placeholder:text-ink-soft/80 focus:border-brass focus:ring-2 focus:ring-brass/20"
              />
            </label>
          </section>
          {customerInfoNotice ? (
            <p role="status" className="rounded-xl border border-brass/30 bg-brass-soft p-3 text-sm text-brass-strong">
              {customerInfoNotice}
            </p>
          ) : null}

          <section className="border-t border-line pt-8">
            <div className="flex items-center gap-3">
              <span className="grid size-8 place-items-center rounded-full bg-ink text-xs font-semibold text-paper">
                2
              </span>
              <h2 className="text-lg font-semibold text-ink">Review items</h2>
            </div>
            {items.length === 0 ? (
              <div className="mt-4 rounded-2xl border border-line bg-paper p-6 text-center text-sm text-ink-soft">
                Your cart is empty.{" "}
                <Link href="/store" className="font-semibold text-ink underline underline-offset-2">
                  Continue shopping
                </Link>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="flex min-w-0 items-center justify-between gap-4 rounded-xl border border-line bg-paper p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-ink">{item.name}</p>
                      <p className="mt-1 text-sm tabular-nums text-ink-soft">
                        {formatMMK(item.price)} · {item.quantity}
                      </p>
                    </div>
                    <p className="shrink-0 text-sm font-semibold tabular-nums text-ink">
                      {formatMMK(item.price * item.quantity)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-paper p-5">
            <h2 className="text-lg font-semibold text-ink">KPay / WavePay</h2>
            <p className="mt-3 text-sm text-ink-soft">
              KBZPay / WavePay Number: <strong className="tabular-nums text-ink">095104519</strong>
            </p>
            <p className="text-sm text-ink-soft">
              Account Name: <strong className="text-ink">Yein Store</strong>
            </p>
            <p className="mt-3 text-sm leading-6 text-ink-soft">
              ငွေလွှဲပြီးပါက KPay/WavePay Screenshot (စလစ်) အား အောက်တွင် တင်ပေးပါ။
            </p>
            <label className="mt-4 block text-sm font-medium text-ink">
              Payment slip image (max 5 MB)
              <input
                required
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(event) => {
                  setPaymentSlip(event.target.files?.[0] ?? null);
                  setUploadedUrl("");
                  setError("");
                }}
                className="mt-2 block w-full cursor-pointer rounded-xl border border-dashed border-line-strong bg-surface p-3 text-sm text-ink-soft file:mr-3 file:rounded-full file:border-0 file:bg-ink file:px-4 file:py-2 file:text-sm file:font-semibold file:text-paper hover:file:bg-ink/90"
              />
            </label>
            {uploadedUrl && paymentSlip ? (
              <p className="mt-2 text-sm font-medium text-emerald-300">
                Payment slip uploaded and ready.
              </p>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={handleSlipUpload}
              disabled={uploading || placingOrder || !paymentSlip || Boolean(uploadedUrl)}
              className="mt-3"
            >
              {uploading ? "Uploading slip..." : uploadedUrl ? "Slip uploaded" : "Upload Slip"}
            </Button>
          </section>

          {error ? (
            <p role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-300">
              {error}
            </p>
          ) : null}
        </section>

        <aside className="h-fit rounded-3xl border border-line bg-surface p-5 shadow-[0_18px_45px_-35px_rgba(27,23,20,0.4)] sm:p-8">
          <h2 className="text-xl font-semibold text-ink">Order summary</h2>
          <div className="mt-6 space-y-3 text-sm text-ink-soft">
            <div className="flex justify-between gap-3">
              <span>Subtotal</span>
              <span className="tabular-nums text-ink">{formatMMK(subtotal)}</span>
            </div>
            <div className="flex justify-between gap-3">
              <span>Delivery</span>
              <span className="tabular-nums text-ink">{formatMMK(shipping)}</span>
            </div>
            <div className="flex justify-between border-t border-line pt-3 text-base font-semibold text-ink">
              <span>Total</span>
              <span className="tabular-nums">{formatMMK(total)}</span>
            </div>
          </div>

          <Button className="mt-8 w-full" type="submit" disabled={placingOrder || items.length === 0}>
            {placingOrder ? (uploading ? "Uploading slip..." : "Placing order...") : "Place Order"}
          </Button>
          <p className="mt-3 text-center text-xs text-ink-soft">
            Any courier fee is paid separately on arrival.
          </p>
        </aside>
      </form>
    </main>
  );
}
