'use client';

import type {
  Activity,
  Appointment,
  Contract,
  ContractBoleto,
  ExpenseTransaction,
  Patient,
  ProfessionalPayout,
  StockItem,
  Transaction,
} from '@/lib/types';
import type { DateRange } from 'react-day-picker';
import { addDays, differenceInDays, format, isWithinInterval, startOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  formatCurrencyBRL,
  generateContractCycleDates,
  getRecurringKey,
  isRecurringCyclePaid,
  parseFirestoreDate,
} from '@/lib/recurring-utils';

export type DashboardExportScope = 'financial' | 'cashflow' | 'clinical' | 'all';

export interface DashboardExportPayload {
  filteredTransactions: Transaction[];
  allExpenses: ExpenseTransaction[];
  contracts: Contract[];
  boletos: ContractBoleto[];
  payouts: ProfessionalPayout[];
  appointments: Appointment[];
  patients: Patient[];
  stockItems: StockItem[];
  activities: Activity[];
  filterDate?: DateRange;
}

const SCOPE_LABELS: Record<DashboardExportScope, { title: string; slug: string }> = {
  financial: { title: 'Resumo Financeiro & Extrato', slug: 'resumo_financeiro' },
  cashflow: { title: 'Caixa, Margem & Compromissos', slug: 'caixa_compromissos' },
  clinical: { title: 'Clínico, Serviços & Operacional', slug: 'clinico_servicos_operacional' },
  all: { title: 'Relatório Gerencial Completo', slug: 'relatorio_gerencial_completo' },
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  pix: 'PIX',
  credit_card: 'Cartão de Crédito',
  debit_card: 'Cartão de Débito',
  cash: 'Dinheiro',
  insurance: 'Convênio',
  transfer: 'Transferência',
};

function formatPeriodLabel(filterDate?: DateRange): string {
  if (!filterDate?.from) return 'Todo o Período';
  const startStr = format(filterDate.from, 'dd/MM/yyyy', { locale: ptBR });
  if (!filterDate.to) return startStr;
  const endStr = format(filterDate.to, 'dd/MM/yyyy', { locale: ptBR });
  return `${startStr} a ${endStr}`;
}

function getCategoryLabel(t: Transaction): string {
  if (t.type === 'expense') {
    const exp = t as ExpenseTransaction;
    if (exp.fullCategoryPath?.category) return exp.fullCategoryPath.category;
  }
  return t.category || 'Sem categoria';
}

function getGroupLabel(t: Transaction): string {
  if (t.type === 'expense') {
    const exp = t as ExpenseTransaction;
    return exp.fullCategoryPath?.group || 'Geral';
  }
  return 'Receitas';
}

function normalizeServiceLabel(raw?: string): { key: string; label: string } {
  const cleaned = (raw || 'Sem nome').trim();
  const key = cleaned
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  return { key, label: cleaned };
}

