import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

interface ViewNode {
  tag: string;
  props: {
    title?: string;
    className?: string;
    'aria-pressed'?: boolean;
    onClick?: () => void;
    children?: ViewNode[] | string;
  };
}

test('web rail has no inactive duplicate chats control; real filters and actions stay native', () => {
  const bundle = readFileSync('web/assets/chat-tc2.js', 'utf8');
  const start = bundle.indexOf('S.jsxs("nav",{className:"rail"');
  const end = bundle.indexOf(',S.jsxs("section",{className:"side"', start);
  assert.ok(start >= 0 && end > start, 'rail and filter markup found');
  const expression = '[' + bundle.slice(start, end) + ']';
  const actions: string[] = [];
  const jsx = (tag: string, props: ViewNode['props']): ViewNode => ({ tag, props });
  for (const active of ['all', 'dm', 'g']) {
    const [rail, tabs] = runInNewContext(expression, {
      S: { jsx, jsxs: jsx }, QI: 'all-icon', rN: 'dm-icon', p_: 'groups-icon', WI: 'logout-icon',
      TcIc: { settings: 'settings-icon' }, tcH: jsx, Xr: 'avatar',
      n: { uid: 'synthetic', name: 'Проверка', logout: () => actions.push('logout') },
      tcOpenSettings: (route: string) => actions.push(route), vn: () => undefined,
      o: active, l: (filter: string) => actions.push(filter),
    }) as ViewNode[];
    assert.ok(Array.isArray(rail.props.children));
    const buttons = rail.props.children.filter((node) => node.tag === 'button');
    assert.equal(buttons.length, 3);
    assert.deepEqual(Array.from(buttons, (node) => node.props.title), ['Настройки', 'Выйти', 'Мой профиль: фото и о себе']);
    buttons.forEach((node) => node.props.onClick?.());
    assert.ok(Array.isArray(tabs.props.children));
    assert.deepEqual(Array.from(tabs.props.children, (node) => !!node.props['aria-pressed']),
      ['all', 'dm', 'g'].map((filter) => filter === active));
    tabs.props.children.forEach((node) => node.props.onClick?.());
  }
  assert.deepEqual(actions, Array(3).fill(['look', 'logout', 'me', 'all', 'dm', 'g']).flat());
});
