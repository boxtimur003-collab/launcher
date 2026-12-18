# Общие настройки Gradle для сборки мода (подключаются через `source`).
# Maven Central отвечает 429 (Too Many Requests) на общие адреса GitHub-раннеров, и сборка падает
# ещё до компиляции. Поэтому: зеркало Maven Central от Google первым в списке репозиториев,
# повторы скачивания внутри Gradle и повтор всей сборки с паузой.
GR_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
GR_INIT="$GR_DIR/mirror.init.gradle"
GR_OPTS=(-I "$GR_INIT"
  -Dorg.gradle.internal.repository.max.retries=8
  -Dorg.gradle.internal.repository.initial.backoff=2000
  -Dorg.gradle.internal.http.connectionTimeout=60000
  -Dorg.gradle.internal.http.socketTimeout=60000)

# gradle_retry <команда...>: до 4 попыток, пауза растёт (40, 80, 120 с)
gradle_retry() {
  local i
  for i in 1 2 3 4; do
    "$@" && return 0
    [ "$i" -lt 4 ] || break
    echo "::warning::Сборка не удалась (попытка $i из 4), повторяю через $((i * 40)) с"
    sleep $((i * 40))
  done
  return 1
}
