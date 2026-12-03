/**
 * Kullaniciya gosterilecek, beklenen hatalar. Dispatcher bunlari ephemeral
 * olarak cevaplar ve stack trace basmaz.
 */
export class UserError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UserError';
  }
}

/**
 * Beklenmeyen, sistem kaynakli hatalar. Loglanir, kullaniciya genel bir mesaj
 * gosterilir ve sahibine bildirim gonderilir.
 */
export class SystemError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'SystemError';
    this.cause = cause;
  }
}

export function describeError(error) {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}
