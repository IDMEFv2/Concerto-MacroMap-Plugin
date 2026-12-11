
# Macro Map – Import File Guide

This document describes the structure and rules of the data used to import assets into the Macro Map.

It explains **which fields are required**, **what they represent**, and **which values are allowed**.

**Important: the upload is supported only in CSV format.**  
A sample template is provided both as CSV and XLSX: the XLSX version is available only for convenience (for example, to edit the data using spreadsheet software) and must be exported or converted to CSV before uploading.

---

## Supported Upload Format

- **Upload format:** CSV only
- **Sample templates provided:**
  - **CSV** – ready to be uploaded without modifications
  - **XLSX** – provided for editing convenience only; must be converted to CSV before upload

All validation rules described in this document apply to the data structure itself, regardless of how the template was initially edited.

---

This structure is identical across all supported file formats.

---

## Column Order

The complete CSV header is:

```
Number;EntityName;Nationality;Location;Latitude;Longitude;Icon;IconSize;NamePos;NameZoom;AlertPos;AlertZoom;LinksTo
```

Only the following columns are strictly required and must always be present:

```
Number;EntityName;Nationality;Location;Latitude;Longitude
```

The following columns are optional and can be omitted from the file header:

```
Icon;IconSize;NamePos;NameZoom;AlertPos;AlertZoom;LinksTo
```

If one optional column is missing (or empty in a row), the system automatically applies these defaults:

```
Airport;32;Up;7;Right;7;
```

For `LinksTo`, the default is an empty string.

Columns whose name is not in the lists above are ignored: the upload still succeeds, and a message lists the ignored columns (useful to spot a misspelled column name, whose values would otherwise be replaced by the defaults).

---

## Field Details

### Number
- **Description:** Identifier of the asset, used by the `LinksTo` column of the other assets to refer to it
- **Type:** Integer
- **Rules:**
  - Required, must be an integer greater than or equal to **1**
  - Must be unique in the file: a repeated number rejects the import

---

### EntityName
- **Description:** Display name of the asset shown on the map, and logical identifier used to associate alerts and rules
- **Type:** Text
- **Rules:**
  - Must not be empty
  - Must match the entity name used by the alerting system
  - Used as the visible label on the map and internally to retrieve alerts and apply color rules

---

### Location
- **Description:** Name of the place where the asset is located
- **Type:** Text
- **Rules:**
  - Must not be empty

---

### Nationality
- **Description:** Country or region code used to display a flag badge on the marker icon
- **Type:** Text
- **Rules:**
  - The column is required, but its value can be empty (leave the field blank)
  - The value is not validated at import time
  - Should follow the ISO 3166-1 alpha-2 standard (e.g. `fr`, `us`, `de`, `it`), but exceptions are allowed for special regions, organizations, or subnational flags if present in the system
  - If the code does not correspond to an available flag image, the badge is automatically hidden
- **Notable exceptions:**
  - `eu` (European Union)
  - `asean` (ASEAN)
  - `arab` (Arab League)
  - `un` (United Nations)
  - `gb-eng`, `gb-sct`, `gb-wls`, `gb-nir` (UK subnational flags)
  - `es-ct`, `es-ga`, `es-pv` (Spanish regions)
  - Other codes as present in the `assets/flags` directory
- **Example:** `fr`, `eu`, `un`, `gb-eng`

---

### Latitude
- **Description:** Geographic latitude of the asset
- **Type:** Number
- **Rules:**
  - Must be a valid number
  - Range: **-90 to 90**

---

### Longitude
- **Description:** Geographic longitude of the asset
- **Type:** Number
- **Rules:**
  - Must be a valid number
  - Range: **-180 to 180**

---

### Icon
- **Description:** Icon type used to represent the asset on the map
- **Type:** Text
- **Rules:**
  - Optional field
  - Currently not validated against the list at import time
  - Must match one of the available icon types (case-sensitive)
  - Default value: `Airport`
