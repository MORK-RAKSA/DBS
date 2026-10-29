# Cambodia administrative address dataset

Bundled file: `src/data/cambodia/address-data.json` (lazy-loaded, ~1.2 MB, fully offline).

Counts in the bundled version:

| Level | Count |
| --- | --- |
| Province / Capital | 25 |
| District / Khan | 203 |
| Commune / Sangkat | 1,646 |
| Village | 14,372 |

Each level carries a stable code, Khmer label and English label. The dataset version string is stored
in the JSON and copied onto every address a user saves.

## Provenance

The dataset was assembled from a public Cambodia administrative-units dataset (province/district/
commune/village codes and Khmer/English names) and validated for counts and parent-child
consistency during generation. The source is not an official live feed; administrative boundaries
change, and names can differ between sources.

Before using this for official reporting, the school should compare a sample against the current
list published by the Ministry of Interior / National Institute of Statistics and replace the JSON if
needed. Keep the same shape:

```json
{
  "version": "2024.1",
  "generatedAt": "…",
  "source": "…",
  "counts": { "provinces": 25, "districts": 203, "communes": 1646, "villages": 14372 },
  "provinces": [
    {
      "code": "12",
      "km": "ភ្នំពេញ",
      "en": "Phnom Penh",
      "type": "Capital",
      "districts": [
        { "code": "1201", "km": "…", "en": "…", "type": "Khan",
          "communes": [
            { "code": "120101", "km": "…", "en": "…", "type": "Sangkat",
              "villages": [{ "code": "12010101", "km": "…", "en": "…" }] }
          ] }
      ]
    }
  ]
}
```

## Update process

1. Obtain a validated dataset; record its source, retrieval date and version.
2. Replace `address-data.json` and bump `version`.
3. Run `npm test` — the suite asserts the counts; update the expected counts only after verifying the
   new dataset.
4. Check the cascade helpers (`tests/business.test.ts`): changing a province/ district must clear
   children.
5. Do **not** rewrite stored records. Addresses keep a label snapshot (`snapshot.provinceKm`, …) and
   the dataset version, so historical records remain readable even if a village code disappears.

## Selection behaviour

- Province → District → Commune → Village are dependent dropdowns with search.
- Changing a parent immediately clears all descendants so an orphaned code cannot be saved.
- House number, street and additional information are free text (max lengths enforced).
- Validation on save checks that selected children really belong to their parents.

## Privacy

An address is personal data. It is encrypted in local storage and Drive like every other record, and
is included in exports only for users with the relevant report permissions.
