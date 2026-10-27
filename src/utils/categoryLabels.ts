// Imported labels can contain invisible controls (for example U+0008).
// Preserve meaningful internal spaces such as "건강 유지비".
export const normalizeCategoryLabel = (value: string): string =>
  Array.from(value)
    .filter(character => {
      const code = character.codePointAt(0)!;
      return code > 0x1f && !(code >= 0x7f && code <= 0x9f)
        && code !== 0x200b && code !== 0xfeff;
    })
    .join('')
    .trim();

export const normalizeCategoryFields = <T extends { category: string; subCategory?: string }>(row: T): T => ({
  ...row,
  category: normalizeCategoryLabel(row.category),
  ...(row.subCategory !== undefined ? { subCategory: normalizeCategoryLabel(row.subCategory) } : {}),
});
