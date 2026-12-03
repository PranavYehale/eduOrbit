# Assessment engine

EduOrbit does **not** hard-code an SPPU marking scheme. Rules differ by program, syllabus pattern, year and course type, so administrators configure **assessment schemes**. Courses reference one scheme version.

## Concepts

| Term | Meaning |
|---|---|
| Scheme | Named and **versioned** set of components with a total (e.g. "Theory IA, 2019 Pattern" v2, 30 marks), optional pass %, and rounding (0–2 decimals). Saving under an existing name creates v+1 and deactivates older versions. Courses already using an older version keep it. |
| Component | Part of the scheme with a key, a weight (the marks it contributes) and an aggregation rule. The weights must add up to the scheme total (validated). |
| Item | Something assessed: a **published/closed assignment** or **quiz** linked to the component, or a **manual mark entry** (e.g. an offline unit test, keyed by title) |

## Calculation (`packages/shared/src/assessment.ts`, version `eo-ia-1.0`)

For each student and component:

```
item fraction        = min(1, obtained / maximum)            (missing or unpublished → 0)
AVERAGE              = mean(item fractions)
BEST_N               = mean(top N item fractions)            (N capped at the item count)
SUM                  = Σ obtained / Σ maximum                (weights items by their maximum)
contribution         = component fraction × component weight
total                = round(Σ contributions, roundTo)
percent              = total / scheme total × 100
passed               = percent ≥ passingPercent              (null if no pass % set)
```

Rules:

- **Only published marks are used.** Draft, submitted and approved evaluations are ignored until published. Manual marks count only after "Save & publish".
- For assignments, the student's most recent **published** evaluation is used (so a resubmission being re-marked doesn't drop their mark).
- For quizzes, the student's best submitted attempt is used, once results are released (or immediately, if the quiz shows results immediately).
- Late penalties are already applied in the assignment's `final_marks` (`awarded − awarded × penalty%`, never below 0).
- Components with no items contribute 0. Unlinked items are listed as "Not counted".

Every computed row carries a human-readable explanation, for example: `Average of best 2 of 3 item(s) → 63.33% × 15 = 9.5`. Faculty see it per student in the Internal marks tab; students see their own breakdown on My marks.

## Workflow

1. **Admin** creates a scheme (Admin → Assessment schemes).
2. **Course owner** chooses it in course Settings. Changing it later is blocked once assignments are linked to its components.
3. **Faculty** link assignments and quizzes to components, and enter manual marks for offline assessments.
4. Marks are evaluated and **published** as usual.
5. **Owner finalises.** This writes `internal_marks_snapshots` (breakdown JSON, total, calc version, scheme id) for every enrolled student. Re-finalising replaces the snapshots and resets approval.
6. **HOD approves** (requires `marks.approve` and oversight of the department).
7. **Admin locks the semester** (`marks.lock`). While locked, nobody can save, finalise or publish evaluations or manual marks for any course in that semester (409). Unlocking requires the same permission. Both actions are audited.
8. **Export** to Excel or CSV. Exported totals equal the snapshot or computed totals (verified by an integration test). Cells starting with `= + - @` are escaped to prevent spreadsheet formula injection.

## Tested examples

From `apps/api/src/rules.spec.ts` and the workflow integration test:

- AVERAGE of 8/10, 6/10 and missing, weight 10 → 4.667
- BEST_N(2) of 12/30, 27/30, 20/30, weight 15 → ((0.9 + 0.667) / 2) × 15 = 11.75
- SUM of 5/10 and 20/30, weight 20 → 25/40 × 20 = 12.5
- Unit tests 18/30 and 20/30, best 2, weight 15 → 9.5 (end-to-end through the API)

## University integration

There is no assumption that SPPU exposes an API. EduOrbit never scrapes portals or stores portal credentials. The supported path is Excel/CSV export in the column layout your examination cell requires. Adjust `AssessmentService.exportInternal` if a fixed template is mandated.
