/**
 * Removes control characters, which a terminal obeys, from a string somebody else wrote. Line
 * breaks and tabs stay.
 */
function stripControlCharacters(text: string): string {
  return text.replace(/[^\P{Cc}\n\t]/gu, '');
}

export default stripControlCharacters;
