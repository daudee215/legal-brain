import type { Entry } from './i18n-dict';

/** Sharing with the chamber / firm, private items and My vs Chamber schedule. Keys: `share.`, `private.`, `schedule.`. */
export const PRIVATE = {
  'share.label.chamber': { en: 'Share with chamber', ur: 'چیمبر کے ساتھ شیئر کریں' },
  'share.label.firm': { en: 'Share with firm', ur: 'فرم کے ساتھ شیئر کریں' },
  'share.on.chamber': { en: 'Everyone in the chamber can see this.', ur: 'چیمبر میں سب اسے دیکھ سکتے ہیں۔' },
  'share.on.firm': { en: 'Everyone in the firm can see this.', ur: 'فرم میں سب اسے دیکھ سکتے ہیں۔' },
  'share.off': {
    en: 'Only you can see this. It is kept out of the shared data, so seniors cannot see it either.',
    ur: 'اسے صرف آپ دیکھ سکتے ہیں۔ یہ مشترکہ ریکارڈ میں نہیں جاتا، اس لیے سینئر بھی اسے نہیں دیکھ سکتے۔',
  },
  'share.offCase': {
    en: 'Only you will see this case, with its hearings, notes, tasks, fees and files.',
    ur: 'یہ مقدمہ، اس کی پیشیاں، نوٹس، کام، فیس اور فائلیں صرف آپ دیکھ سکیں گے۔',
  },
  'share.lockedCase': { en: 'Its case is private, so this stays with you too.', ur: 'اس کا مقدمہ نجی ہے، اس لیے یہ بھی صرف آپ کے پاس رہے گا۔' },
  'share.deviceOnly': {
    en: 'Private items are kept on this device only until your account’s private storage is switched on.',
    ur: 'جب تک آپ کے اکاؤنٹ کی نجی اسٹوریج چالو نہیں ہوتی، نجی چیزیں صرف اسی ڈیوائس پر رہیں گی۔',
  },
  'private.badge': { en: 'Only you', ur: 'صرف آپ' },
  'private.badgeTitle': { en: 'Private: only you can see this', ur: 'نجی: اسے صرف آپ دیکھ سکتے ہیں' },
  'schedule.label': { en: 'Whose schedule to show', ur: 'کس کا شیڈول دکھائیں' },
  'schedule.mine': { en: 'My schedule', ur: 'میرا شیڈول' },
  'schedule.chamber': { en: 'Chamber schedule', ur: 'چیمبر کا شیڈول' },
  'schedule.firm': { en: 'Firm schedule', ur: 'فرم کا شیڈول' },
  'schedule.mineHint': { en: 'Cases assigned to you and your private items.', ur: 'آپ کو سونپے گئے مقدمات اور آپ کی نجی چیزیں۔' },
  'schedule.chamberHint': { en: 'Everything shared in the chamber.', ur: 'چیمبر میں شیئر کی گئی ہر چیز۔' },
  'schedule.firmHint': { en: 'Everything shared in the firm.', ur: 'فرم میں شیئر کی گئی ہر چیز۔' },
  'library.privateStore': {
    en: 'Only you can see this shelf: your books are kept in your own private storage, not in the chamber’s shared data.',
    ur: 'یہ شیلف صرف آپ دیکھ سکتے ہیں: آپ کی کتابیں آپ کی اپنی نجی اسٹوریج میں رہتی ہیں، چیمبر کے مشترکہ ریکارڈ میں نہیں۔',
  },
} satisfies Record<string, Entry>;
