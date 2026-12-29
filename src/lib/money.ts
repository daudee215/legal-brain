/** Rupee amounts for the screen, kept apart from the dashboard widgets so a page does not load the charts just to print one. */
export const pkr = (n: number) => `Rs ${n.toLocaleString('en-PK')}`;

/** Why a payment, promise or expense was not saved (the message of the save itself), in the app's language. */
export const moneyError = (t: (key: string, vars?: undefined, fallback?: string) => string, m: string) => m && t(`money.err.${m}`, undefined, m);
