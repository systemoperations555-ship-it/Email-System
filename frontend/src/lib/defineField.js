// Class-field helper used by a few model classes (mirrors Babel's defineProperty helper).
export function defineField(obj, key, value) {
  const k = typeof key !== "symbol" ? String(key) : key;
  if (k in obj) {
    Object.defineProperty(obj, k, { enumerable: true, configurable: true, writable: true, value });
  } else {
    obj[k] = value;
  }
  return value;
}