async function loadLogoBase64(): Promise<{ dataUrl: string; rawBase64: string } | null> {
  try {
    const res = await fetch('/images/ethera-logo.png');
    if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        const comma = dataUrl.indexOf(',');
        if (!dataUrl || comma < 0) {
          resolve(null);
          return;
        }
        resolve({ dataUrl, rawBase64: dataUrl.slice(comma + 1) });
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

function computeAllAnalytics(payload: DashboardExportPayload) {
  const {
    filteredTransactions,
    allExpenses,
    contracts,
    boletos,
    payouts,
    appointments,
    patients,
    stockItems,
    activities,
    filterDate,
  } = payload;

  const today = startOfDay(new Date());

  const inRange = (dateVal: any): boolean => {
    if (!filterDate?.from) return true;
    const d = parseFirestoreDate(dateVal);
    if (d.getTime() <= 0) return false;
    const end =
      filterDate.to ||
      new Date(
        filterDate.from.getFullYear(),
        filterDate.from.getMonth(),
        filterDate.from.getDate(),
        23,
        59,
        59
      );
    return isWithinInterval(d, { start: filterDate.from, end });
  };

  // --- 1. FINANCEIRO ---
  let totalIncome = 0;
  let totalExpense = 0;
  let fixedExpense = 0;
  let variableExpense = 0;
  let unclassifiedExpense = 0;

  const expenseCategoryMap = new Map<string, { group: string; category: string; count: number; total: number }>();
  const paymentMethodMap = new Map<string, { method: string; count: number; total: number }>();

  filteredTransactions.forEach((t) => {
    const amt = Number(t.amount) || 0;
    if (t.type === 'income') {
      totalIncome += amt;
      const rawPm = ((t as any).paymentMethod || '').trim().toLowerCase();
      const pmLabel = PAYMENT_METHOD_LABELS[rawPm] || (rawPm ? rawPm.toUpperCase() : 'Não informado');
      const curPm = paymentMethodMap.get(pmLabel) || { method: pmLabel, count: 0, total: 0 };
      curPm.count += 1;
      curPm.total += amt;
      paymentMethodMap.set(pmLabel, curPm);
    } else {
      totalExpense += amt;
      const exp = t as ExpenseTransaction;
      if (exp.costType === 'fixed') fixedExpense += amt;
      else if (exp.costType === 'variable') variableExpense += amt;
      else unclassifiedExpense += amt;

      const group = getGroupLabel(t);
      const category = getCategoryLabel(t);
      const key = `${group}|||${category}`;
      const curCat = expenseCategoryMap.get(key) || { group, category, count: 0, total: 0 };
      curCat.count += 1;
      curCat.total += amt;
      expenseCategoryMap.set(key, curCat);
    }
  });

  const netResult = totalIncome - totalExpense;
  const netMarginPct = totalIncome > 0 ? (netResult / totalIncome) * 100 : 0;

  const expenseByCategory = Array.from(expenseCategoryMap.values())
    .map((item) => ({
      ...item,
      pct: totalExpense > 0 ? (item.total / totalExpense) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  const revenueByPaymentMethod = Array.from(paymentMethodMap.values())
    .map((item) => ({
      ...item,
      pct: totalIncome > 0 ? (item.total / totalIncome) * 100 : 0,
    }))
    .sort((a, b) => b.total - a.total);

  // --- 2. CAIXA & COMPROMISSOS ---
  const pendingPayouts = payouts.filter((p) => p.status === 'pending');
  const pendingPayoutsTotal = pendingPayouts.reduce((acc, p) => acc + (Number(p.payoutAmount) || 0), 0);
  const netAfterPendingPayouts = netResult - pendingPayoutsTotal;
  const projectedMarginPct = totalIncome > 0 ? (netAfterPendingPayouts / totalIncome) * 100 : 0;
  const fixedCoveragePct =
    fixedExpense > 0 ? Math.min(100, (totalIncome / fixedExpense) * 100) : totalIncome > 0 ? 100 : 0;
  const missingForBreakEven = Math.max(0, fixedExpense - totalIncome);

  const boletoMap = new Map<string, ContractBoleto>();
  boletos.forEach((b) => boletoMap.set(`${b.contractId}_${b.originalDueDate}`, b));

  const maxHorizon = addDays(today, 30);
  const upcomingBills: Array<{
    name: string;
    dueDate: Date;
    daysRemaining: number;
    amount: number;
    hasBoleto: boolean;
  }> = [];

  contracts
    .filter((c) => c.status === 'active' && c.paymentDueDate)
    .forEach((contract) => {
      const cycleDates = generateContractCycleDates(contract, maxHorizon);
      cycleDates.forEach((origDue) => {
        if (isRecurringCyclePaid(contract, origDue, allExpenses)) return;
        const key = getRecurringKey(contract.id, origDue);
        const boleto = boletoMap.get(key);
        const effDue = boleto?.dueDate
          ? startOfDay(parseFirestoreDate(boleto.dueDate))
          : startOfDay(origDue);
        const daysRemaining = differenceInDays(effDue, today);
        if (daysRemaining > 30) return;

        const effAmount =
          boleto?.amount !== undefined && boleto?.amount !== null
            ? Number(boleto.amount) || 0
            : Number(contract.amount) || 0;

        upcomingBills.push({
          name: contract.name,
          dueDate: effDue,
          daysRemaining,
          amount: effAmount,
          hasBoleto: Boolean(boleto),
        });
      });
    });

  upcomingBills.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());

  const sumBills = (arr: typeof upcomingBills) => arr.reduce((acc, b) => acc + b.amount, 0);
  const overdueBills = upcomingBills.filter((b) => b.daysRemaining < 0);
  const next7Bills = upcomingBills.filter((b) => b.daysRemaining >= 0 && b.daysRemaining <= 7);
  const next8to15Bills = upcomingBills.filter((b) => b.daysRemaining >= 8 && b.daysRemaining <= 15);
  const next16to30Bills = upcomingBills.filter((b) => b.daysRemaining >= 16 && b.daysRemaining <= 30);

  const cashflowBuckets = [
    { horizon: 'Em atraso', count: overdueBills.length, amount: sumBills(overdueBills) },
    { horizon: 'Próximos 7 dias', count: next7Bills.length, amount: sumBills(next7Bills) },
    { horizon: '8 a 15 dias', count: next8to15Bills.length, amount: sumBills(next8to15Bills) },
    { horizon: '16 a 30 dias', count: next16to30Bills.length, amount: sumBills(next16to30Bills) },
    {
      horizon: 'Repasses pendentes (Profissionais)',
      count: pendingPayouts.length,
      amount: pendingPayoutsTotal,
    },
  ];
  const totalCommitments30d = sumBills(upcomingBills) + pendingPayoutsTotal;

  // --- 3. CLÍNICO, SERVIÇOS & OPERACIONAL ---
  const filteredAppointments = appointments.filter((a) => inRange(a.startTime));
  const filteredPayouts = payouts.filter((p) => inRange(p.serviceDate));
  const newPatientsCount = patients.filter((p) => inRange(p.createdAt)).length;

  const finishedApps = filteredAppointments.filter((a) => a.status === 'finished');
  const cancelledApps = filteredAppointments.filter((a) => a.status === 'cancelled');
  const noShowApps = filteredAppointments.filter((a) => a.status === 'no_show');

  const payoutAmtByApp = new Map<string, number>();
  filteredPayouts.forEach((p) => {
    if (p.appointmentId && Number(p.serviceAmount) > 0) {
      payoutAmtByApp.set(p.appointmentId, Number(p.serviceAmount));
    }
  });

  // Serviços agregados
  type ServiceAgg = {
    name: string;
    finishedCount: number;
    totalScheduled: number;
    noShowOrCancel: number;
    totalRevenue: number;
    pricedCount: number;
    totalPayouts: number;
  };
  const serviceMap = new Map<string, ServiceAgg>();
  const getServiceAgg = (rawName?: string) => {
    const { key, label } = normalizeServiceLabel(rawName);
    let agg = serviceMap.get(key);
    if (!agg) {
      agg = {
        name: label,
        finishedCount: 0,
        totalScheduled: 0,
        noShowOrCancel: 0,
        totalRevenue: 0,
        pricedCount: 0,
        totalPayouts: 0,
      };
      serviceMap.set(key, agg);
    }
    return agg;
  };

  let totalServiceRevenue = 0;
  let totalPricedServices = 0;

  filteredAppointments.forEach((app) => {
    const agg = getServiceAgg(app.serviceName);
    agg.totalScheduled += 1;
    if (app.status === 'finished') {
      agg.finishedCount += 1;
      const val = Number(app.serviceValue) || payoutAmtByApp.get(app.id) || 0;
      if (val > 0) {
        agg.totalRevenue += val;
        agg.pricedCount += 1;
        totalServiceRevenue += val;
        totalPricedServices += 1;
      }
    } else if (app.status === 'no_show' || app.status === 'cancelled') {
      agg.noShowOrCancel += 1;
    }
  });

  filteredPayouts.forEach((p) => {
    const agg = getServiceAgg(p.serviceName);
    agg.totalPayouts += Number(p.payoutAmount) || 0;
    if (!p.appointmentId && p.role === 'execution') {
      agg.finishedCount += 1;
      agg.totalScheduled += 1;
      const val = Number(p.serviceAmount) || 0;
      if (val > 0) {
        agg.totalRevenue += val;
        agg.pricedCount += 1;
        totalServiceRevenue += val;
        totalPricedServices += 1;
      }
    }
  });

  const avgTicket = totalPricedServices > 0 ? totalServiceRevenue / totalPricedServices : 0;
  const lostRevenueEstimate = [...noShowApps, ...cancelledApps].reduce(
    (acc, a) => acc + (Number(a.serviceValue) || avgTicket || 0),
    0
  );
  const completionRate =
    filteredAppointments.length > 0 ? (finishedApps.length / filteredAppointments.length) * 100 : 0;
  const absenceRate =
    filteredAppointments.length > 0
      ? ((noShowApps.length + cancelledApps.length) / filteredAppointments.length) * 100
      : 0;

  const servicesSummary = Array.from(serviceMap.values())
    .map((s) => {
      const serviceTicket = s.pricedCount > 0 ? s.totalRevenue / s.pricedCount : 0;
      const clinicMargin = s.totalRevenue - s.totalPayouts;
      const marginPct = s.totalRevenue > 0 ? (clinicMargin / s.totalRevenue) * 100 : 0;
      const noShowRate = s.totalScheduled > 0 ? (s.noShowOrCancel / s.totalScheduled) * 100 : 0;
      return {
        ...s,
        avgTicket: serviceTicket,
        clinicMargin,
        marginPct,
        noShowRate,
      };
    })
    .sort((a, b) => b.finishedCount - a.finishedCount || b.totalRevenue - a.totalRevenue);

  // Profissionais agregados
  const profMap = new Map<
    string,
    {
      name: string;
      executions: number;
      sales: number;
      grossRevenue: number;
      totalPayout: number;
      pendingPayout: number;
    }
  >();
  const getProfAgg = (id: string, name: string) => {
    let agg = profMap.get(id);
    if (!agg) {
      agg = {
        name: name || 'Profissional',
        executions: 0,
        sales: 0,
        grossRevenue: 0,
        totalPayout: 0,
        pendingPayout: 0,
      };
      profMap.set(id, agg);
    }
    return agg;
  };
  const countedApps = new Set<string>();
  filteredPayouts.forEach((p) => {
    const agg = getProfAgg(p.professionalId, p.professionalName);
    if (p.role === 'execution') {
      agg.executions += 1;
      agg.grossRevenue += Number(p.serviceAmount) || 0;
      if (p.appointmentId) countedApps.add(p.appointmentId);
    } else {
      agg.sales += 1;
    }
    agg.totalPayout += Number(p.payoutAmount) || 0;
    if (p.status === 'pending') agg.pendingPayout += Number(p.payoutAmount) || 0;
  });
  finishedApps
    .filter((a) => a.professionalId && !countedApps.has(a.id))
    .forEach((a) => {
      const agg = getProfAgg(a.professionalId, a.professionalName);
      agg.executions += 1;
      agg.grossRevenue += Number(a.serviceValue) || 0;
    });

  const professionalsSummary = Array.from(profMap.values())
    .map((p) => ({ ...p, clinicMargin: p.grossRevenue - p.totalPayout }))
    .sort((a, b) => b.grossRevenue - a.grossRevenue || b.executions - a.executions);

  // Estoque & Validade
  const stockAlerts: Array<{
    name: string;
    category: string;
    alertType: string;
    qtyInfo: string;
    expiryInfo: string;
  }> = [];

  stockItems.forEach((item) => {
    const isLow = item.quantity <= item.minQuantity;
    const exp = item.expiryDate ? startOfDay(parseFirestoreDate(item.expiryDate)) : null;
    const daysLeft = exp && exp.getTime() > 0 ? differenceInDays(exp, today) : null;
    const isExpiring = daysLeft !== null && daysLeft <= 60;

    if (isLow || isExpiring) {
      const reasons: string[] = [];
      if (isLow) reasons.push(item.quantity === 0 ? 'Sem Estoque' : 'Estoque Baixo');
      if (isExpiring && daysLeft !== null) {
        reasons.push(daysLeft < 0 ? `Vencido (${Math.abs(daysLeft)}d)` : `Vence em ${daysLeft}d`);
      }
      stockAlerts.push({
        name: item.name,
        category: item.category || '-',
        alertType: reasons.join(' • '),
        qtyInfo: `${item.quantity} / mín. ${item.minQuantity} ${item.unit}`,
        expiryInfo: exp && exp.getTime() > 0 ? format(exp, 'dd/MM/yyyy') : '-',
      });
    }
  });

  const overdueActivitiesCount = activities.filter((act) => {
    if (act.status === 'completed') return false;
    if (act.priority === 'urgent') return true;
    if (!act.deadline) return false;
    const d = startOfDay(parseFirestoreDate(act.deadline));
    return d.getTime() > 0 && differenceInDays(d, today) < 0;
  }).length;

  return {
    periodLabel: formatPeriodLabel(filterDate),
    generatedAt: format(new Date(), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR }),
    fileDate: format(new Date(), 'yyyy-MM-dd'),
    financial: {
      totalIncome,
      totalExpense,
      fixedExpense,
      variableExpense,
      unclassifiedExpense,
      netResult,
      netMarginPct,
      expenseByCategory,
      revenueByPaymentMethod,
      transactions: filteredTransactions,
    },
    cashflow: {
      pendingPayoutsTotal,
      pendingPayoutsCount: pendingPayouts.length,
      netAfterPendingPayouts,
      projectedMarginPct,
      fixedCoveragePct,
      missingForBreakEven,
      totalCommitments30d,
      cashflowBuckets,
      upcomingBills,
      overdueActivitiesCount,
    },
    clinical: {
      totalScheduled: filteredAppointments.length,
      finishedCount: finishedApps.length,
      cancelledCount: cancelledApps.length,
      noShowCount: noShowApps.length,
      completionRate,
      absenceRate,
      avgTicket,
      lostRevenueEstimate,
      newPatientsCount,
      totalPatientsCount: patients.length,
      servicesSummary,
      professionalsSummary,
      stockAlerts,
    },
  };
}

// =============================================================================
// 1. EXPORTAR PDF EXECUTIVO COM LOGO ETHERA
// =============================================================================
export async function exportDashboardToPDF(
  payload: DashboardExportPayload,
  scope: DashboardExportScope
): Promise<void> {
  const [{ jsPDF }, autoTableModule, logo] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
    loadLogoBase64(),
  ]);
  const autoTable = autoTableModule.default;

  const analytics = computeAllAnalytics(payload);
  const scopeMeta = SCOPE_LABELS[scope];

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;

  const COLORS = {
    headerBg: [46, 26, 71] as [number, number, number], // #2E1A47 Deep Purple Ethera
    primary: [103, 58, 183] as [number, number, number], // #673AB7
    teal: [13, 148, 136] as [number, number, number], // #0D9488
    emerald: [5, 150, 105] as [number, number, number], // #059669
    rose: [225, 29, 72] as [number, number, number], // #E11D48
    amber: [217, 119, 6] as [number, number, number], // #D97706
    slateDark: [30, 41, 59] as [number, number, number],
    slateMuted: [100, 116, 139] as [number, number, number],
    cardBg: [248, 250, 252] as [number, number, number],
    border: [226, 232, 240] as [number, number, number],
  };

  // Cabeçalho Executivo na Página 1
  const drawHeroHeader = () => {
    doc.setFillColor(...COLORS.headerBg);
    doc.rect(0, 0, pageWidth, 32, 'F');
    // Faixa verde-água de destaque
    doc.setFillColor(...COLORS.teal);
    doc.rect(0, 32, pageWidth, 1.6, 'F');

    let textStartX = marginX;
    if (logo?.dataUrl) {
      try {
        doc.addImage(logo.dataUrl, 'PNG', marginX, 6.5, 19, 19);
        textStartX = marginX + 23;
      } catch {
        // Segue sem imagem se houver erro inesperado
      }
    }

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(17);
    doc.text('ETHERA', textStartX, 15);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    doc.setTextColor(177, 216, 196); // #B1D8C4
    doc.text(`Painel Gerencial  •  ${scopeMeta.title}`, textStartX, 22.5);

    // Período e emissão à direita
    doc.setFontSize(8.5);
    doc.setTextColor(226, 232, 240);
    doc.text(`Período: ${analytics.periodLabel}`, pageWidth - marginX, 14, { align: 'right' });
    doc.text(`Emitido em: ${analytics.generatedAt}`, pageWidth - marginX, 20.5, { align: 'right' });
  };

  let cursorY = 40;

  const ensureSpace = (neededMm: number) => {
    if (cursorY + neededMm > pageHeight - 18) {
      doc.addPage();
      cursorY = 18;
    }
  };

  const drawSectionTitle = (title: string, subtitle?: string) => {
    ensureSpace(16);
    doc.setFillColor(...COLORS.primary);
    doc.rect(marginX, cursorY - 4, 2.2, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...COLORS.slateDark);
    doc.text(title, marginX + 5, cursorY);
    if (subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.slateMuted);
      doc.text(subtitle, marginX + 5, cursorY + 4.5);
      cursorY += 9;
    } else {
      cursorY += 5.5;
    }
  };

  const drawKpiRow = (
    cards: Array<{ label: string; value: string; sub?: string; accent: [number, number, number] }>
  ) => {
    ensureSpace(24);
    const gap = 3.5;
    const cardW = (contentWidth - gap * (cards.length - 1)) / cards.length;
    const cardH = 20;

    cards.forEach((c, idx) => {
      const x = marginX + idx * (cardW + gap);
      doc.setFillColor(...COLORS.cardBg);
      doc.setDrawColor(...COLORS.border);
      doc.setLineWidth(0.3);
      doc.roundedRect(x, cursorY, cardW, cardH, 2.2, 2.2, 'FD');

      // Barra superior colorida
      doc.setFillColor(...c.accent);
      doc.rect(x + 0.5, cursorY, cardW - 1, 1.3, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.8);
      doc.setTextColor(...COLORS.slateMuted);
      doc.text(c.label.toUpperCase(), x + 3, cursorY + 5.8);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11.5);
      doc.setTextColor(...c.accent);
      doc.text(c.value, x + 3, cursorY + 12.6);

      if (c.sub) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(...COLORS.slateMuted);
        doc.text(c.sub, x + 3, cursorY + 17.5, { maxWidth: cardW - 6 });
      }
    });

    cursorY += cardH + 7;
  };

  const renderTable = (
    head: string[][],
    body: (string | number)[][],
    headerColor: [number, number, number] = COLORS.primary,
    columnStyles?: Record<number, any>
  ) => {
    ensureSpace(22);
    autoTable(doc, {
      startY: cursorY,
      head,
      body,
      margin: { left: marginX, right: marginX, bottom: 18 },
      styles: {
        fontSize: 7.8,
        cellPadding: 2.3,
        textColor: COLORS.slateDark,
        lineColor: COLORS.border,
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: headerColor,
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 8,
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles,
    });
    cursorY = ((doc as any).lastAutoTable?.finalY ?? cursorY) + 8;
  };

  drawHeroHeader();

  // ================= SEÇÃO 1: FINANCEIRO =================
  if (scope === 'financial' || scope === 'all') {
    const f = analytics.financial;
    drawSectionTitle(
      '1. Resumo Financeiro',
      'Consolidado de receitas recebidas, despesas pagas, margem e extrato do período.'
    );
    drawKpiRow([
      {
        label: 'Receita Total',
        value: formatCurrencyBRL(f.totalIncome),
        sub: `${f.transactions.filter((t) => t.type === 'income').length} entrada(s)`,
        accent: COLORS.emerald,
      },
      {
        label: 'Despesas Pagas',
        value: formatCurrencyBRL(f.totalExpense),
        sub: `${f.transactions.filter((t) => t.type === 'expense').length} saída(s)`,
        accent: COLORS.rose,
      },
      {
        label: 'Resultado Líquido',
        value: formatCurrencyBRL(f.netResult),
        sub: f.netResult >= 0 ? 'Superávit no período' : 'Déficit no período',
        accent: f.netResult >= 0 ? COLORS.emerald : COLORS.rose,
      },
      {
        label: 'Margem Líquida',
        value: `${f.netMarginPct.toFixed(1)}%`,
        sub: `Fixos: ${formatCurrencyBRL(f.fixedExpense)}`,
        accent: COLORS.primary,
      },
    ]);

    if (f.expenseByCategory.length > 0) {
      drawSectionTitle('Despesas por Categoria');
      renderTable(
        [['Grupo', 'Categoria', 'Qtd.', 'Total Pago', '% Despesas']],
        f.expenseByCategory.map((c) => [
          c.group,
          c.category,
          c.count,
          formatCurrencyBRL(c.total),
          `${c.pct.toFixed(1)}%`,
        ]),
        COLORS.primary,
        {
          2: { halign: 'center' },
          3: { halign: 'right', fontStyle: 'bold' },
          4: { halign: 'right' },
        }
      );
    }

    drawSectionTitle(
      'Extrato Geral de Transações',
      `${f.transactions.length} lançamento(s) registrados no período.`
    );
    if (f.transactions.length > 0) {
      renderTable(
        [['Data', 'Situação', 'Descrição', 'Categoria', 'Responsável', 'Valor']],
        f.transactions.slice(0, 150).map((t) => {
          const isIncome = t.type === 'income';
          return [
            format(parseFirestoreDate(t.date), 'dd/MM/yyyy'),
            isIncome ? 'Recebido' : 'Pago',
            t.description,
            getCategoryLabel(t),
            t.createdByName || '-',
            `${isIncome ? '+' : '-'} ${formatCurrencyBRL(Number(t.amount) || 0)}`,
          ];
        }),
        COLORS.headerBg,
        {
          0: { cellWidth: 20 },
          1: { cellWidth: 19 },
          5: { halign: 'right', fontStyle: 'bold', cellWidth: 28 },
        }
      );
    } else {
      ensureSpace(10);
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.slateMuted);
      doc.text('Nenhuma transação registrada no período selecionado.', marginX, cursorY);
      cursorY += 8;
    }
  }

  // ================= SEÇÃO 2: CAIXA & COMPROMISSOS =================
  if (scope === 'cashflow' || scope === 'all') {
    if (scope === 'all') {
      doc.addPage();
      cursorY = 18;
    }
    const f = analytics.financial;
    const cf = analytics.cashflow;

    drawSectionTitle(
      scope === 'all' ? '2. Caixa & Compromissos' : 'Caixa, Margem Real & Compromissos',
      'Saúde financeira projetada, cobertura de custo fixo, previsão 30 dias e formas de recebimento.'
    );
    drawKpiRow([
      {
        label: 'Lucro Pós-Repasses',
        value: formatCurrencyBRL(cf.netAfterPendingPayouts),
        sub: `Margem projetada: ${cf.projectedMarginPct.toFixed(1)}%`,
        accent: cf.netAfterPendingPayouts >= 0 ? COLORS.emerald : COLORS.rose,
      },
      {
        label: 'Cobertura Fixos',
        value: `${cf.fixedCoveragePct.toFixed(0)}%`,
        sub:
          cf.missingForBreakEven === 0
            ? 'Ponto de equilíbrio atingido'
            : `Faltam ${formatCurrencyBRL(cf.missingForBreakEven)}`,
        accent: COLORS.teal,
      },
      {
        label: 'Compromissos (30d)',
        value: formatCurrencyBRL(cf.totalCommitments30d),
        sub: `${cf.upcomingBills.length} conta(s) + ${cf.pendingPayoutsCount} repasse(s)`,
        accent: COLORS.amber,
      },
      {
        label: 'Repasses Pendentes',
        value: formatCurrencyBRL(cf.pendingPayoutsTotal),
        sub: `${cf.pendingPayoutsCount} lançamento(s) a pagar`,
        accent: COLORS.primary,
      },
    ]);

    drawSectionTitle('Previsão de Saídas — Próximos 30 Dias');
    renderTable(
      [['Horizonte', 'Quantidade', 'Valor Previsto']],
      cf.cashflowBuckets.map((b) => [b.horizon, b.count, formatCurrencyBRL(b.amount)]),
      COLORS.teal,
      {
        1: { halign: 'center' },
        2: { halign: 'right', fontStyle: 'bold' },
      }
    );

    if (cf.upcomingBills.length > 0) {
      drawSectionTitle('Próximas Contas e Boletos em Aberto');
      renderTable(
        [['Contrato / Conta', 'Vencimento', 'Boleto', 'Situação', 'Valor']],
        cf.upcomingBills.map((b) => [
          b.name,
          format(b.dueDate, 'dd/MM/yyyy'),
          b.hasBoleto ? 'Anexado' : 'Sem boleto',
          b.daysRemaining < 0
            ? `Vencido há ${Math.abs(b.daysRemaining)}d`
            : b.daysRemaining === 0
              ? 'Vence hoje'
              : `Em ${b.daysRemaining}d`,
          b.amount > 0 ? formatCurrencyBRL(b.amount) : 'Variável',
        ]),
        COLORS.headerBg,
        {
          1: { halign: 'center' },
          2: { halign: 'center' },
          4: { halign: 'right', fontStyle: 'bold' },
        }
      );
    }

    drawSectionTitle('Custos Fixos vs. Variáveis');
    renderTable(
      [['Classificação', 'Total Pago', '% das Despesas']],
      [
        [
          'Custos Fixos',
          formatCurrencyBRL(f.fixedExpense),
          `${f.totalExpense > 0 ? ((f.fixedExpense / f.totalExpense) * 100).toFixed(1) : '0.0'}%`,
        ],
        [
          'Custos Variáveis',
          formatCurrencyBRL(f.variableExpense),
          `${f.totalExpense > 0 ? ((f.variableExpense / f.totalExpense) * 100).toFixed(1) : '0.0'}%`,
        ],
        ...(f.unclassifiedExpense > 0
          ? [
              [
                'Não Classificado',
                formatCurrencyBRL(f.unclassifiedExpense),
                `${f.totalExpense > 0 ? ((f.unclassifiedExpense / f.totalExpense) * 100).toFixed(1) : '0.0'}%`,
              ],
            ]
          : []),
      ],
      COLORS.primary,
      { 1: { halign: 'right', fontStyle: 'bold' }, 2: { halign: 'right' } }
    );

    if (f.revenueByPaymentMethod.length > 0) {
      drawSectionTitle('Receitas por Forma de Pagamento');
      renderTable(
        [['Forma de Pagamento', 'Qtd.', 'Total Recebido', '% Receitas']],
        f.revenueByPaymentMethod.map((pm) => [
          pm.method,
          pm.count,
          formatCurrencyBRL(pm.total),
          `${pm.pct.toFixed(1)}%`,
        ]),
        COLORS.teal,
        {
          1: { halign: 'center' },
          2: { halign: 'right', fontStyle: 'bold' },
          3: { halign: 'right' },
        }
      );
    }
  }

  // ================= SEÇÃO 3: CLÍNICO, SERVIÇOS & OPERACIONAL =================
  if (scope === 'clinical' || scope === 'all') {
    if (scope === 'all') {
      doc.addPage();
      cursorY = 18;
    }
    const cl = analytics.clinical;

    drawSectionTitle(
      scope === 'all' ? '3. Clínico, Serviços & Operacional' : 'Clínico, Serviços & Operacional',
      'Ranking de procedimentos, rentabilidade por profissional, faltas (No-Show) e alertas de estoque.'
    );
    drawKpiRow([
      {
        label: 'Atendimentos',
        value: String(cl.finishedCount),
        sub: `${cl.completionRate.toFixed(0)}% de ${cl.totalScheduled} agend.`,
        accent: COLORS.emerald,
      },
      {
        label: 'Ticket Médio',
        value: formatCurrencyBRL(cl.avgTicket),
        sub: 'Por serviço realizado',
        accent: COLORS.primary,
      },
      {
        label: 'Faltas / Cancel.',
        value: `${cl.absenceRate.toFixed(1)}%`,
        sub: `${cl.noShowCount} faltas • Est. ${formatCurrencyBRL(cl.lostRevenueEstimate)}`,
        accent: COLORS.rose,
      },
      {
        label: 'Novos Pacientes',
        value: String(cl.newPatientsCount),
        sub: `Base total: ${cl.totalPatientsCount}`,
        accent: COLORS.teal,
      },
    ]);

    drawSectionTitle(
      'Inteligência de Serviços & Procedimentos',
      'Ordenado por volume de atendimentos realizados (inclui ticket médio, faturamento, repasses e margem).'
    );
    if (cl.servicesSummary.length > 0) {
      renderTable(
        [
          [
            'Serviço',
            'Realiz.',
            'Faltas',
            'Ticket Médio',
            'Faturamento',
            'Repasses',
            'Margem Clínica',
          ],
        ],
        cl.servicesSummary.map((s) => [
          s.name,
          s.finishedCount,
          `${s.noShowOrCancel} (${s.noShowRate.toFixed(0)}%)`,
          s.avgTicket > 0 ? formatCurrencyBRL(s.avgTicket) : '-',
          formatCurrencyBRL(s.totalRevenue),
          formatCurrencyBRL(s.totalPayouts),
          `${formatCurrencyBRL(s.clinicMargin)} (${s.marginPct.toFixed(0)}%)`,
        ]),
        COLORS.primary,
        {
          1: { halign: 'center' },
          2: { halign: 'center' },
          3: { halign: 'right' },
          4: { halign: 'right', fontStyle: 'bold' },
          5: { halign: 'right' },
          6: { halign: 'right', fontStyle: 'bold' },
        }
      );
    } else {
      ensureSpace(10);
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.slateMuted);
      doc.text('Nenhum serviço encontrado no período selecionado.', marginX, cursorY);
      cursorY += 8;
    }

    drawSectionTitle('Desempenho & Rentabilidade por Profissional');
    if (cl.professionalsSummary.length > 0) {
      renderTable(
        [['Profissional', 'Atend.', 'Vendas', 'Faturamento', 'Repasses', 'Margem Clínica']],
        cl.professionalsSummary.map((p) => [
          p.name,
          p.executions,
          p.sales,
          formatCurrencyBRL(p.grossRevenue),
          formatCurrencyBRL(p.totalPayout),
          formatCurrencyBRL(p.clinicMargin),
        ]),
        COLORS.teal,
        {
          1: { halign: 'center' },
          2: { halign: 'center' },
          3: { halign: 'right' },
          4: { halign: 'right' },
          5: { halign: 'right', fontStyle: 'bold' },
        }
      );
    }

    drawSectionTitle('Alertas de Estoque Crítico & Validade (60 dias)');
    if (cl.stockAlerts.length > 0) {
      renderTable(
        [['Insumo', 'Categoria', 'Alerta', 'Quantidade / Mín.', 'Validade']],
        cl.stockAlerts.map((a) => [a.name, a.category, a.alertType, a.qtyInfo, a.expiryInfo]),
        COLORS.amber,
        { 4: { halign: 'center' } }
      );
    } else {
      ensureSpace(10);
      doc.setFontSize(8.5);
      doc.setTextColor(...COLORS.slateMuted);
      doc.text('Nenhum insumo com estoque crítico ou próximo do vencimento.', marginX, cursorY);
      cursorY += 8;
    }
  }

  // Rodapé numerado em todas as páginas
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(...COLORS.border);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 12, pageWidth - marginX, pageHeight - 12);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...COLORS.slateMuted);
    doc.text(
      `Ethera • Gestão Inteligente de Clínicas • ${scopeMeta.title}`,
      marginX,
      pageHeight - 7.5
    );
    doc.text(`Página ${i} de ${totalPages}`, pageWidth - marginX, pageHeight - 7.5, {
      align: 'right',
    });
  }

  doc.save(`ethera_${scopeMeta.slug}_${analytics.fileDate}.pdf`);
}

