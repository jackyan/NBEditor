export const getWeChatErrorSuggestion = (code?: number): string | null => {
  if (!code) return null;
  const suggestions: Record<number, string> = {
    40013: "请检查 AppID 是否正确",
    40125: "请检查 AppSecret 是否正确",
    40164: "请检查 IP 白名单配置（公众号后台）",
    40001: "凭证无效，请重新保存配置",
    40014: "Token 已过期，请重试",
    42001: "Token 已过期，请重试",
    45009: "调用频率超过限制，请稍后重试",
    40066: "URL 不合法，请检查阅读原文链接或正文中图片链接",
    48001: "接口未授权/权限不足，请确认公众号已开通发布能力或接口权限",
  };
  return suggestions[code] ?? null;
};
