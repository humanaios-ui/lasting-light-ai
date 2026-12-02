# Superseded E0 integration: product homepage and user-prototype boundary

**Status: HOLD / NOT ADMITTED.** Operator correction, 2026-12-02. Do not merge or deploy the original direct-link proposal in PR #86. No `z2:*` action is implied. The previously implemented prototype files remain in Git history, not in this PR's current tree.

## Correct ownership and surfaces

- **HumanAIOS.ai** is the framework-level public Witness-facing interface. It describes methods, verification evidence, governance and confirmed outcomes. It must not present the operator's personal prototypes or private histories as the public products or silently proxy their workspaces.
- **Heritage Miner / Family Living Room:** dedicated *general homepage* (LDER as local host, public source-linked history) followed by an *individual family user interface*. The operator's Anderson manuscript and photos are the first **user prototype**, not the universal landing screen. Keep this prototype in the Heritage Miner project, not the HumanAIOS framework homepage.
- **INTENT-OS:** own public product homepage followed by a separate authenticated/locally controlled individual workspace. Keep private data and loopback endpoints outside public HumanAIOS.
- **FLTA:** own public marketplace homepage followed by guest/artist account interfaces. DRIP is a product-level guide. Do not embed FLTA auth, private portfolios or booking actions in the framework homepage.
- **Framework Witness / LDER / DRIP:** analogous navigation/evidence assistance at different scopes, but no assistant can approve its own publication, make an identity claim authoritative, or override human consent.
- **Existing AI Family Rooms on HumanAIOS.ai** remain separate AI research content, not the human genealogy portal.

## Smallest next test

1. Keep existing Heritage Miner public Living Room cards, original reader, and drafts unchanged.
2. Show a neutral, anonymized homepage for Heritage Miner; verify a new visitor can understand the purpose before entering a personal family workspace.
3. Enter the operator-owned prototype only after deliberate selection and appropriate access. No default exposed profile, links to individual ancestry or lineage claim propagation.
4. Test local family contribution workflows, export, and human admission without adding a new central database.
5. Similarly verify the homepage→UI transition within INTENT-OS and FLTA, each using its own deployed surface and local guide.
6. In HumanAIOS.ai show only **framework evidence** about these studies when admitted; do not cross-link directly into personal interfaces.
7. Confirm negative tests: no private PDF/GEDCOM/photographs in public Git; no member/agent linkage by user inference; no public login bypass; no self-authorized publication.

**Verified existing work:** The original PR was a functional public-navigation prototype with passing automated checks, but it violated the operator's clarified product/user boundary. Passing code tests did not establish appropriate architecture or permission to deploy.

See Operations #1505 and Heritage Miner issue #2. Keep approval and merge gates unchanged.