# Bulk Upload Questionnaires from Excel

## Overview

Create a feature to bulk upload the entire Questionnaires hierarchy (Levels → Units → Tasks → Lessons → Questions) from an Excel file. The upload will **fully replace** existing questionnaire data. A demo/template Excel file will also be provided for download.

---

## Architecture

### Data Flow

```mermaid
flowchart TD
    A[Admin uploads Excel file] --> B[POST /api/globals/questionnaires/bulk-upload]
    B --> C[Parse Excel with exceljs]
    C --> D[Validate sheet structure]
    D --> E{Valid?}
    E -->|No| F[Return 400 with errors]
    E -->|Yes| G[Transform rows into nested Payload structure]
    G --> H[Call payload.updateGlobal - questionnaires]
    H --> I[Return 200 success with summary]
    
    J[Admin requests template] --> K[GET /api/globals/questionnaires/bulk-upload-template]
    K --> L[Return demo Excel file]
```

---

## Excel File Structure

The Excel file uses a **flat denormalized approach** — one row per question — with hierarchy columns that define the nesting. This makes it easy to author in any spreadsheet tool.

### Sheet: `Questions`

| Column | Required | Description |
|--------|----------|-------------|
| `levelTitle` | ✅ | Level name |
| `unitTitle` | ✅ | Unit name |
| `unitDescription` |  | Unit description text |
| `unitIconMediaFilename` |  | Filename of unit icon already in `questionnaires-media` |
| `achievementTitle` | ✅ | Unit achievement title |
| `taskTitle` | ✅ | Task name |
| `isGiftBox` |  | `TRUE` or `FALSE` - is this task a gift box |
| `lessonTitle` | ✅ | Lesson name |
| `isExam` |  | `TRUE` or `FALSE` - is this lesson an exam |
| `questionType` | ✅ | One of: `learn`, `true_false`, `mcq`, `fill_blank`, `pair_matching`, `word_making`, `sentence_making` |
| `questionTitle` | ✅ | The question text |
| `questionMediaType` |  | `image` or `audio` - type of question-level media |
| `questionMediaFilename` |  | Filename of media already in `questionnaires-media` |
| `answer` | ✅ | JSON string representing the answer - format depends on questionType |

### Answer Format by Question Type

| Type | Answer JSON Format |
|------|-------------------|
| `learn` | `{"content": "explanation text or JSON object"}` |
| `true_false` | `{"correct": true}` or `{"correct": false}` |
| `mcq` | `[{"title": "Option A", "isCorrect": true, "mediaType": "image", "mediaFilename": "opt.png"}, {"title": "Option B", "isCorrect": false}]` |
| `fill_blank` | `[{"title": "Option A", "isCorrect": true}, {"title": "Option B", "isCorrect": false}]` |
| `pair_matching` | `[{"leftTitle": "Cat", "RightTitle": "قطة", "leftMediaType": "image", "leftMediaFilename": "cat.png"}]` |
| `word_making` | `[{"title": "H", "orderNumber": 1}, {"title": "e", "orderNumber": 2}, {"title": "l", "orderNumber": 3}]` |
| `sentence_making` | `[{"title": "I", "orderNumber": 1}, {"title": "am", "orderNumber": 2}, {"title": "happy", "orderNumber": 3}]` |

---

## Endpoint Specifications

### 1. `POST /bulk-upload` — Upload Excel

- **Auth**: Admin only
- **Content-Type**: `multipart/form-data`
- **Body**: `file` field with `.xlsx` file
- **Response 200**:
  ```json
  {
    "success": true,
    "summary": {
      "levels": 3,
      "units": 9,
      "tasks": 27,
      "lessons": 81,
      "questions": 243
    }
  }
  ```
- **Response 400**:
  ```json
  {
    "success": false,
    "errors": ["Row 5: Missing required field questionType", "Row 12: Invalid questionType value"]
  }
  ```

### 2. `GET /bulk-upload-template` — Download Template

- **Auth**: Admin only
- **Response**: Excel file download with headers pre-filled and 2-3 example rows per question type

---

## File Structure

```
src/collections/Questionnaires/
├── endpoints/
│   ├── bulkUploadHandler.ts          # POST handler - parse & save
│   └── bulkUploadTemplateHandler.ts  # GET handler - serve template
├── utils/
│   ├── parseExcelToQuestionnaires.ts # Excel → nested Payload structure
│   └── resolveMediaFilename.ts       # Lookup media ID by filename
└── index.ts                          # Register new endpoints
```

---

## Processing Logic

### `parseExcelToQuestionnaires.ts`

1. Read all rows from `Questions` sheet
2. Group rows by `levelTitle` → `unitTitle` → `taskTitle` → `lessonTitle` preserving order of appearance
3. For each question row, parse the `answer` JSON column based on `questionType`
4. Resolve media filenames to actual media IDs by querying `questionnaires-media` collection
5. Build the nested structure matching the Payload global schema
6. The `setOrderFields` hook will auto-assign order numbers on save

### Media Resolution

Media files referenced in the Excel must already exist in the `questionnaires-media` collection. The parser will:
1. Collect all unique media filenames from the Excel
2. Batch-query the `questionnaires-media` collection by filename
3. Build a filename → ID map
4. Replace filenames with IDs in the final structure
5. Report errors for any filenames not found

---

## Dependencies

- **`exceljs`** — Read/write Excel files. Mature, well-maintained, supports streaming for large files.

---

## Validation Rules

1. Required columns must not be empty
2. `questionType` must be one of the 7 valid values
3. `answer` must be valid JSON
4. `answer` structure must match the expected format for its `questionType`
5. Media filenames, if provided, must exist in `questionnaires-media`
6. At least one row must exist in the file

---

## Security

- Endpoint is admin-only (check `req.user` and role)
- File size limit enforced by Payload upload config (1MB default — may need increase for large Excel files)
- JSON answer parsing is wrapped in try/catch to prevent injection

---

## Demo Excel Content

The template will include example rows covering:
- 2 Levels
- 2 Units per Level  
- 1 Task per Unit
- 1 Lesson per Task
- 1 question of each type (7 total across lessons)

This gives admins a clear reference for how to structure their data.
