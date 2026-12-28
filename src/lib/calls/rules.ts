import { plainDigits } from '../numbers'

export const MAX_WORDS = 60
export const CALL_HOURS = { from: 9, to: 21 }
export const MAX_CALLS = 2
export const CALL_DAYS = 7

export const countWords = (text: string) => text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length

/** Urdu text can hold the same letter or number in several forms, so make them one form before checking. */
function plain(text: string) {
  return plainDigits(text.normalize('NFC'))
    .replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/[\u064B-\u0652\u200B-\u200F]/g, '')
}

const MONEY = /\b(pkr|rs|rupees?|rupay|rupaye|hundred|thousand|lakh|lac|crore)\b|₨|\/-|\d\s*k\b|روپ|ہزار|لاکھ|کروڑ|(^|\s)سو(\s|$)/i

// Rs2000, without a space, has no word ending after Rs.
const MONEY_NUMBER = /\b(pkr|rs)\.?\s*\d/i
// A year counts as a year only straight after a month. Anywhere else, 2050 could be an amount.
const MONTH = 'january|february|march|april|may|june|july|august|september|october|november|december|جنوری|فروری|مارچ|اپریل|مئی|جون|جولائی|اگست|ستمبر|اکتوبر|نومبر|دسمبر'
const YEAR = new RegExp(`(\\d{1,2}\\s+(${MONTH})\\s*[,،]?|(${MONTH}))\\s*20\\d\\d(?!\\d)`, 'gi')

function saysAmount(text: string) {
  if (MONEY.test(text) || MONEY_NUMBER.test(text) || /\d,\d{3}/.test(text)) return true
  return (text.replace(YEAR, '$1').match(/\d+/g) ?? []).some((n) => Number(n) >= 100)
}

/** The rules every call script must pass. Returns the reasons it fails, or an empty list. */
export function checkScript(script: string, language: 'ur' | 'en'): string[] {
  const text = plain(script), reasons: string[] = []
  const words = countWords(text)
  if (!words) return ['The script is empty.']
  if (words > MAX_WORDS) reasons.push(`It has ${words} words. The most allowed is ${MAX_WORDS}.`)

  const opening = text.split(/\s+/).slice(0, 25).join(' ')
  const automated = language === 'en'
    ? /automated message from (the )?wise (and|&) rise school/i.test(opening)
    : /خودکار پیغام/.test(opening) && /وائز اینڈ رائز ا?سکول/.test(opening)
  if (!automated) reasons.push('It must open by saying it is an automated message from Wise and Rise School.')

  const choices = text.split(/[.۔!؟?\n]+/).filter((sentence) => /press|دبا/i.test(sentence)).join(' ')
  const missing = ['1', '2', '9'].filter((key) => !new RegExp(`(^|\\D)${key}(\\D|$)`).test(choices))
  if (missing.length) reasons.push(`It must offer ${missing.map((key) => `press ${key}`).join(' and ')}.`)

  if (saysAmount(text)) reasons.push('It says a money amount. Calls must never say an amount.')

  const urdu = (text.match(/[\u0600-\u06FF]/g) ?? []).length, latin = (text.match(/[a-z]/gi) ?? []).length
  if (language === 'ur' ? urdu < latin : latin < urdu) reasons.push(`It must be in ${language === 'ur' ? 'Urdu' : 'English'}, the language this parent chose.`)
  return reasons
}

/** Who may be called, and when. The time is passed in, so tests can use a fake clock. */
export function callingRules({ now, optedOut, rangAt, hoursOverride }: { now: Date; optedOut: boolean; rangAt: string[]; hoursOverride: boolean }): string[] {
  const reasons: string[] = []
  if (optedOut) reasons.push('This guardian opted out of automated calls.')
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Karachi' }).format(now))
  if (!hoursOverride && (hour < CALL_HOURS.from || hour >= CALL_HOURS.to)) reasons.push('Calls are allowed only from 9 am to 9 pm in Karachi.')
  const since = now.getTime() - CALL_DAYS * 86_400_000
  if (rangAt.filter((at) => Date.parse(at) > since).length >= MAX_CALLS) reasons.push(`This guardian already had ${MAX_CALLS} calls in the last ${CALL_DAYS} days.`)
  return reasons
}