- **Available values:**
  - `Administration`
  - `Airport`
  - `Bank`
  - `Hospital`
  - `Industry`
  - `Nuclear`
  - `Port`
  - `Radar`
  - `Telecom`
  - `Water`
  - `Drone`

---

### IconSize
- **Description:** Size of the marker icon in pixels
- **Type:** Integer
- **Rules:**
  - Optional field
  - Must be an integer
  - Must be greater than or equal to **0**
  - Default value: `32`

---

### NamePos
- **Description:** Position of the name label relative to the marker
- **Type:** Enum
- **Rules:**
  - Optional field
  - Default value: `Up`
- **Allowed values:**
  - `Up`
  - `Down`
  - `Left`
  - `Right`

---

### NameZoom
- **Description:** Minimum zoom level at which the name label becomes visible
- **Type:** Integer
- **Rules:**
  - Optional field
  - Must be an integer
  - Range: **3 to 12**
  - Default value: `7`

---

### AlertPos
- **Description:** Position of the alert badge relative to the marker
- **Type:** Enum
- **Rules:**
  - Optional field
  - Default value: `Right`
- **Allowed values:**
  - `Up`
  - `Down`
  - `Left`
  - `Right`

---

### AlertZoom
- **Description:** Minimum zoom level at which the alert badge becomes visible
- **Type:** Integer
- **Rules:**
  - Optional field
  - Must be an integer
  - Range: **3 to 12**
  - Default value: `7`

---

### LinksTo
- **Description:** Comma-separated list of `Number` values of the assets that this asset is visually connected to on the map (infrastructure links drawn as lines)
- **Type:** Text (optional)
- **Rules:**
  - Optional field
  - Not validated at import time
  - Can be empty (leave the field blank or use `""`)
  - Default value: empty string
  - Each value must be the `Number` of another asset in the file; unresolved or non-numeric values are silently ignored
- **Example:** `2,5` (links to the assets numbered 2 and 5)

---

## Zoom Levels Explained

Zoom levels define **when** labels and badges appear on the map.

**Important rule:**

> A higher zoom value means **more detail** (you are closer to the map).

**Examples:**
- Zoom 3: continent-level view
- Zoom 5: country-level view
- Zoom 7: regional view
- Zoom 10: city-level view

---

## Valid Values Summary

| Field             | Type     | Valid Values / Rules                             |
|-------------------|----------|--------------------------------------------------|
| Number            | Integer  | ≥ 1, unique in the file                          |
| EntityName        | Text     | Non-empty; serves as both display name and alert identifier |
| Location          | Text     | Non-empty                                        |
| Nationality       | Text     | ISO 3166-1 alpha-2 country code (e.g. `fr`)      |
| Latitude          | Number   | -90 to 90                                        |
| Longitude         | Number   | -180 to 180                                      |
| Icon              | Text     | Administration, Airport, Bank, Hospital, Industry, Nuclear, Port, Radar, Telecom, Water, Drone |
| IconSize          | Integer  | ≥ 0                                              |
| NamePos           | Enum     | Up, Down, Left, Right                            |
| NameZoom          | Integer  | 3 to 12                                          |
| AlertPos          | Enum     | Up, Down, Left, Right                            |
| AlertZoom         | Integer  | 3 to 12                                          |
| LinksTo           | Text     | Comma-separated list of Number values, can be an empty string |

---

## Common Errors

- Missing or misspelled field names (a misspelled optional column is ignored and its values are replaced by the defaults)
- Missing or repeated `Number`
- Empty `EntityName` or `Location` field
- Latitude or Longitude outside the valid range
- Invalid enum values (e.g. `UP` instead of `Up`)
- Non-integer zoom values
- `LinksTo` referencing a `Number` not present in the file (silently ignored at runtime, but the link will not be drawn)
- `Nationality` using an invalid or unsupported country code (the flag badge will be hidden automatically)

If any validation error is detected, the import is rejected.
