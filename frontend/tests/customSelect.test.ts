import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import CustomSelect from '../src/components/CustomSelect';

test('page selection shows a numeric value with its full label', () => {
  const html = renderToStaticMarkup(
    h(
      CustomSelect,
      { value: 2, 'aria-label': 'Page' },
      [1, 2].map(page => h('option', { key: page, value: page }, page, ' / ', 2))
    )
  );
  assert.match(html, /role="combobox"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /aria-label="Page"/);
  assert.match(html, />2 \/ 2</);
});

test('a named selector submits its default value and never acts as a submit button', () => {
  const html = renderToStaticMarkup(
    h(
      CustomSelect,
      { name: 'role' },
      h('option', { value: 'USER' }, 'User'),
      h('option', { value: 'ADMIN' }, 'Administrator')
    )
  );
  assert.match(html, /type="button"/);
  assert.match(html, /<input type="hidden" name="role" value="USER"/);
});

test('implicit service values and disabled controls preserve their label', () => {
  const html = renderToStaticMarkup(
    h(
      CustomSelect,
      { value: 'Insights', disabled: true },
      h('option', { value: '' }, 'All services'),
      h('option', null, 'Insights')
    )
  );
  assert.match(html, /<button[^>]+disabled/);
  assert.match(html, />Insights</);
});
