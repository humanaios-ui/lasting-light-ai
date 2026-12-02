# Connected Spaces E0 — public-only route bridge

**Operator request:** connect the current Living Room, INTENT-OS, and FLTA to HumanAIOS.ai, reusing existing public link pages, without changing the original reader or publishing private records.

**Scope:** reviewable GitHub branch only. No merge, production deployment, credential use, account creation, family invitation, private profile sync, API write, or publication authorization. `authority_effect=NONE`.

## Route and purpose map

| Public path | Source | Boundary |
| --- | --- | --- |
| `/` | Existing React site, additive `ConnectedSpaces` cards | Existing homepage sections stay in place |
| `/living-room/index.html` | Exact public HTML/CSS/JS source from `humanaios-ui/heritage-miner` branch `feat/lder-native-treaties-e3`, at `378e9c93fc7e390e5779aeab29b287e2c306234b` | 24 public source-linked history cards; deterministic scripted LDER; only the **four internal links** to the unchanged family reader are rewritten for this host, plus one home link |
| `/family-story/index.html` | Identical `heritage-miner/site/index.html`, plus unmodified `style.css`, `app.js`, `contribution-warrant.js`, and decorative background at the same pinned source head | Original 1992 scan **not included**; user chooses PDF from device. Drafts remain browser local, export/import is manual |
| `/ecosystem.html` | Existing HumanAIOS site | INTENT-OS / Resource Miner *public map*. Personal INTENT-OS and local private endpoints **not** exposed |
| `/funding.html` | Existing HumanAIOS site | Public research overview, not live eligibility or application system |
| `/flta.html` | New small link-page based on `findlocaltattooartists` README, data model, deployment doc | FLTA project introduction, not an actual signup/upload/booking service. Canonical domain not verified as deployed |
| `/family-rooms.html` | Existing HumanAIOS site, **untouched** | AI provider research families, **not** human genealogy |
| `/recording-hall.html` | Existing HumanAIOS site, **untouched** | AI research artifacts |
| `/the-commons.html` | Existing HumanAIOS site | Human participation overview |

The homepage's `PublicUtilitySection` retains all six existing utilities. Existing `ResearchRooms` now links to these public services under relevant pools without changing names/targets of old rooms.

## Image / source custody

- Living Room includes 24 previously generated, openly published illustrative WebP images, copied byte-for-byte by Git object content ID from the public `heritage-miner` review branch.
- Illustrations are **not** photographs of treaty signing, historical reproductions, tribal artifacts, or evidence supporting a historical claim.
- Public E2 and E3 history JSON fixtures are copied verbatim, including date, source locator, Native perspectives and evidence limitations.
- The family background is a previously public decorative image, not an original family scan.
- No raw GEDCOM, 1992 PDF, family photo, uploaded contribution, member contact, private individual relationship, user identity, session, credential, Supabase service role key, or research receipt is published in this change.
- PUBLIC code can be viewed before merging; user approval remains the condition for publication to a live audience.

## Integration without centralization

- Static navigation is a **real connection for public discovery and browsing**; it is not authenticated cross-app integration.
- Private INTENT-OS remains local/authenticated; don't show broken localhost links to internet visitors or imply it is usable for public signups.
- FLTA remains its own Astro application with server/Supabase requirements; do not embed its authenticated flows within the static HumanAIOS site.
- AI research family rooms remain the current HumanAIOS research view. A future machine/agent portal would need verified actor identity before any activity or lineage claim.
- Later family sharing, account linking, and global contributions require an independent access-control/consent design and Z2 admission.

## Reproducible checks

```sh
node --test tests/connected-spaces.node.test.mjs
npm run lint
npm run typecheck
npm run test:run
npm run build
npx playwright test e2e/connected-spaces.spec.ts
```

The Node suite checks all 24 records and 24 images exist, the original family reader's local behavior, homepage links, provider-family separation, and absence of any private family archives. Playwright tests routes and reader navigation at a served origin without calling external data providers.

**Test outcomes need exact-head CI confirmation before claiming completion.** A merged PR is not a user benefit. The first external test is whether a person can move from HumanAIOS.ai into the family room, open a document locally, and return without loss of reader state or unwanted data transfer.
