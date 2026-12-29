# Licence scope and third-party material

Camel is Copyright (C) 2026 rfxlamia and contributors. It is licensed under the
GNU Affero General Public License, version 3 only (`AGPL-3.0-only`). The full
text is in [LICENSE](LICENSE).

That licence covers everything in this repository except the material listed
below. npm packages are not part of this repository; each one keeps its own
licence.

## Under its own licence

Camel's own changes to the code in this table are under the AGPL. The original
code stays under the licence shown, and its notice must be kept.

| Material | Where | Licence |
|----------|-------|---------|
| Kibo UI Gantt, by shadcnblocks | `client/src/shared/gantt/` | MIT, see its [NOTICE.md](client/src/shared/gantt/NOTICE.md) |
| Avatartion code | `server/src/modules/auth/avatar/`, `scripts/avatars/` | MIT, see [LICENSE-avatartion](server/src/modules/auth/avatar/LICENSE-avatartion). The artwork is separate, see below |
| Text-to-Lottie, by Diffusion Studio Inc. | `camel-lottie/`, `.agents/skills/text-to-lottie/` | MIT, see its [LICENSE](camel-lottie/LICENSE) |
| Brainstorming technique list from BMad Method, by BMad Code, LLC | `brainstorming-methods.csv` in `.agents/skills/pocket-pitching/references/` and `.kiro/skills/pocket-pitching/references/` | MIT, text below |
| Pocketto skills, by rfxlamia | the skills in `.kiro/skills/`, and those with the same names in `.agents/skills/` | MIT, text below |
| "Camel" icon by Alvaro Cabrera, from the [Noun Project](https://thenounproject.com/) | `camel-lottie/public/noun-camel-1284489.svg`. Converted to an animation in `camel-lottie/public/lottie.json`, `camel-lottie/public/lottie.web.json` and `client/src/assets/camel-loading.json` | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |

## Not licensed to you here: DrawKit avatar artwork

The drawings in `server/src/modules/auth/avatar/avatar-parts.generated.ts` are
artwork by [DrawKit](https://www.drawkit.com). They are **not** under the AGPL,
and this repository gives you no right to use, copy or redistribute them. The
terms are DrawKit's, summarised in the folder's
[NOTICE.md](server/src/modules/auth/avatar/NOTICE.md). If you copy, host or
change Camel, get your own permission from DrawKit or replace the artwork.

## Not licensed to you here: origin not confirmed

The origin or licence of these files is not recorded, so the AGPL grant leaves
them out until it is.

- `client/public/logo.png`
- `client/public/camel-mascot-real.webp`
- `client/public/uploads/logo-1781312723060-jpxgmn.png`
- `client/src/assets/success.json` ("Gpay Tick" animation)
- `docs/pocket/rule/DESIGN-apple.md`

## MIT License text

For the BMad Method list: Copyright (c) 2025 BMad Code, LLC. That project
incorporates contributions from the open source community, credited in its
[CONTRIBUTORS.md](https://github.com/bmad-code-org/BMAD-METHOD/blob/main/CONTRIBUTORS.md).

For the Pocketto skills: Copyright (c) 2026 rfxlamia.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
