import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {VpnReadiness} from '../src/renderer/pages/VpnReadiness';
test('readiness UI renders disabled connection and no input or usable profile controls',()=>{
  const html=renderToStaticMarkup(createElement(VpnReadiness));
  assert.match(html,/VPN/);
  assert.match(html,/aria-label="Подключение VPN недоступно"/);
  assert.match(html,/<button[^>]+disabled/);
  assert.match(html,/Существующие файлы не удалены/);
  assert.match(html,/Системный VPN и локальный прокси пока выключены/);
  assert.match(html,/VLESS XHTTP \/ TLS и REALITY/);
  assert.match(html,/Загрузка пока недоступна/);
  assert.doesNotMatch(html,/<input|type="password"|Добавить профиль|Сохранить профиль/);
});
