// 批量整数输入：忽略空白/尾随逗号，但任何一个非空 token 非法都拒绝整组。
export function parseIntegerTokens(raw, { nonNegative = false, maxTokens = 1000 } = {}) {
  const source = String(raw);
  if (source.length > 16000) return { values: [], error: "输入过长，请减少整数数量" };
  const tokens = source.split(/[,，\s]+/).map((x) => x.trim()).filter((x) => x !== "");
  if (!tokens.length) return { values: [], error: "请输入至少一个有限整数" };
  if (tokens.length > maxTokens) return { values: [], error: `一次最多处理 ${maxTokens} 个整数` };
  const values = [];
  for (const token of tokens) {
    // 只接受十进制整数；Number("0x10") / Number("1e3") 也能转换，但不符合本页输入契约。
    if (!/^[+-]?\d+$/.test(token)) {
      return {
        values: [],
        error: `无效数字“${token}”：请输入${nonNegative ? "非负" : ""}十进制有限整数`,
      };
    }
    const value = Number(token);
    if (!Number.isSafeInteger(value) || (nonNegative && value < 0)) {
      return {
        values: [],
        error: `无效数字“${token}”：请输入${nonNegative ? "非负" : ""}有限整数`,
      };
    }
    values.push(value);
  }
  return { values, error: null };
}
