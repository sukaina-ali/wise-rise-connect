/** Urdu and Arabic digits as English ones, so every check sees the same number. */
export const plainDigits = (text: string) => text.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0)).replace(/٬/g, ',')

/** Every number in a text, however its digits are written. Commas inside a number don't count. */
export const numbersIn = (text: string) => (plainDigits(text).replace(/(\d),(?=\d{3})/g, '$1').match(/\d+/g) ?? []).map(Number)
