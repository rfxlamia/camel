# Kibo UI Gantt (vendored, adapted)

The components in this folder are adapted from the Gantt component of
Kibo UI (repository `shadcnblocks/kibo`, file `packages/gantt/index.tsx`,
commit 3d63cdb), used under the MIT License below.

Changes for Camel: a fixed day window instead of infinite scroll, daily range
only, string dates (`YYYY-MM-DD`) from `trackerTimelineModel.ts` for placement,
React context instead of jotai, no extra npm dependencies, Camel design tokens
instead of shadcn classes, a visible remove button on markers instead of a
context menu, a week row and weekend shading in the header, and milestone
markers drawn as a diamond with a dashed line.

---

Copyright (c) 2023 — Present shadcnblocks

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
