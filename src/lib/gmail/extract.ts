type Part = { mimeType?: string; body?: { data?: string }; parts?: Part[] };
export type GmailMessage = { id: string; internalDate?: string; payload?: { headers?: { name: string; value: string }[]; mimeType?: string; body?: { data?: string }; parts?: Part[] } };
export type Detected = { gmail_message_id: string; transaction_type: "income" | "expense" | "transfer" | "refund" | "credit_card_payment"; amount_paise: number; currency_code: "INR"; transaction_date: string; description: string; payment_source: string | null; payment_method: string | null; transaction_reference: string | null; destination_card_last_four: string | null; review_status: "needs_review" | "reversal_initiated_unconfirmed" | "destination_selected_review_only"; sender: string | null };
export type RejectionReason = "otp_promotion" | "collect_request" | "pending_or_failed" | "balance_alert" | "credit_card_bill_payment" | "cred_payment_ambiguous" | "body_not_available" | "amount_missing_or_ambiguous" | "amount_marker_missing" | "amount_marker_unparsed" | "amount_multiple_matches" | "amount_invalid" | "transaction_type_unrecognized" | "date_missing_or_invalid";
export type BodyFormat = "plain_text" | "html_fallback" | "missing";
export type ExtractionResult = { detected: Detected | null; rejection: RejectionReason | null; bodyFormat: BodyFormat };

