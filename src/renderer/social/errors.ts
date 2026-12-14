const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'Проверьте адрес почты.',
  'auth/email-already-in-use': 'Эта почта уже зарегистрирована.',
  'auth/weak-password': 'Пароль — минимум 6 символов.',
  'auth/invalid-credential': 'Неверная почта или пароль.',
  'auth/too-many-requests': 'Слишком много попыток. Подождите немного.',
  'auth/network-request-failed': 'Нет связи с Firebase. Проверьте интернет.',
  'auth/operation-not-allowed': 'В Firebase не включён вход по почте и паролю.',
  unavailable: 'Нет связи с Firebase. Проверьте интернет.',
  'permission-denied': 'Firebase отклонил действие. Проверьте, что правила опубликованы.',
};

export function socialError(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  return MESSAGES[code] ?? (e as Error).message;
}