// =============================================================================
// 2. EXPORTAR EXCEL (.XLSX) ESTILIZADO COM LOGO ETHERA
// =============================================================================
export async function exportDashboardToExcel(
  payload: DashboardExportPayload,
  scope: DashboardExportScope
): Promise<void> {
  const [ExcelJSModule, logo] = await Promise.all([import('exceljs'), loadLogoBase64()]);
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

  const analytics = computeAllAnalytics(payload);
  const scopeMeta = SCOPE_LABELS[scope];

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Ethera';
  workbook.created = new Date();

  let logoImageId: number | null = null;
  if (logo?.rawBase64) {
    try {
      logoImageId = workbook.addImage({
        base64: logo.rawBase64,
        extension: 'png',
      });
    } catch {
      logoImageId = null;
    }
  }

  const CURRENCY_FMT = '"R$" #,##0.00';
  const PCT_FMT = '0.0%';

  const addBrandedHeader = (ws: any, sheetTitle: string, colCount: number) => {
    ws.views = [{ showGridLines: true }];

    const lastColLetter = ws.getColumn(Math.max(colCount, 4)).letter;

    // Faixa roxa superior (linhas 1 a 3)
    ws.getRow(1).height = 24;
    ws.getRow(2).height = 20;
    ws.getRow(3).height = 8;

    for (let r = 1; r <= 2; r++) {
      for (let c = 1; c <= Math.max(colCount, 4); c++) {
        ws.getCell(r, c).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FF2E1A47' },
        };
      }
    }
    // Faixa fina verde-água na linha 3
    for (let c = 1; c <= Math.max(colCount, 4); c++) {
      ws.getCell(3, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF0D9488' },
      };
    }

    if (logoImageId !== null) {
      ws.addImage(logoImageId, {
        tl: { col: 0.15, row: 0.15 },
        ext: { width: 46, height: 46 },
      });
    }

    ws.mergeCells(`B1:${lastColLetter}1`);
    const titleCell = ws.getCell('B1');
    titleCell.value = `ETHERA  •  ${sheetTitle}`;
    titleCell.font = { name: 'Calibri', size: 15, bold: true, color: { argb: 'FFFFFFFF' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };

    ws.mergeCells(`B2:${lastColLetter}2`);
    const subCell = ws.getCell('B2');
    subCell.value = `Período: ${analytics.periodLabel}   |   Emitido em: ${analytics.generatedAt}`;
    subCell.font = { name: 'Calibri', size: 10, color: { argb: 'FFB1D8C4' } };
    subCell.alignment = { vertical: 'middle', horizontal: 'left' };

    return 5; // próxima linha livre
  };

  const styleSectionBanner = (ws: any, rowIdx: number, text: string, colCount: number, argb = 'FFEDE9FE') => {
    const lastColLetter = ws.getColumn(Math.max(colCount, 4)).letter;
    ws.mergeCells(`A${rowIdx}:${lastColLetter}${rowIdx}`);
    const cell = ws.getCell(rowIdx, 1);
    cell.value = text;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF2E1A47' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
    ws.getRow(rowIdx).height = 22;
    return rowIdx + 1;
  };

  const addStyledTable = (
    ws: any,
    startRow: number,
    headers: string[],
    rows: any[][],
    colFormats?: Record<number, { numFmt?: string; align?: 'left' | 'center' | 'right'; bold?: boolean }>,
    headerArgb = 'FF5B2E91'
  ) => {
    const headerRow = ws.getRow(startRow);
    headerRow.height = 22;
    headers.forEach((h, i) => {
      const cell = headerRow.getCell(i + 1);
      cell.value = h;
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerArgb } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colFormats?.[i]?.align || 'left',
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FF0D9488' } },
      };
    });

    let r = startRow + 1;
    rows.forEach((dataRow, idx) => {
      const row = ws.getRow(r);
      row.height = 19;
      const isZebra = idx % 2 === 1;
      dataRow.forEach((val, cIdx) => {
        const cell = row.getCell(cIdx + 1);
        cell.value = val;
        const fmt = colFormats?.[cIdx];
        cell.font = {
          name: 'Calibri',
          size: 10,
          bold: Boolean(fmt?.bold),
          color: { argb: 'FF1E293B' },
        };
        if (fmt?.numFmt) cell.numFmt = fmt.numFmt;
        cell.alignment = { vertical: 'middle', horizontal: fmt?.align || 'left' };
        if (isZebra) {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
        }
        cell.border = {
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
      r++;
    });

    return r + 1;
  };

  const autoFitColumns = (ws: any, minWidths: number[] = []) => {
    ws.columns.forEach((col: any, idx: number) => {
      let maxLen = minWidths[idx] || 12;
      col.eachCell({ includeEmpty: false }, (cell: any) => {
        if (cell.row <= 3) return;
        const val = cell.value !== null && cell.value !== undefined ? String(cell.value) : '';
        if (val.length + 3 > maxLen) maxLen = Math.min(48, val.length + 3);
      });
      col.width = Math.max(maxLen, idx === 0 ? 14 : 12);
    });
  };

  // ================= ABAS FINANCEIRO =================
  if (scope === 'financial' || scope === 'all') {
    const f = analytics.financial;
    const wsFin = workbook.addWorksheet('Resumo Financeiro');
    let row = addBrandedHeader(wsFin, 'Resumo Financeiro', 5);

    row = styleSectionBanner(wsFin, row, 'Indicadores Financeiros do Período', 5);
    row = addStyledTable(
      wsFin,
      row,
      ['Indicador', 'Valor', 'Observação'],
      [
        ['Receita Total (Recebido)', f.totalIncome, 'Entradas confirmadas no período'],
        ['Despesas Totais (Pago)', f.totalExpense, 'Saídas pagas no período'],
        ['Custos Fixos', f.fixedExpense, 'Despesas classificadas como fixas'],
        ['Custos Variáveis', f.variableExpense, 'Despesas classificadas como variáveis'],
        ['Resultado Líquido', f.netResult, f.netResult >= 0 ? 'Superávit' : 'Déficit'],
        ['Margem Líquida', f.netMarginPct / 100, 'Lucro Líquido / Receita Total'],
      ],
      {
        0: { bold: true },
        1: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
      }
    );
    // Ajusta formato percentual da última linha (Margem Líquida)
    wsFin.getCell(row - 2, 2).numFmt = PCT_FMT;

    row = styleSectionBanner(wsFin, row, 'Despesas por Categoria', 5);
    row = addStyledTable(
      wsFin,
      row,
      ['Grupo', 'Categoria', 'Qtd.', 'Total Pago', '% das Despesas'],
      f.expenseByCategory.map((c) => [c.group, c.category, c.count, c.total, c.pct / 100]),
      {
        2: { align: 'center' },
        3: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
        4: { align: 'right', numFmt: PCT_FMT },
      },
      'FF0D9488'
    );
    autoFitColumns(wsFin, [24, 24, 12, 18, 16]);

    // Aba Extrato Geral
    const wsExt = workbook.addWorksheet('Extrato Geral');
    let extRow = addBrandedHeader(wsExt, 'Extrato Geral de Transações', 8);
    extRow = addStyledTable(
      wsExt,
      extRow,
      ['Data', 'Situação', 'Descrição', 'Grupo', 'Categoria', 'Custo', 'Valor', 'Responsável'],
      f.transactions.map((t) => {
        const isIncome = t.type === 'income';
        const exp = !isIncome ? (t as ExpenseTransaction) : null;
        return [
          format(parseFirestoreDate(t.date), 'dd/MM/yyyy'),
          isIncome ? 'Recebido' : 'Pago',
          t.description,
          getGroupLabel(t),
          getCategoryLabel(t),
          isIncome ? '-' : exp?.costType === 'fixed' ? 'Fixo' : 'Variável',
          isIncome ? Number(t.amount) || 0 : -(Number(t.amount) || 0),
          t.createdByName || '-',
        ];
      }),
      {
        0: { align: 'center' },
        1: { align: 'center', bold: true },
        5: { align: 'center' },
        6: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
      }
    );
    autoFitColumns(wsExt, [14, 14, 34, 20, 22, 12, 18, 18]);
  }

  // ================= ABAS CAIXA & COMPROMISSOS =================
  if (scope === 'cashflow' || scope === 'all') {
    const f = analytics.financial;
    const cf = analytics.cashflow;

    const wsCash = workbook.addWorksheet('Caixa e Compromissos');
    let row = addBrandedHeader(wsCash, 'Caixa, Margem Real & Compromissos', 5);

    row = styleSectionBanner(wsCash, row, 'Saúde Financeira & Break-even', 5);
    row = addStyledTable(
      wsCash,
      row,
      ['Indicador', 'Valor', 'Detalhe'],
      [
        ['Resultado Realizado', f.netResult, `Margem realizada: ${f.netMarginPct.toFixed(1)}%`],
        ['Repasses Pendentes (Profissionais)', cf.pendingPayoutsTotal, `${cf.pendingPayoutsCount} item(ns) a pagar`],
        ['Lucro Projetado (após Repasses)', cf.netAfterPendingPayouts, `Margem projetada: ${cf.projectedMarginPct.toFixed(1)}%`],
        ['Cobertura de Custos Fixos', cf.fixedCoveragePct / 100, cf.missingForBreakEven === 0 ? 'Ponto de equilíbrio atingido' : `Faltam ${formatCurrencyBRL(cf.missingForBreakEven)}`],
        ['Total Compromissos (30d + Repasses)', cf.totalCommitments30d, `${cf.upcomingBills.length} conta(s)/boleto(s) + repasses`],
      ],
      {
        0: { bold: true },
        1: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
      }
    );
    wsCash.getCell(row - 3, 2).numFmt = PCT_FMT;

    row = styleSectionBanner(wsCash, row, 'Previsão de Saídas — Próximos 30 Dias', 5);
    row = addStyledTable(
      wsCash,
      row,
      ['Horizonte', 'Quantidade', 'Valor Previsto'],
      cf.cashflowBuckets.map((b) => [b.horizon, b.count, b.amount]),
      {
        1: { align: 'center' },
        2: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
      },
      'FF0D9488'
    );

    if (f.revenueByPaymentMethod.length > 0) {
      row = styleSectionBanner(wsCash, row, 'Receitas por Forma de Pagamento', 5);
      row = addStyledTable(
        wsCash,
        row,
        ['Forma de Pagamento', 'Qtd.', 'Total Recebido', '% Receitas'],
        f.revenueByPaymentMethod.map((pm) => [pm.method, pm.count, pm.total, pm.pct / 100]),
        {
          1: { align: 'center' },
          2: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
          3: { align: 'right', numFmt: PCT_FMT },
        }
      );
    }
    autoFitColumns(wsCash, [32, 18, 22, 16, 14]);

    // Aba Contas e Boletos
    const wsBills = workbook.addWorksheet('Contas e Boletos 30d');
    let bRow = addBrandedHeader(wsBills, 'Contas e Boletos em Aberto (30 Dias)', 5);
    bRow = addStyledTable(
      wsBills,
      bRow,
      ['Contrato / Conta', 'Vencimento', 'Boleto', 'Situação', 'Valor'],
      cf.upcomingBills.map((b) => [
        b.name,
        format(b.dueDate, 'dd/MM/yyyy'),
        b.hasBoleto ? 'Anexado' : 'Sem boleto',
        b.daysRemaining < 0
          ? `Vencido há ${Math.abs(b.daysRemaining)}d`
          : b.daysRemaining === 0
            ? 'Vence hoje'
            : `Em ${b.daysRemaining}d`,
        b.amount,
      ]),
      {
        1: { align: 'center' },
        2: { align: 'center' },
        4: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
      }
    );
    autoFitColumns(wsBills, [30, 14, 14, 18, 18]);
  }

  // ================= ABAS CLÍNICO, SERVIÇOS & OPERACIONAL =================
  if (scope === 'clinical' || scope === 'all') {
    const cl = analytics.clinical;

    // Aba Serviços & Procedimentos
    const wsSrv = workbook.addWorksheet('Servicos e Procedimentos');
    let row = addBrandedHeader(wsSrv, 'Inteligência de Serviços & Procedimentos', 8);

    row = styleSectionBanner(wsSrv, row, 'Indicadores Clínicos do Período', 8);
    row = addStyledTable(
      wsSrv,
      row,
      ['Indicador', 'Valor', 'Detalhe'],
      [
        ['Atendimentos Realizados', cl.finishedCount, `${cl.completionRate.toFixed(1)}% de ${cl.totalScheduled} agendados`],
        ['Ticket Médio por Serviço', cl.avgTicket, 'Média dos serviços com valor'],
        ['Taxa de Faltas e Cancelamentos', cl.absenceRate / 100, `${cl.noShowCount} falta(s) e ${cl.cancelledCount} cancelamento(s)`],
        ['Receita Perdida Estimada (Faltas)', cl.lostRevenueEstimate, 'Estimativa sobre faltas/cancelamentos'],
        ['Novos Pacientes no Período', cl.newPatientsCount, `Base total: ${cl.totalPatientsCount} pacientes`],
      ],
      {
        0: { bold: true },
        1: { align: 'right', bold: true },
      }
    );
    wsSrv.getCell(row - 5, 2).numFmt = CURRENCY_FMT; // Ticket Médio
    wsSrv.getCell(row - 4, 2).numFmt = PCT_FMT; // Taxa Faltas
    wsSrv.getCell(row - 3, 2).numFmt = CURRENCY_FMT; // Receita Perdida

    row = styleSectionBanner(wsSrv, row, 'Ranking Completo de Serviços (Volume, Ticket Médio, Faturamento e Margem)', 8);
    row = addStyledTable(
      wsSrv,
      row,
      [
        'Serviço / Procedimento',
        'Realizados',
        'Faltas/Cancel.',
        '% Faltas',
        'Ticket Médio',
        'Faturamento Bruto',
        'Repasses',
        'Margem Clínica',
      ],
      cl.servicesSummary.map((s) => [
        s.name,
        s.finishedCount,
        s.noShowOrCancel,
        s.noShowRate / 100,
        s.avgTicket,
        s.totalRevenue,
        s.totalPayouts,
        s.clinicMargin,
      ]),
      {
        0: { bold: true },
        1: { align: 'center', bold: true },
        2: { align: 'center' },
        3: { align: 'right', numFmt: PCT_FMT },
        4: { align: 'right', numFmt: CURRENCY_FMT },
        5: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
        6: { align: 'right', numFmt: CURRENCY_FMT },
        7: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
      },
      'FF0D9488'
    );
    autoFitColumns(wsSrv, [30, 12, 14, 12, 16, 18, 16, 18]);

    // Aba Profissionais
    const wsProf = workbook.addWorksheet('Profissionais');
    let pRow = addBrandedHeader(wsProf, 'Desempenho & Rentabilidade por Profissional', 6);
    pRow = addStyledTable(
      wsProf,
      pRow,
      ['Profissional', 'Atendimentos', 'Vendas', 'Faturamento Gerado', 'Total Repasses', 'Margem Clínica'],
      cl.professionalsSummary.map((p) => [
        p.name,
        p.executions,
        p.sales,
        p.grossRevenue,
        p.totalPayout,
        p.clinicMargin,
      ]),
      {
        0: { bold: true },
        1: { align: 'center' },
        2: { align: 'center' },
        3: { align: 'right', numFmt: CURRENCY_FMT },
        4: { align: 'right', numFmt: CURRENCY_FMT },
        5: { align: 'right', bold: true, numFmt: CURRENCY_FMT },
      }
    );
    autoFitColumns(wsProf, [28, 14, 12, 20, 18, 18]);

    // Aba Estoque & Validade
    const wsStock = workbook.addWorksheet('Estoque e Validade');
    let sRow = addBrandedHeader(wsStock, 'Alertas de Estoque Crítico & Validade (60 Dias)', 5);
    sRow = addStyledTable(
      wsStock,
      sRow,
      ['Insumo', 'Categoria', 'Alerta', 'Quantidade / Mínimo', 'Validade'],
      cl.stockAlerts.map((a) => [a.name, a.category, a.alertType, a.qtyInfo, a.expiryInfo]),
      {
        0: { bold: true },
        4: { align: 'center' },
      },
      'FFD97706'
    );
    autoFitColumns(wsStock, [28, 20, 26, 20, 14]);
  }

  // Gera e dispara download do arquivo .xlsx
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `ethera_${scopeMeta.slug}_${analytics.fileDate}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