function decode(data?: string) { if (!data) return ""; try { return Buffer.from(data, "base64url").toString("utf8"); } catch { return ""; } }
function partText(part: Part | undefined, mimeType: "text/plain" | "text/html"): string {
 if (!part) return "";
 if (part.mimeType?.split(";")[0].trim().toLowerCase() === mimeType) return decode(part.body?.data);
 return (part.parts ?? []).map(child => partText(child, mimeType)).filter(Boolean).join("\n");
}
function htmlToText(html: string): string {
 return html
  .replace(/<(script|style|head)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
  .replace(/<\s*br\b[^>]*>|<\/(?:p|div|tr|li|h[1-6])\s*>/gi, "\n")
  .replace(/<[^>]*>/g, " ")
  .replace(/&#x([\da-f]{1,6});?/gi, (_match, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
  .replace(/&#(\d{1,7});?/g, (_match, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
  .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
  .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");
}
function header(message: GmailMessage, name: string) { return message.payload?.headers?.find(h => h.name.toLowerCase() === name.toLowerCase())?.value ?? ""; }
const clean = (s: string) => s.replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/\s+/g, " ").trim();

export function extractTransaction(message: GmailMessage): ExtractionResult {
 const plain = partText(message.payload, "text/plain");
 const html = plain ? "" : partText(message.payload, "text/html");
 const bodyFormat: BodyFormat = plain ? "plain_text" : html ? "html_fallback" : "missing";
 const body = clean(plain || htmlToText(html));
 const subject = clean(header(message, "subject"));
 const content = `${subject} ${body}`.slice(0, 30_000);
 const lower = content.toLowerCase();
 const reject = (rejection: RejectionReason): ExtractionResult => ({ detected: null, rejection, bodyFormat });

 if (bodyFormat === "missing") return reject("body_not_available");
 if (/\b(otp|one[ -]?time password|verification code|promotional|offer|coupon|sale|newsletter|unsubscribe)\b/i.test(lower)) return reject("otp_promotion");
 if (/\b(collect request|upi collect|request(?:ed)? you to pay|approve (?:the )?upi request|request for payment)\b/i.test(lower)) return reject("collect_request");
 if (/\b(pending|processing|in progress|awaiting confirmation|failed|unsuccessful|declined|rejected|could not be processed|not completed)\b/i.test(lower)) return reject("pending_or_failed");
 if (/\b(balance alert|available balance|minimum balance|low balance|balance is)\b/i.test(lower) && !/\b(debited|credited|purchase|spent|refund|transfer|transaction)\b/i.test(lower)) return reject("balance_alert");
 const isCredClub = /\bCRED\s+Club\b/i.test(content);
 const isUpi = /\bUPI\b/i.test(content);
 const isDebit = /\b(?:is\s+)?debited\s+from\s+your\s+account\b|\bdebit(?:ed)?\b/i.test(lower);
 const isCredCardSettlement = isCredClub && isUpi && isDebit;
 if (/\b(credit card bill|card bill payment|bill payment received|payment towards (your )?card)\b/i.test(lower) && !isCredCardSettlement) return reject("credit_card_bill_payment");
 if (isCredClub && isUpi && !isCredCardSettlement) return reject("cred_payment_ambiguous");
 const isCreditCard = /\bcredit\s+card\b/i.test(content);

 const currencyRe = /(?:₹|\bINR\b|\bRs\.?)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;
 const markers = [...content.matchAll(/₹|\bINR\b|\bRs\.?/gi)];
 const values = [...content.matchAll(currencyRe)].map(match => match[1].replace(/,/g, ""));
 if (markers.length === 0) return reject("amount_marker_missing");
 if (markers.length > 1) return reject("amount_multiple_matches");
 if (values.length === 0) return reject("amount_marker_unparsed");
 if (values.length > 1) return reject("amount_multiple_matches");
 const amountMatch = /^(\d+)(?:\.(\d{1,2}))?$/.exec(values[0]);
 if (!amountMatch) return reject("amount_invalid");
 const paise = Number(BigInt(amountMatch[1]) * BigInt(100) + BigInt((amountMatch[2] ?? "").padEnd(2, "0") || "0"));
 if (!Number.isSafeInteger(paise) || paise <= 0) return reject("amount_invalid");

 let transaction_type: Detected["transaction_type"];
 if (/\b(refund|reversed|reversal|cashback credited)\b/i.test(lower)) transaction_type = "refund";
 else if (isCredCardSettlement) transaction_type = "credit_card_payment";
 else if (isCreditCard && /\b(purchase|transaction|used|charged|spent|retail)\b/i.test(lower)) transaction_type = "expense";
 else if (/\bis debited from your account\b/i.test(lower) || /\b(debited|spent|purchase|paid to|upi payment|pos transaction|withdrawn|withdrawal|card used|transaction at)\b/i.test(lower)) transaction_type = "expense";
 else if (/\b(transfer|transferred|sent to|imps to|neft to|rtgs to)\b/i.test(lower)) transaction_type = "transfer";
 else if (/\b(credited|received|salary|deposit received|upi payment from|refund)\b/i.test(lower)) transaction_type = "income";
 else return reject("transaction_type_unrecognized");

 const numericDate = body.match(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})\b/);
 const monthDate = body.match(/\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s*,?\s+(\d{4})\b/i);
 let day: number, month: number, year: number;
 if (numericDate) {
  day = Number(numericDate[1]); month = Number(numericDate[2]); const rawYear = Number(numericDate[3]);
  year = numericDate[3].length === 2 ? (rawYear <= 69 ? 2000 + rawYear : 1900 + rawYear) : rawYear;
 } else if (monthDate) {
  const monthNumber: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  day = Number(monthDate[1]); month = monthNumber[monthDate[2].slice(0, 3).toLowerCase()]; year = Number(monthDate[3]);
 } else return reject("date_missing_or_invalid");
 const dateValue = new Date(Date.UTC(year, month - 1, day));
 if (dateValue.getUTCFullYear() !== year || dateValue.getUTCMonth() !== month - 1 || dateValue.getUTCDate() !== day) return reject("date_missing_or_invalid");

 const transaction_date = dateValue.toISOString().slice(0, 10);
 const senderHeader = header(message, "from");
 const sender = /\bHDFC\s+Bank\b/i.test(content) ? "HDFC Bank" : senderHeader ? clean(senderHeader).slice(0, 160) : null;
 const sourceMatch = content.match(/\b(?:account|a\/c|card)\b.{0,24}?\b(?:ending(?:\s+in)?|no\.?|number)\s*(?:[*xX-]*\s*)?(\d{4,})/i);
 const payment_source = sourceMatch ? `${isCredCardSettlement ? "Account" : isCreditCard ? "Credit card" : "Account"} ending ${sourceMatch[1].slice(-4)}` : null;
 const destinationCardMatch = isCredCardSettlement ? content.match(/\b(?:credit\s+card|card)\s+(?:ending(?:\s+in)?|no\.?|number)\s*(?:[*xX-]*\s*)?(\d{4})\b/i) : null;
 const vpaPayee = content.match(/\btowards\s+(?:the\s+)?VPA\s+(.+?)\s+on\s+\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/i);
 const merchant = content.match(/\b(?:at|to|from|merchant)\s+([A-Za-z0-9&.' -]{2,50}?)(?:\s+(?:on|using|via|ref|txn|transaction|was|has\s+been)|[,\.\n]|$)/i);
 let description = isCredCardSettlement ? "CRED Club" : vpaPayee ? `VPA ${clean(vpaPayee[1])}` : merchant?.[1]?.trim() ?? header(message, "subject");
 if (!description) description = transaction_type === "transfer" ? "UPI / bank transfer" : transaction_type === "refund" ? "Refund" : "Bank transaction";
 const referenceMatch = /\bUPI\s+transaction\s+reference\s+(?:no\.?|number|#)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/-]{3,39})/i.exec(content);
 const payment_method = isCreditCard ? "Credit card" : /\bUPI\b/i.test(content) ? "UPI" : null;
 const reversalInitiated = transaction_type === "refund" && /\b(?:reversal|refund)\b[\s\S]{0,120}\binitiated\b|\binitiated\b[\s\S]{0,120}\b(?:reversal|refund)\b/i.test(content);
 return { detected: { gmail_message_id: message.id, transaction_type, amount_paise: paise, currency_code: "INR", transaction_date, description: clean(description).slice(0, 240), payment_source, payment_method, transaction_reference: referenceMatch?.[1]?.slice(0, 100) ?? null, destination_card_last_four: destinationCardMatch?.[1] ?? null, review_status: reversalInitiated ? "reversal_initiated_unconfirmed" : "needs_review", sender }, rejection: null, bodyFormat };
}
