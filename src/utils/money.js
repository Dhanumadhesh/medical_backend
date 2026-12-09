// Money is exposed in rupees (max 2 decimals) but always calculated in integer paise.
export const toPaise = (rupees) => Math.round(rupees * 100);
export const fromPaise = (paise) => paise / 100;
export const multiply = (rupees, quantity) => fromPaise(toPaise(rupees) * quantity);
export const sumMoney = (list, pick = (x) => x) => fromPaise(list.reduce((total, x) => total + toPaise(pick(x)), 0));

/** Splits `total` paise across `weights` so that the parts add up exactly. */
export function allocatePaise(total, weights) {
  const weightSum = weights.reduce((a, b) => a + b, 0);
  let usedWeight = 0;
  let usedPaise = 0;
  return weights.map((weight) => {
    usedWeight += weight;
    const cumulative = weightSum ? Math.round((total * usedWeight) / weightSum) : 0;
    const part = cumulative - usedPaise;
    usedPaise = cumulative;
    return part;
  });
}
