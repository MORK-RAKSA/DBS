# Khmer typography and the Khmer OS Battambang font

## What the app does

The UI, printed reports and generated documents request this stack, in order:

```css
'Khmer OS Battambang', 'Noto Sans Khmer', 'Khmer Sangam MN', 'Battambang', 'Inter',
ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif
```

- **No font binary is bundled in this repository.** The app relies on the font installed on the
  operating system and falls back safely if it is missing.
- Windows and macOS do not ship Khmer OS Battambang by default. Install it (see below) on each
  school computer, or accept the fallback (Noto Sans Khmer / Battambang / system Khmer font).
- Excel exports contain Unicode Khmer but SheetJS Community Edition cannot set a cell font; the
  reader's default font is used. CSV is UTF-8 with BOM. Print/PDF uses the stack above.

## Licensing

Khmer OS fonts, including Khmer OS Battambang, are distributed under the **GNU Lesser General Public
License, version 2.1 or later** (LGPL-2.1+), per the Khmer Software Initiative / KhmerOS project and
distribution packages (e.g. Fedora `khmer-os-battambang-fonts`, openSUSE fontinfo).

Redistribution is permitted under the LGPL, but if you choose to bundle the `.ttf` in an installer
you must:

1. include the LGPL-2.1 license text and the font's copyright notice;
2. keep the font separable/replaceable (do not statically embed it in a way that prevents
   replacement);
3. avoid implying endorsement by the KhmerOS project.

Because bundling changes the distribution obligations, this project leaves the font out and
documents installation instead. Verify the license file shipped with the exact font version you use;
do not rely on this summary as legal advice.

Google's **Battambang** (OFL) and **Noto Sans Khmer** (OFL) are alternative open fonts that may be
bundled under the SIL Open Font License with its notice; either would be a simpler bundling choice
than Khmer OS Battambang if the school does not require the latter.

## Installing Khmer OS Battambang

- **Windows:** download from the KhmerOS project (SourceForge, `KhmerOSbattambang.ttf`), right-click →
  Install for all users.
- **macOS:** open the `.ttf` in Font Book → Install.
- Restart the app after installing so the WebView picks up the font.
- For printed reports, the font must be installed on the computer that prints.

## Rendering checks

Khmer is a complex script; verify:

- no dotted circles or broken vowel signs in tables and narrow columns;
- line height is sufficient (the stylesheet sets a Khmer-friendly line height);
- PDF/print output uses the same stack and does not clip diacritics;
- mixed Khmer/English labels align acceptably (Khmer OS fonts are designed with matching metrics);
- exported files open with readable Khmer in Excel and LibreOffice.

Use the browser preview and the system print dialog ("Save as PDF") for a quick visual check.
