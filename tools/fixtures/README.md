# Test fixtures

A few Persian lines for the browser walk (`tools/walk.mjs`), so that every page is also seen right to left:

- `fa.json` stands in for `src/dictionary/fa.json` while the walk runs. It holds some of the keys only, so the walk
  also sees the fall-back to English.
- `fa-shop.json` gives the mock's sample products and promotions a Persian name, as a shop's own translations would.

These are test lines, not the shop's Persian: the real texts are written by hand in `src/dictionary/fa.json`.
