import ExcelJS from "exceljs";
import { buildStudioReport, parseStudioReportOptions } from "@/lib/studio-reports";
import { getAdminClient } from "@/lib/supabase/admin-auth";

const mmkFormat = '#,##0 "MMK"';

function styleHeader(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
  row.alignment = { vertical: "middle" };
  row.height = 22;
}

export async function GET(request: Request) {
  const { supabase, error } = await getAdminClient(request);
  if (error) return Response.json({ error: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });

  const url = new URL(request.url);
  let options;
  try {
    options = parseStudioReportOptions(
      url.searchParams.get("period"),
      url.searchParams.get("month"),
    );
  } catch (validationError) {
    return Response.json(
      { error: validationError instanceof Error ? validationError.message : "Invalid report period." },
      { status: 400 },
    );
  }

  try {
    const report = await buildStudioReport(supabase, options);
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "YEIN STUDIO";
    workbook.created = new Date();

    const summarySheet = workbook.addWorksheet("Summary");
    summarySheet.columns = [
      { header: "Metric", key: "metric", width: 34 },
      { header: "Value", key: "value", width: 24 },
    ];
    styleHeader(summarySheet.getRow(1));
    summarySheet.addRows([
      { metric: "Reporting Period", value: report.periodLabel },
      { metric: "Total Revenue", value: report.summary.total_revenue },
      { metric: "Total Collected", value: report.summary.total_collected },
      { metric: "Total Outstanding", value: report.summary.total_outstanding },
      { metric: "Filament Cost", value: report.summary.total_filament_cost },
      { metric: "Power & Wear Cost", value: report.summary.total_power_wear_cost },
      { metric: "Extra Cost", value: report.summary.total_extra_cost },
      { metric: "Failed Print Waste", value: report.summary.total_failed_waste },
      { metric: "Gross Profit", value: report.summary.gross_profit },
      { metric: "Operating Expenses", value: report.summary.total_operating_expenses },
      { metric: "Net Profit", value: report.summary.net_profit },
      { metric: "Stock Purchases (Cash-Out)", value: report.summary.total_stock_purchases },
      { metric: "Order Count", value: report.summary.order_count },
      { metric: "Completed Runs", value: report.summary.completed_runs },
      { metric: "Failed Runs", value: report.summary.failed_runs },
    ]);
    summarySheet.getCell(2, 2).numFmt = "@";
    for (let rowNumber = 3; rowNumber <= 13; rowNumber += 1) {
      summarySheet.getCell(rowNumber, 2).numFmt = mmkFormat;
    }
    const channelHeader = summarySheet.addRow([]);
    channelHeader.getCell(1).value = "Sales by Channel";
    styleHeader(channelHeader);
    summarySheet.addRow(["Source", "Order Count", "Revenue", "Net Profit"]);
    styleHeader(summarySheet.lastRow!);
    for (const source of report.summary.by_source) {
      const row = summarySheet.addRow([source.source, source.order_count, source.revenue, source.net_profit]);
      row.getCell(3).numFmt = mmkFormat;
      row.getCell(4).numFmt = mmkFormat;
    }
    const expenseHeader = summarySheet.addRow([]);
    expenseHeader.getCell(1).value = "Operating Expenses by Category";
    styleHeader(expenseHeader);
    summarySheet.addRow(["Category", "Count", "Total"]);
    styleHeader(summarySheet.lastRow!);
    for (const category of report.summary.expenses_by_category) {
      const row = summarySheet.addRow([category.category, category.count, category.total_mmk]);
      row.getCell(3).numFmt = mmkFormat;
    }
    summarySheet.views = [{ state: "frozen", ySplit: 1 }];

    const ordersSheet = workbook.addWorksheet("Orders");
    ordersSheet.columns = [
      { header: "Order Code", key: "order_code", width: 18 },
      { header: "Date (MMT)", key: "created_at_mmt", width: 24 },
      { header: "Source", key: "order_source", width: 14 },
      { header: "Customer", key: "customer_name", width: 26 },
      { header: "Phone", key: "customer_phone", width: 18 },
      { header: "Status", key: "status", width: 16 },
      { header: "Payment", key: "payment_status", width: 20 },
      { header: "Total", key: "total", width: 18 },
      { header: "Paid", key: "paid_amount", width: 18 },
      { header: "Balance", key: "balance_due", width: 18 },
      { header: "Actual Cost", key: "actual_cost", width: 18 },
      { header: "Net Profit", key: "net_profit", width: 18 },
    ];
    styleHeader(ordersSheet.getRow(1));
    for (const order of report.orders) {
      ordersSheet.addRow({
        order_code: order.order_code,
        created_at_mmt: order.created_at_mmt,
        order_source: order.order_source,
        customer_name: order.customer_name,
        customer_phone: order.customer_phone,
        status: order.status,
        payment_status: order.payment_status,
        total: order.total,
        paid_amount: order.paid_amount,
        balance_due: order.balance_due,
        actual_cost: order.actual_cost,
        net_profit: order.net_profit,
      });
    }
    for (let rowNumber = 2; rowNumber <= ordersSheet.rowCount; rowNumber += 1) {
      for (let columnNumber = 8; columnNumber <= 12; columnNumber += 1) {
        ordersSheet.getCell(rowNumber, columnNumber).numFmt = mmkFormat;
      }
    }
    ordersSheet.views = [{ state: "frozen", ySplit: 1 }];

    const expensesSheet = workbook.addWorksheet("Expenses");
    expensesSheet.columns = [
      { header: "Date", key: "expense_date", width: 16 },
      { header: "Category", key: "category", width: 20 },
      { header: "Title", key: "title", width: 32 },
      { header: "Vendor", key: "vendor", width: 24 },
      { header: "Amount (MMK)", key: "amount_mmk", width: 20 },
      { header: "In P&L", key: "include_in_pnl", width: 12 },
      { header: "Notes", key: "notes", width: 40 },
    ];
    styleHeader(expensesSheet.getRow(1));
    for (const expense of report.expenses) {
      const row = expensesSheet.addRow({
        expense_date: expense.expense_date,
        category: expense.category,
        title: expense.title,
        vendor: expense.vendor,
        amount_mmk: expense.amount_mmk,
        include_in_pnl: expense.include_in_pnl ? "Yes" : "No",
        notes: expense.notes,
      });
      row.getCell(5).numFmt = mmkFormat;
    }
    expensesSheet.views = [{ state: "frozen", ySplit: 1 }];

    const buffer = await workbook.xlsx.writeBuffer();
    const filePeriod = options.period === "month" ? options.month : options.period;
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Yein-Studio-Report-${filePeriod}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (reportError) {
    console.error("Unable to export admin studio report:", reportError);
    return Response.json({ error: "Unable to generate the Excel report." }, { status: 500 });
  }
}
