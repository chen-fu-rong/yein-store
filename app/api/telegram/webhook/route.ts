import { timingSafeEqual } from "node:crypto";
import { getServiceRoleClient } from "@/lib/supabase/service-role";
import { syncToGoogleSheets } from "@/lib/google-sheets-sync";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function hasValidSecret(provided: string | null, expected: string | undefined) {
  if (!provided || !expected) return false;
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return (
    providedBuffer.length === expectedBuffer.length &&
    timingSafeEqual(providedBuffer, expectedBuffer)
  );
}

async function callTelegram(
  token: string,
  method: string,
  payload: JsonRecord,
) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(10_000),
  });
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error(`Telegram ${method} returned invalid JSON.`);
  }
  if (!response.ok || !isRecord(result) || result.ok !== true) {
    const description =
      isRecord(result) && typeof result.description === "string"
        ? result.description
        : `HTTP ${response.status}`;
    throw new Error(`Telegram ${method} failed: ${description}`);
  }
}

async function answerCallback(
  token: string,
  callbackQueryId: string,
  text: string,
  showAlert = false,
) {
  await callTelegram(token, "answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text,
    show_alert: showAlert,
  });
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

async function editCallbackMessage(
  token: string,
  chatId: string | number,
  messageId: number,
  originalText: string,
  resultText: string,
) {
  await callTelegram(token, "editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: `${escapeHtml(originalText)}\n\n${resultText}`,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: { inline_keyboard: [] },
  });
}

export async function POST(request: Request) {
  if (!hasValidSecret(
    request.headers.get("x-telegram-bot-api-secret-token"),
    process.env.TELEGRAM_WEBHOOK_SECRET,
  )) {
    return Response.json({ ok: false }, { status: 401 });
  }

  let update: unknown;
  try {
    update = await request.json();
  } catch {
    return Response.json({ ok: true });
  }
  if (!isRecord(update) || !isRecord(update.callback_query)) {
    return Response.json({ ok: true });
  }

  const callback = update.callback_query;
  const callbackQueryId = callback.id;
  const callbackData = callback.data;
  const adminChatId = process.env.TELEGRAM_ADMIN_CHAT_ID;
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (
    typeof callbackQueryId !== "string" ||
    typeof callbackData !== "string" ||
    !adminChatId ||
    !token
  ) {
    return Response.json({ ok: true });
  }

  const from = isRecord(callback.from) ? callback.from : null;
  const message = isRecord(callback.message) ? callback.message : null;
  const chat = message && isRecord(message.chat) ? message.chat : null;
  const fromId = from?.id;
  const chatId = chat?.id;
  if (
    (typeof fromId !== "string" && typeof fromId !== "number") ||
    (typeof chatId !== "string" && typeof chatId !== "number") ||
    String(fromId) !== String(adminChatId) ||
    String(chatId) !== String(adminChatId)
  ) {
    return Response.json({ ok: true });
  }

  const match = /^(order_approve|order_decline):([0-9a-f-]+)$/.exec(callbackData);
  const action = match?.[1];
  const orderId = match?.[2];
  if (!action || !orderId || !isUuid(orderId)) return Response.json({ ok: true });

  const messageId = message?.message_id;
  const messageText = typeof message?.text === "string" ? message.text : "";
  const validMessage =
    (typeof chatId === "string" || typeof chatId === "number") &&
    typeof messageId === "number" &&
    Number.isInteger(messageId);

  try {
    const serviceSupabase = getServiceRoleClient();

    if (action === "order_approve") {
      const { error } = await serviceSupabase.rpc(
        "verify_store_order_payment_by_id",
        { p_order_id: orderId },
      );
      if (error) {
        if (error.message.includes("INSUFFICIENT_STOCK")) {
          await answerCallback(token, callbackQueryId, "Insufficient stock to approve this order.", true);
          return Response.json({ ok: true });
        }
        await answerCallback(token, callbackQueryId, "Unable to approve this payment.", true);
        console.error("Telegram payment approval failed:", error.message);
        return Response.json({ ok: true });
      }

      await answerCallback(token, callbackQueryId, "Payment accepted & stock deducted!");
      if (validMessage) {
        await editCallbackMessage(
          token,
          chatId,
          messageId,
          messageText,
          "✅ <b>Payment Verified &amp; Stock Deducted</b>",
        );
      }
      try {
        await syncToGoogleSheets(serviceSupabase, { period: "all" });
      } catch (syncError) {
        console.warn("Google Sheets sync after Telegram payment approval failed:", syncError);
      }
      return Response.json({ ok: true });
    }

    const { data: updatedOrder, error } = await serviceSupabase
      .from("orders")
      .update({ payment_status: "rejected" })
      .eq("id", orderId)
      .eq("payment_status", "pending")
      .select("id")
      .maybeSingle();

    if (error) {
      await answerCallback(token, callbackQueryId, "Unable to decline this payment.", true);
      console.error("Telegram payment decline failed:", error.message);
      return Response.json({ ok: true });
    }
    if (!updatedOrder) {
      await answerCallback(token, callbackQueryId, "This order is no longer pending.", true);
      return Response.json({ ok: true });
    }
    await serviceSupabase
      .from("order_stock_reservations")
      .delete()
      .eq("order_id", orderId);

    await answerCallback(token, callbackQueryId, "Payment declined.");
    if (validMessage) {
      await editCallbackMessage(
        token,
        chatId,
        messageId,
        messageText,
        "❌ <b>Payment Declined</b>",
      );
    }
  } catch (error) {
    console.error("Telegram payment callback failed:", error);
    try {
      await answerCallback(token, callbackQueryId, "Unable to process this action. Please check the admin dashboard.", true);
    } catch (answerError) {
      console.error("Unable to answer Telegram payment callback:", answerError);
    }
  }

  return Response.json({ ok: true });
}
