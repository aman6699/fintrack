import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { extractTransaction } from "./extract.ts";
import { matchCreditCardDestination } from "./card-matching.ts";

const hdfcFixture = readFileSync(new URL("./__fixtures__/hdfc-upi-debit.txt", import.meta.url), "utf8");
const hdfcHtmlFixture = readFileSync(new URL("./__fixtures__/hdfc-upi-debit.html", import.meta.url), "utf8");
const hdfcCardPurchaseFixture = readFileSync(new URL("./__fixtures__/hdfc-credit-card-purchase.txt", import.meta.url), "utf8");
const hdfcCardReversalFixture = readFileSync(new URL("./__fixtures__/hdfc-credit-card-reversal.txt", import.meta.url), "utf8");
const hdfcCredFixture = readFileSync(new URL("./__fixtures__/hdfc-cred-upi-settlement.txt", import.meta.url), "utf8");

function message(body, subject = "Transaction alert", from = "Example Bank <alerts@example.test>") {
  return {
    id: "synthetic-message-id",
    payload: {
      headers: [
        { name: "subject", value: subject },
        { name: "from", value: from },
      ],
      mimeType: "text/plain",
      body: { data: Buffer.from(body).toString("base64url") },
    },
  };
}

test("extracts sanitized HDFC UPI debit fixture with paise, date, payee, last four, reference and bank", () => {
  const result = extractTransaction(message(hdfcFixture, "UPI debit", "alerts@example.test"));
  assert.equal(result.rejection, null);
  assert.deepEqual(result.detected, {
    gmail_message_id: "synthetic-message-id",
    transaction_type: "expense",
    amount_paise: 2_500_000,
    currency_code: "INR",
    transaction_date: "2026-12-20",
    description: "VPA payee@example.test (Synthetic Recipient)",
    payment_source: "Account ending 1234",
    payment_method: "UPI",
    transaction_reference: "TESTUPIREF0001",
    destination_card_last_four: null,
    review_status: "needs_review",
    sender: "HDFC Bank",
  });
  assert.equal(result.bodyFormat, "plain_text");
  assert.equal(JSON.stringify(result.detected).includes("0000001234"), false);
});

test("uses decoded HTML MIME fallback when no plain-text body exists", () => {
  const htmlMessage = { id: "synthetic-html-message-id", payload: { mimeType: "text/html", headers: [{ name: "from", value: "alerts@example.test" }], body: { data: Buffer.from(hdfcHtmlFixture).toString("base64url") } } };
  const result = extractTransaction(htmlMessage);
  assert.equal(result.bodyFormat, "html_fallback");
  assert.equal(result.detected?.transaction_type, "expense");
  assert.equal(result.detected?.amount_paise, 2_500_000);
  assert.equal(result.detected?.transaction_date, "2026-12-20");
  assert.equal(result.detected?.description, "VPA payee@example.test (Synthetic Recipient)");
});

test("prefers decoded plain text in a multipart MIME message", () => {
  const multipart = { id: "synthetic-multipart-id", payload: { mimeType: "multipart/alternative", headers: [{ name: "from", value: "alerts@example.test" }], parts: [
    { mimeType: "text/html", body: { data: Buffer.from("<p>untrusted alternate formatting</p>").toString("base64url") } },
    { mimeType: "text/plain; charset=UTF-8", body: { data: Buffer.from(hdfcFixture).toString("base64url") } },
  ] } };
  const result = extractTransaction(multipart);
  assert.equal(result.bodyFormat, "plain_text");
  assert.equal(result.detected?.amount_paise, 2_500_000);
});

test("parses Rs, Rs., INR and ₹ decimal amounts as integer paise", () => {
  const cases = ["Rs 25.40", "Rs.25.40", "INR 25.40", "₹25.40"];
  for (const amount of cases) {
    const result = extractTransaction(message(`${amount} debited from your account on 20-12-26.`));
    assert.equal(result.detected?.amount_paise, 2540, amount);
    assert.equal(result.detected?.transaction_type, "expense", amount);
  }
});

