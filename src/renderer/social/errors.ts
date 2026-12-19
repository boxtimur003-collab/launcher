const MESSAGES: Record<string, string> = {
  'auth/invalid-email': 'Проверьте адрес почты.',
  'auth/email-already-in-use': 'Эта почта уже зарегистрирована.',
  'auth/weak-password': 'Пароль — минимум 6 символов.',
  'auth/invalid-credential': 'Неверная почта или пароль.',
  'auth/too-many-requests': 'Слишком много попыток. Подождите немного.',
  'auth/network-request-failed': 'Нет связи с Firebase. Проверьте интернет.',
  'auth/operation-not-allowed': 'В Firebase не включён этот способ входа (почта или Google).',
  'auth/user-disabled': 'Этот аккаунт отключён.',
  'auth/unauthorized-domain':
    'Домен не добавлен в Authorized domains в Firebase (Authentication → Settings).',
  'auth/account-exists-with-different-credential':
    'Эта почта уже зарегистрирована другим способом. Войдите по почте и паролю.',
  unavailable: 'Нет связи с Firebase. Проверьте интернет.',
  'permission-denied':
    'Firebase отклонил действие. Опубликуйте актуальные правила из папки firebase/ (Firestore и Realtime Database), а для личных действий друга он должен хотя бы раз открыть лаунчер.',
  PERMISSION_DENIED:
    'Firebase отклонил действие. Опубликуйте актуальные правила из папки firebase/ (Firestore и Realtime Database), а для личных действий друга он должен хотя бы раз открыть лаунчер.',
};

export function socialError(e: unknown): string {
  const code = (e as { code?: string }).code ?? '';
  const text = MESSAGES[code] ?? (e as Error).message ?? String(e);
  // у ошибок связи причины разные: код нужен, чтобы отличить одну от другой
  return code === 'auth/network-request-failed' || code === 'unavailable'
    ? `${text} (${code})`
    : text;
}
