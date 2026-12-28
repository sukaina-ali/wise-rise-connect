const EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const UR = ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر']

export const monthName = (month: string) => EN[Number(month.slice(5, 7)) - 1]

function monthList(months: string[], language: 'ur' | 'en') {
  const names = months.map((m) => `${(language === 'ur' ? UR : EN)[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`)
  const last = names.pop()!
  return names.length ? `${names.join(language === 'ur' ? '، ' : ', ')} ${language === 'ur' ? 'اور' : 'and'} ${last}` : last
}

export type FeeFacts = { guardian: string; student: string; class: string; section: string; balance: number; months: string[] }

/** The wording is fixed and the facts come from records, so the amount is always the real one. */
export function feeMessage(kind: 'reminder' | 'receipt', language: 'ur' | 'en', f: FeeFacts) {
  const amount = f.balance.toLocaleString('en-US'), months = monthList(f.months, language), child = `${f.student}, Class ${f.class}-${f.section}`
  if (language === 'en') {
    return kind === 'reminder'
      ? `Assalam-o-alaikum ${f.guardian}. This is a reminder that the fees for ${child}, are overdue for ${months}. The amount now due is PKR ${amount}. If you have already paid, please share the stamped bank challan so we can verify it. Wise and Rise School, Accounts Office`
      : `Assalam-o-alaikum ${f.guardian}. Thank you for letting us know you paid the fees for ${child}, for ${months}. Our records do not show a verified payment yet. Please share a photo of the stamped bank challan so the accounts office can confirm it. Until then the amount due is PKR ${amount}. Wise and Rise School, Accounts Office`
  }
  const pupil = `${f.student} (کلاس ${f.class}-${f.section})`
  return kind === 'reminder'
    ? `السلام علیکم ${f.guardian}۔ یہ یاد دہانی ہے کہ ${pupil} کی ${months} کی فیس ابھی تک جمع نہیں ہوئی۔ واجب الادا رقم ${amount} روپے ہے۔ اگر آپ ادائیگی کر چکے ہیں تو براہِ کرم بینک کی مہر والا چالان بھیج دیجیے تاکہ ہم تصدیق کر سکیں۔ وائز اینڈ رائز اسکول، اکاؤنٹس آفس`
    : `السلام علیکم ${f.guardian}۔ ادائیگی کی اطلاع دینے کا شکریہ۔ ہمارے ریکارڈ میں ابھی ${pupil} کی ${months} کی فیس کی تصدیق شدہ ادائیگی موجود نہیں ہے۔ براہِ کرم بینک کی مہر والے چالان کی تصویر بھیج دیجیے۔ تصدیق ہونے تک واجب الادا رقم ${amount} روپے ہے۔ وائز اینڈ رائز اسکول، اکاؤنٹس آفس`
}

export function whatsappLink(phone: string, text: string) {
  return `https://wa.me/${phone.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`
}