test("parses DD-MM-YY into a stable ISO transaction date", () => {
  const result = extractTransaction(message("Rs.10.05 debited from your account on 20-12-26."));
  assert.equal(result.detected?.transaction_date, "2026-12-20");
});

test("recognizes debit, credit, refund and explicit transfer messages", () => {
  const cases = [
    ["Rs 100 debited from your account on 01-02-26", "expense"],
    ["INR 100 credited to your account on 01-02-26", "income"],
    ["₹100.25 refund credited on 01-02-26", "refund"],
    ["Rs.100 transferred from account A to account B on 01-02-26", "transfer"],
  ];
  for (const [body, type] of cases) assert.equal(extractTransaction(message(body)).detected?.transaction_type, type, body);
});

test("extracts HDFC credit card purchase as an expense suggestion", () => {
  const result = extractTransaction(message(hdfcCardPurchaseFixture));
  assert.equal(result.rejection, null);
  assert.deepEqual(result.detected, {
    gmail_message_id: "synthetic-message-id",
    transaction_type: "expense",
    amount_paise: 30_400,
    currency_code: "INR",
    transaction_date: "2026-12-13",
    description: "Zepto",
    payment_source: "Credit card ending 0007",
    payment_method: "Credit card",
    transaction_reference: null,
    destination_card_last_four: null,
    review_status: "needs_review",
    sender: "HDFC Bank",
  });
});

test("extracts initiated HDFC credit card reversal as an unconfirmed refund candidate", () => {
  const result = extractTransaction(message(hdfcCardReversalFixture));
  assert.equal(result.rejection, null);
  assert.deepEqual(result.detected, {
    gmail_message_id: "synthetic-message-id",
    transaction_type: "refund",
    amount_paise: 1363,
    currency_code: "INR",
    transaction_date: "2026-12-15",
    description: "Grab",
    payment_source: "Credit card ending 0007",
    payment_method: "Credit card",
    transaction_reference: null,
    destination_card_last_four: null,
    review_status: "reversal_initiated_unconfirmed",
    sender: "HDFC Bank",
  });
});

test("rejects declined credit card purchases and card bill payments", () => {
  const cases = [
    ["Your HDFC Bank Credit Card ending 0007 transaction for Rs. 304.00 at Zepto on 13 Dec, 2026 was declined.", "pending_or_failed"],
    ["Payment of Rs. 304.00 towards your HDFC credit card bill on 13 Dec, 2026.", "credit_card_bill_payment"],
  ];
  for (const [body, rejection] of cases) {
    const result = extractTransaction(message(body));
    assert.equal(result.detected, null);
    assert.equal(result.rejection, rejection);
  }
});

test("rejects failed, pending, UPI collect and OTP notifications", () => {
  const cases = [
    ["Rs.100 debit failed. Transaction failed on 01-02-26", "pending_or_failed"],
    ["Rs.100 debit is pending confirmation on 01-02-26", "pending_or_failed"],
    ["UPI collect request: approve payment of Rs.100 on 01-02-26", "collect_request"],
    ["Your OTP is 123456 for a payment of Rs.100 on 01-02-26", "otp_promotion"],
  ];
  for (const [body, rejection] of cases) {
    const result = extractTransaction(message(body));
    assert.equal(result.detected, null, body);
    assert.equal(result.rejection, rejection, body);
  }
});

test("regression: extracts HDFC CRED Club UPI debit as a review-only card settlement, not an expense", () => {
  const result = extractTransaction(message(hdfcCredFixture, "UPI debit", "alerts@example.test"));
  assert.equal(result.rejection, null);
  assert.equal(result.detected?.transaction_type, "credit_card_payment");
  assert.equal(result.detected?.amount_paise, 1_628_900);
  assert.equal(result.detected?.transaction_date, "2026-11-27");
  assert.equal(result.detected?.description, "CRED Club");
  assert.equal(result.detected?.payment_source, "Account ending 1234");
  assert.equal(result.detected?.payment_method, "UPI");
  assert.equal(result.detected?.transaction_reference, "TESTCREDREF0001");
  assert.equal(result.detected?.destination_card_last_four, null);
  assert.equal(result.detected?.review_status, "needs_review");
  assert.equal(result.detected?.sender, "HDFC Bank");
  assert.equal(JSON.stringify(result.detected).includes("00001234"), false);
});

