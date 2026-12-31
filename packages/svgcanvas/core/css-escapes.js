export const cssEscape = /\\(?:[0-9a-f]{1,6}(?:\r\n|[ \t\r\n\f])?|[^\r\n\f])/gi

export const decodeEscape = escape => {
  const value = escape.slice(1)
  if (!/^[0-9a-f]/i.test(value)) return value
  const code = parseInt(value, 16)
  if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return '\uFFFD'
  return String.fromCodePoint(code)
}
