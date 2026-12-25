import { spawn } from 'node:child_process';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';

export interface CategorizationResult {
  category: string;
  confidence: number;
  preserved_manual: boolean;
}

export interface RiskResult {
  risk_score: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  flagged: boolean;
  signals: string[];
  reason: string;
}

export interface ForecastResult {
  sufficient_data: boolean;
  confidence_level: 'HIGH' | 'MODERATE' | 'LOW' | 'INSUFFICIENT_DATA';
  trend_direction?: string;
  months_analyzed: number;
  historical: Array<{ month: string; income: number; expense: number; net: number }>;
  projections: Array<{
    month: string;
    projected_income: number;
    projected_expense: number;
    projected_net: number;
    expense_lower_bound: number;
    expense_upper_bound: number;
  }>;
  trend_summary: string;
  limitations: string[];
}

export interface InsightItem {
  title: string;
  summary: string;
  category: string;
}

async function runPythonPipeline<T>(payload: Record<string, unknown>): Promise<T> {
  const scriptPath = path.resolve(process.cwd(), 'intelligence/pipeline.py');
  const pythonBin = process.env.PYTHON_BIN?.trim() || 'python3';

  return new Promise<T>((resolve, reject) => {
    const child = spawn(pythonBin, [scriptPath], {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });

    let stdout = '';
    let stderr = '';

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Intelligence processing timed out.'));
    }, 10000);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(stderr || `Intelligence worker exited with code ${code}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout) as T);
      } catch (err) {
        reject(err);
      }
    });

    child.stdin.write(JSON.stringify(payload));
    child.stdin.end();
  });
}

export async function analyzeTransaction(params: {
  transaction: Record<string, unknown>;
  history: Record<string, unknown>[];
  alertThreshold?: number;
  highThreshold?: number;
}): Promise<{ categorization: CategorizationResult; risk: RiskResult }> {
  return runPythonPipeline({
    action: 'analyze_transaction',
    transaction: params.transaction,
    history: params.history,
    alert_threshold: params.alertThreshold ?? 55,
    high_threshold: params.highThreshold ?? 78,
  });
}

export async function analyzeTransactionBatch(params: {
  transactions: Record<string, unknown>[];
  history: Record<string, unknown>[];
  alertThreshold?: number;
  highThreshold?: number;
}): Promise<{ results: Array<{ id: string; categorization: CategorizationResult; risk: RiskResult }> }> {
  return runPythonPipeline({
    action: 'analyze_batch',
    transactions: params.transactions,
    history: params.history,
    alert_threshold: params.alertThreshold ?? 55,
    high_threshold: params.highThreshold ?? 78,
  });
}

export async function generateForecast(
  transactions: Record<string, unknown>[],
  horizonMonths = 4
): Promise<ForecastResult> {
  return runPythonPipeline({
    action: 'forecast',
    transactions,
    horizon_months: horizonMonths,
  });
}

export async function generateInsightsAndForecast(params: {
  transactions: Record<string, unknown>[];
  budgets: Record<string, unknown>[];
  alerts: Record<string, unknown>[];
  currency: string;
  scope: 'USER' | 'ANALYST';
  aiEnabled?: boolean;
}): Promise<{
  forecast: ForecastResult;
  insights: InsightItem[];
  sourceMode: 'AI_ENHANCED' | 'DETERMINISTIC_FALLBACK';
}> {
  const base = await runPythonPipeline<{ forecast: ForecastResult; insights: InsightItem[] }>({
    action: 'insights_summary',
    transactions: params.transactions,
    budgets: params.budgets,
    alerts: params.alerts,
    currency: params.currency,
    horizon_months: 4,
  });

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const keyUsable = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY' && params.aiEnabled !== false && params.transactions.length > 0);

  if (!keyUsable) {
    return {
      forecast: base.forecast,
      insights: base.insights,
      sourceMode: 'DETERMINISTIC_FALLBACK',
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const summaryStats = buildCompactSummary(params.transactions, params.budgets, params.alerts, params.currency);

    const interactionPromise = ai.interactions.create({
      model: 'gemini-helium',
      store: false,
      system_instruction:
        'You are Kanakku financial clarity advisor. Produce 4 concise, plain-language financial insights grounded strictly in the provided figures. Never guarantee investment returns or future financial outcomes, and never mention internal system mechanics.',
      input: `Analyze this ${params.scope === 'ANALYST' ? 'aggregated portfolio' : 'personal account'} snapshot and return 4 actionable insights: ${JSON.stringify(summaryStats)}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            insights: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  title: { type: 'string' },
                  summary: { type: 'string' },
                  category: { type: 'string' },
                },
                required: ['title', 'summary', 'category'],
              },
            },
          },
          required: ['insights'],
        },
      },
    });

    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Insight enhancement timed out.')), 3500);
    });

    const interaction = await Promise.race([interactionPromise, timeoutPromise]);

    const raw = interaction.output_text?.trim();
    if (raw) {
      const parsed = JSON.parse(raw) as { insights?: InsightItem[] };
      if (Array.isArray(parsed.insights) && parsed.insights.length > 0) {
        return {
          forecast: base.forecast,
          insights: parsed.insights.slice(0, 5),
          sourceMode: 'AI_ENHANCED',
        };
      }
    }
  } catch {
    // Graceful fallback to deterministic Python intelligence engine
  }

  return {
    forecast: base.forecast,
    insights: base.insights,
    sourceMode: 'DETERMINISTIC_FALLBACK',
  };
}

function buildCompactSummary(
  transactions: Record<string, unknown>[],
  budgets: Record<string, unknown>[],
  alerts: Record<string, unknown>[],
  currency: string
) {
  let totalIncome = 0;
  let totalExpense = 0;
  const byCategory: Record<string, number> = {};
  for (const tx of transactions) {
    const amt = Number(tx.amount ?? 0);
    if (String(tx.tx_type).toUpperCase() === 'INCOME') {
      totalIncome += amt;
    } else {
      totalExpense += amt;
      const cat = String(tx.category ?? 'Others');
      byCategory[cat] = Math.round(((byCategory[cat] ?? 0) + amt) * 100) / 100;
    }
  }
  return {
    currency,
    transactionCount: transactions.length,
    totalIncome: Math.round(totalIncome * 100) / 100,
    totalExpense: Math.round(totalExpense * 100) / 100,
    topCategories: Object.entries(byCategory)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5),
    activeBudgetsCount: budgets.length,
    openAlertsCount: alerts.filter((a) => ['OPEN', 'REVIEWING', 'ESCALATED'].includes(String(a.status))).length,
  };
}
