# Odds filters: click-by-click guide

Use the local app or a staging deployment built from this branch. Pushing the branch does not by itself confirm a deployment. On mobile, tap wherever these instructions say click.

## 1. Open Page 1

1. Click **Analytics** in the app navigation.
2. Open **Section** and choose **Strategy Builder**.
3. For saving tests, open an existing saved strategy using **Open**, or build a strategy with at least one rule. Peg, Single and Combo are supported.
4. Click **Odds Fusion · Page 1**.
5. Wait for the bookmaker catalog, betting-market catalog and fixture feed to load.
6. Confirm the Page 1 selection controls are orange chips. Search and numeric gap settings remain text fields.

Page 1 uses the OddAlerts three-day fixture feed. These controls filter the fixture cards on Page 1; they do not add odds rules to the Builder's statistical qualification engine.

## 2. Preferred bookmaker and fallback source

1. Under **OddAlerts bookmaker**, click the preferred bookmaker chip.
2. Read the odds-source text on a fixture card.
3. If that bookmaker has no supported prices for a fixture, another available bookmaker supplies the prices; the card identifies that fallback.
4. Change the preferred bookmaker and confirm the source labels and prices update where supported.

A listing chip checks whether a fixture is confirmed in a bookmaker's pulled listing. It does not select the source of its prices. OddAlerts prices are stored closing prices, not guaranteed executable website quotes.

## 3. Country and competition

1. Click a country under **Country / category**.
2. Click a competition under **Competition**.
3. Confirm the cards match both selections.
4. Choose **All competitions** to remove the competition restriction.
5. Choose **All countries / categories** to remove the country restriction. Changing country also clears the competition selection.

## 4. Hollywood and Betway listing scenarios

Start with **Clear filters** in the fixture-classification section. This keeps the outer country, competition, market-view and preferred-bookmaker settings.

| Click sequence | Expected Page 1 fixtures |
| --- | --- |
| Leave both listing chips off | No listing-presence restriction |
| Click **Listed: Hollywood** | Only fixtures with a fresh confirmed Hollywood match |
| Turn Hollywood off; click **Listed: Betway** | Only fixtures with a fresh confirmed Betway match |
| Turn Hollywood on while Betway stays on | Fixtures confirmed at Hollywood **or** Betway; fixtures matched at both appear once |
| Click both active chips to turn them off | Remove the listing restriction |

Selections remain active when there are no matches. A failed or pending listing cannot confirm a match. With both chips selected, the available listing can still supply matches. Listing checks refresh automatically every minute; **Refresh OddAlerts closing prices** refreshes the OddAlerts feed, not a forced listing scan. A confirmed listing is not confirmation of an open market. Betway sightings expire after 20 minutes.

## 5. Odds 1.40 or higher

1. Click **Odds 1.40+**.
2. Check the home and away prices on the remaining cards.
3. At least one open, valid home/away 1X2 price must be 1.40 or higher. Exactly 1.40 passes; the draw price does not count.
4. Click the active chip again to turn it off.

## 6. Positive Pinnacle value

1. Click **Value / robbery %** when enabled.
2. Read **Best value vs Pinnacle (no-vig 1X2)** on the remaining cards.
3. Each remaining fixture must have a strictly positive best outcome value against a complete Pinnacle home/draw/away reference.
4. If no complete comparison exists, the chip is disabled while off. If a saved active selection later has no comparison, it stays active and can be turned off.
5. Click the active chip to remove this filter.

Value is `(no-vig Pinnacle probability × source price − 1) × 100`. The best outcome can be home, draw or away. Value and the 1.40 filter may qualify different outcomes on the same fixture; these are fixture-level filters.

## 7. Classification, gap and preference chips

1. Select one category, such as **2B**. Choosing another replaces it; clicking the active category clears it.
2. Select **Odds closer** or **Odds far apart**. They are mutually exclusive. Click the active chip to clear it.
3. Use these additional chip groups as needed:

| Group | Meaning |
| --- | --- |
| Ratio group | 1: below 0.35; 2: 0.35 through 0.65; 3: above 0.65 |
| Orientation | A: home price bigger; B: away price bigger; Equal odds: neither A nor B |
| Team gap order | Ascending, descending, or Original order |
| Bookmaker choice | Clear choice, No clear choice, Unavailable prices, or All |
| Preferred team | Home, Away, or All |

4. Use **All** or **Original order** to clear a group. Selecting another choice in the same group replaces the previous choice.
5. Classification ignores the draw. Contradictory selections, such as category 2B and orientation A, legitimately produce no matches.
6. The preference rule is separate: a gap below 0.30 gives no clear choice; 0.30 or more gives a preferred shorter-priced team. Equal prices have no A/B category.

## 8. Numeric gaps, search and ordering

