// Redact common inline secrets in text excerpts, including credential fields in JSON tool input.
export function redactExcerpt(text: string) {
  return text
    .replace(/-----BEGIN [\w ]*PRIVATE KEY-----[\s\S]*?-----END [\w ]*PRIVATE KEY-----/g, "[redacted]")
    .replace(/((?:authorization|cookie|set-cookie)["']?\s*[:=]\s*["']?)[^\r\n"']+/gi, "$1[redacted]")
    .replace(
      /(bearer\s+|["']?(?:api[_-]?key|password|(?:access[_-]?)?token|secret)["']?\s*[:=]\s*["']?)[^"'\s,}]+|(?:sk-|ghp_|github_pat_)[\w-]{15,}/gi,
      "$1[redacted]",
    )
}
