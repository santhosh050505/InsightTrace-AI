import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { Result, Empty } from './Common.jsx';
describe('dashboard states', () => {
  for (const [state, text] of [
    [{ loading: true }, 'Loading'],
    [{ error: 'Database unavailable' }, 'Database unavailable'],
    [{ data: [] }, 'No reviews'],
  ]) {
    it('renders ' + text, () =>
      expect(
        renderToStaticMarkup(<Result state={state}>{() => <Empty>No reviews</Empty>}</Result>),
      ).toContain(text),
    );
  }
  it('escapes a source error', () =>
    expect(renderToStaticMarkup(<Result state={{ error: '<b>untrusted</b>' }} />)).toContain(
      '&lt;b&gt;',
    ));
});