1. Enter a value in **Small / big gap boundary**. The default is 1.50: smaller gaps are small; gaps at or above the boundary are big.
2. Enter **Minimum team gap** and/or **Maximum team gap**. Both limits are inclusive.
3. For an exact gap, enter the same value in minimum and maximum.
4. For a validation scenario, enter a minimum larger than the maximum. Expect an error and no cards until corrected.
5. Type a team search in **Search teams**, then erase it to remove that restriction.
6. Use **Next** and **Previous** when more than ten fixtures match. Changing a fixture filter returns to the first page.

## 9. Combine filters

1. Click **Clear filters**.
2. Turn on both listing chips.
3. Turn on **Odds 1.40+**.
4. Turn on **Value / robbery %**, if available.
5. Optionally add a category and gap restriction.
6. Every remaining fixture must satisfy all selected filter groups, with Hollywood OR Betway inside the listing group.

## 10. Market display

1. Under **Betting markets**, select **Three-way markets**, **Opposing markets**, or **Three-way and opposing markets**.
2. Inspect the corresponding market summaries on the cards.
3. These choices control the market summaries shown. The 1.40, classification and Pinnacle-value filters keep their stated 1X2 meanings.

## 11. Save, close, reopen and reload

1. With a strategy containing at least one rule, set your Page 1 filters.
2. Click **Back to Strategy Builder**.
3. Click **Save** (or **Save this call as a strategy** for Single).
4. Enter a name and optional description; click **Save strategy**.
5. In saved strategies, click **Open** for that strategy.
6. Open **Odds Fusion · Page 1** and verify all selections are restored.
7. Reload the browser, reopen the saved strategy, and check Page 1 again.

The saved recipe includes the preferred bookmaker, country, competition, market view, search, classification, gap settings, 1.40, value and listing selections. Results recompute from available data, so fixture counts can change. Pagination is not saved. Closing and reopening Page 1 without leaving the Builder also retains the current selections; permanent persistence requires saving the strategy.

## 12. Update and save a separate variant

1. Open an existing saved strategy and change its Page 1 filters.
2. Return to the Builder and click **Edit** (or **Edit this strategy** for Single).
3. Click **Update** followed by the strategy name to replace that saved recipe.
4. Reopen it and check the filters.
5. For a separate variant, repeat the edit, enter a different name, and click **Save as new**.
6. Open each saved entry and verify it has its own filter selections.

## 13. Older saves, children, presets and clearing

1. Open a strategy saved before this feature: odds filters default to off, gap boundary to 1.50 and market view to all supported groups.
2. Click **+ Child** on a saved strategy: the new child's odds filters start at defaults. Its statistical scope still follows the existing parent strategy rules.
3. Apply a **Quick strategies** preset, or use the Builder's **Clear** action: odds filters reset to defaults.
4. To clear only the Page 1 fixture filters, use **Clear filters** there. It resets search, classification, gaps, listing, odds and value filters; it keeps the outer country, competition, bookmaker and market-view settings.
5. To broaden those outer selections too, choose **All countries / categories**, **All competitions**, and **Three-way and opposing markets**. Choose a preferred bookmaker explicitly.
6. Save or update the strategy if the cleared state should become permanent.

## 14. Missing data and failures

1. For **No fixtures match these filters**, remove restrictive or contradictory chips, then broaden the location selections.
2. For no Pinnacle comparison, turn off the value filter to inspect other fixtures. Missing value is not treated as zero or positive value.
3. For missing prices, inspect the source and availability messages; **Unavailable prices** in Bookmaker choice can help locate unclassifiable fixtures. Other active price requirements can exclude them.
4. For an OddAlerts refresh failure, read the error and the cached-scan timestamp, then retry **Refresh OddAlerts closing prices** when available.
5. For a listing failure, read its status message. An active listing filter does not silently switch itself off.
6. For a truncated scan, the screen warns that some fixtures are not loaded; filters operate only on the loaded fixtures.
7. If cloud sync reports an error, the existing local fallback remains in use. Do not assume another browser/device has received the save until cloud sync succeeds.

## 15. Vigi odds on Page 2

1. Click **Back to Strategy Builder**, then **Odds Fusion · Page 2**.
2. Choose a Hollywood country and competition in its browser.
3. In the selection table, compare **Odds** with **Vigi Odds**.
4. Complete full-time 1X2 markets show margin-free reference prices; unsupported or incomplete comparisons show a dash.
5. Return to Page 1 and confirm its current filter selections remain intact.

## Verification recorded for this change

Regression checks passed for odds filtering/listing combinations, local and cloud-row recipe round trips, legacy defaults, independent saved edits, bookmaker classification, Single, Combo, child strategies, strategy filters, Hollywood fusion and value calculations. The Expo web export passed. Full TypeScript and lint checks remain blocked by existing errors outside the changed logic. The additional strategyOddsFusion Node test cannot start because its runner cannot parse React Native Flow syntax. These instructions are a manual staging checklist; browser/staging scenarios have not been independently executed for this change.
