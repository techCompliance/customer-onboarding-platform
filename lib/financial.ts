/**
 * Financial Calculation Utilities
 * Uses Decimal.js for precise calculations (no float precision errors)
 * All monetary values stored as CENTS (integer)
 */

import Decimal from 'decimal.js';

// Configure Decimal.js for financial calculations
Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

/**
 * Calculate Debt-to-Income Ratio (DTI)
 */
export function calculateDTI(monthlyDebt: number, monthlyIncome: number): number {
  if (monthlyIncome === 0) return 0;
  const debt = new Decimal(monthlyDebt);
  const income = new Decimal(monthlyIncome);
  return debt.dividedBy(income).times(100).toDecimalPlaces(2).toNumber();
}

/**
 * Assess loan affordability based on DTI and income
 */
export function assessAffordability(
  monthlyIncome: number,
  monthlyDebt: number,
  requestedLoanPayment: number
): {
  affordable: boolean;
  newDTI: number;
  maxRecommended: number;
  reason?: string;
} {
  const income = new Decimal(monthlyIncome);
  const totalDebt = new Decimal(monthlyDebt).plus(requestedLoanPayment);
  const newDTI = totalDebt.dividedBy(income).times(100).toDecimalPlaces(2).toNumber();
  const maxDTI = 43;
  const maxRecommendedDebt = income.times(maxDTI).dividedBy(100);
  const maxRecommendedPayment = maxRecommendedDebt.minus(monthlyDebt);

  if (newDTI > maxDTI) {
    return {
      affordable: false,
      newDTI,
      maxRecommended: maxRecommendedPayment.toDecimalPlaces(0).toNumber(),
      reason: 'DTI exceeds recommended maximum of ' + maxDTI + '%'
    };
  }

  return {
    affordable: true,
    newDTI,
    maxRecommended: maxRecommendedPayment.toDecimalPlaces(0).toNumber()
  };
}

/**
 * Calculate monthly payment using amortization formula
 */
export function calculateMonthlyPayment(
  principal: number,
  annualRate: number,
  months: number
): number {
  if (annualRate === 0) {
    return new Decimal(principal).dividedBy(months).toDecimalPlaces(0).toNumber();
  }

  const P = new Decimal(principal);
  const r = new Decimal(annualRate).dividedBy(100).dividedBy(12);
  const n = new Decimal(months);
  const onePlusR = r.plus(1);
  const onePlusRPowN = onePlusR.pow(n);
  const numerator = P.times(r).times(onePlusRPowN);
  const denominator = onePlusRPowN.minus(1);

  return numerator.dividedBy(denominator).toDecimalPlaces(0).toNumber();
}

/**
 * Calculate disposable income
 */
export function calculateDisposableIncome(
  monthlyIncome: number,
  monthlyExpenses: number
): number {
  return new Decimal(monthlyIncome).minus(monthlyExpenses).toDecimalPlaces(0).toNumber();
}

/**
 * Format cents as currency string
 */
export function formatCurrency(cents: number, currency: string = 'NOK'): string {
  const amount = new Decimal(cents).dividedBy(100).toNumber();
  return new Intl.NumberFormat('nb-NO', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount);
}

/**
 * Parse currency string to cents
 */
export function parseCurrency(currencyString: string): number {
  const cleaned = currencyString
    .replace(/[^\d,.-]/g, '')
    .replace(/\s/g, '')
    .replace(',', '.');
  const amount = new Decimal(cleaned || 0);
  return amount.times(100).toDecimalPlaces(0).toNumber();
}

/**
 * Calculate percentage of total
 */
export function calculatePercentage(part: number, total: number): number {
  if (total === 0) return 0;
  return new Decimal(part).dividedBy(total).times(100).toDecimalPlaces(2).toNumber();
}

/**
 * Apply percentage to value
 */
export function applyPercentage(value: number, percentage: number): number {
  return new Decimal(value).times(percentage).dividedBy(100).toDecimalPlaces(0).toNumber();
}

/**
 * Financial limits and validation
 */
export const FINANCIAL_LIMITS = {
  MIN_ANNUAL_INCOME: 0,
  MAX_ANNUAL_INCOME: 1000000000,
  MIN_CREDIT_SCORE: 300,
  MAX_CREDIT_SCORE: 900,
  RECOMMENDED_MAX_DTI: 43,
  GOOD_DTI_THRESHOLD: 36,
} as const;

/**
 * Validate credit score
 */
export function isValidCreditScore(score: number): boolean {
  return score >= FINANCIAL_LIMITS.MIN_CREDIT_SCORE && score <= FINANCIAL_LIMITS.MAX_CREDIT_SCORE;
}

/**
 * Get credit score rating
 */
export function getCreditScoreRating(score: number): 'excellent' | 'good' | 'fair' | 'poor' | 'very_poor' {
  if (score >= 750) return 'excellent';
  if (score >= 700) return 'good';
  if (score >= 650) return 'fair';
  if (score >= 600) return 'poor';
  return 'very_poor';
}

/**
 * Get DTI rating
 */
export function getDTIRating(dti: number): 'excellent' | 'good' | 'manageable' | 'high' | 'very_high' {
  if (dti <= 20) return 'excellent';
  if (dti <= 36) return 'good';
  if (dti <= 43) return 'manageable';
  if (dti <= 50) return 'high';
  return 'very_high';
}
