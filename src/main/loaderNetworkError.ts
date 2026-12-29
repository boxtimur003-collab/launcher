/** Fabric and Quilt metadata/Maven are public. An HTTP access refusal isn't
 * evidence of invalid Minecraft, Google or Microsoft account credentials. */
export function explainPublicLoaderError(kind: 'fabric' | 'quilt', error: unknown): Error {
  const original = error instanceof Error ? error : new Error(String(error));
  const label = kind === 'fabric' ? 'Fabric' : 'Quilt';
  const hosts = kind === 'fabric'
    ? new Set(['meta.fabricmc.net', 'maven.fabricmc.net'])
    : new Set(['meta.quiltmc.org', 'maven.quiltmc.org']);
  // Match only the upstream URL attached to a concrete HTTP status by download.ts.
  const match = /HTTP (401|403|407) [^\r\n]*? — (https:\/\/[^\s]+)/.exec(original.message);
  if (!match) return original;
  let host: string;
  try { host = new URL(match[2]).hostname; } catch { return original; }
  if (!hosts.has(host)) return original;
  const status = match[1];
  const reason = status === '407' ? 'сетевой прокси требует авторизации' : 'сервер или сетевой посредник отказал в доступе';
  return new Error(
    `${label}: не удалось получить общедоступные файлы или список версий (HTTP ${status}, ${host}): ${reason}. ` +
    'Вход в аккаунт Minecraft или Google для этой загрузки не нужен. Проверьте подключение и настройки сетевого прокси, затем повторите попытку.',
    { cause: original },
  );
}
