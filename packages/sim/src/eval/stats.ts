import type { WilsonInterval } from "../types";

/** Wilson score 95% confidence interval for a binomial proportion. */
export function wilson95(wins: number, n: number): WilsonInterval {
  if (n <= 0) return { rate: 0, low: 0, high: 0 };
  const z = 1.959963984540054;
  const p = wins / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const half =
    (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return {
    rate: p,
    low: Math.max(0, center - half),
    high: Math.min(1, center + half),
  };
}

/**
 * Paired McNemar chi-squared (with continuity correction) comparing candidate vs incumbent
 * on matched RNG seeds. `b` = candidate won & incumbent lost; `c` = candidate lost & incumbent won.
 */
export function mcnemarPaired(
  b: number,
  c: number
): { b: number; c: number; chi2: number; pApproxTwoSided: number } {
  const n = b + c;
  if (n === 0) return { b, c, chi2: 0, pApproxTwoSided: 1 };
  const diff = Math.max(0, Math.abs(b - c) - 1);
  const chi2 = (diff * diff) / n;
  // Complementary error function approximation for df=1 chi-square p-value: erfc(sqrt(chi2/2))
  const pApproxTwoSided = erfc(Math.sqrt(chi2 / 2));
  return { b, c, chi2, pApproxTwoSided };
}

function erfc(x: number): number {
  const t = 1 / (1 + 0.5 * Math.abs(x));
  const tau =
    t *
    Math.exp(
      -x * x -
        1.26551223 +
        t *
          (1.00002368 +
            t *
              (0.37409196 +
                t *
                  (0.09678418 +
                    t *
                      (-0.18628806 +
                        t *
                          (0.27886807 +
                            t *
                              (-1.13520398 +
                                t *
                                  (1.48851587 +
                                    t * (-0.82215223 + t * 0.17087277))))))))
    );
  return x >= 0 ? tau : 2 - tau;
}