test("keeps ordinary UPI debits as expenses and rejects ambiguous CRED requests", () => {
  const ordinary = extractTransaction(message("Rs.150.00 is debited from your account ending 12345678 towards VPA shop@example.test (Corner Shop) on 27-11-26. UPI transaction reference no.: TESTUPI0001."));
  assert.equal(ordinary.detected?.transaction_type, "expense");
  const ambiguous = extractTransaction(message("UPI payment to CRED Club requested for Rs.150.00 on 27-11-26."));
  assert.equal(ambiguous.detected, null);
  assert.equal(ambiguous.rejection, "cred_payment_ambiguous");
  const failed = extractTransaction(message("Rs.150.00 debit to CRED Club failed on 27-11-26. UPI transaction reference no.: TESTUPI0002."));
  assert.equal(failed.detected, null);
  assert.equal(failed.rejection, "pending_or_failed");
});

test("extracts an explicit destination card suffix without confusing the source account", () => {
  const body = "Rs.150.00 is debited from your account ending 12345678 towards VPA payee.club@example.test (CRED Club) for HDFC credit card ending 8765 on 27-11-26. UPI transaction reference no.: TESTCREDREF0002.";
  const result = extractTransaction(message(body));
  assert.equal(result.detected?.transaction_type, "credit_card_payment");
  assert.equal(result.detected?.payment_source, "Account ending 5678");
  assert.equal(result.detected?.destination_card_last_four, "8765");
});

test("preserves the Gmail message ID used by the existing unique-key upsert", async () => {
  const first = extractTransaction(message(hdfcCredFixture));
  const second = extractTransaction(message(hdfcCredFixture));
  assert.equal(first.detected?.gmail_message_id, second.detected?.gmail_message_id);
  const scanRoute = readFileSync(new URL("../../app/api/gmail/transactions/route.ts", import.meta.url), "utf8");
  assert.match(scanRoute, /onConflict:\s*"user_id,gmail_message_id",\s*ignoreDuplicates:\s*true/);
  assert.match(scanRoute, /reclassify_gmail_cred_settlement/);
  const reviewUi = readFileSync(new URL("../../components/gmail-connection.tsx", import.meta.url), "utf8");
  assert.match(reviewUi, /item\.transaction_type === "credit_card_payment"/);
});

test("matches explicit card suffixes and safely handles one, multiple or no cards", () => {
  const one = [{ id: "card-1", name: "Main card", last_four: "1234" }];
  const two = [...one, { id: "card-2", name: "Travel card", last_four: "5678" }];
  assert.deepEqual(matchCreditCardDestination("1234", two), { status: "matched", accountId: "card-1" });
  assert.deepEqual(matchCreditCardDestination(null, one), { status: "suggested", accountId: "card-1" });
  assert.deepEqual(matchCreditCardDestination(null, two), { status: "needs_selection", accountId: null });
  assert.deepEqual(matchCreditCardDestination("9999", two), { status: "needs_selection", accountId: null });
  assert.deepEqual(matchCreditCardDestination(null, []), { status: "no_active_card", accountId: null });
});

test("returns distinct safe rejection reasons for body and amount pattern failures", () => {
  const cases = [
    [message("Amount 304.00 debited from your account on 13-12-26"), "amount_marker_missing"],
    [message("Rs. amount debited from your account on 13-12-26"), "amount_marker_unparsed"],
    [message("Rs.304.00 and INR 10.00 debited on 13-12-26"), "amount_multiple_matches"],
    [message("", "Notification"), "body_not_available"],
  ];
  for (const [input, reason] of cases) {
    const result = extractTransaction(input);
    assert.equal(result.detected, null);
    assert.equal(result.rejection, reason);
  }
});
